import { Color, FogExp2, MathUtils, Mesh, Object3D, Raycaster, Scene as ThreeScene, Timer, Vector2, Vector3, WebGLRenderer } from "three";
import { Camera, ViewMode } from "./Camera";
import { DESTINATION_DEFS, Destinations, getLandingCameraOffset } from "./Destinations";
import { Galaxy } from "./Galaxy";
import { Lighting } from "./Lighting";
import { Planets } from "./Planets";
import { Spaceship } from "./Spaceship";
import { Stars } from "./Stars";

const MAX_PIXEL_RATIO_DESKTOP = 2;
const MAX_PIXEL_RATIO_MOBILE = 1.5;
const COMPACT_WIDTH_THRESHOLD = 760;
const ARRIVAL_THRESHOLD = 0.94;
const RETREAT_REARM_THRESHOLD = 0.05;

// Desktops render at full display refresh for smoothness. Compact devices stay
// capped to protect battery life, and any desktop that sustains a slow frame
// rate is throttled down automatically to keep the scene from stuttering.
const THROTTLE_FRAME_INTERVAL = 1000 / 30;
const THROTTLE_ENGAGE_FRAME_TIME = 1000 / 40;
const FRAME_TIME_SMOOTHING = 0.08;

// Scroll warp: scroll speed (in viewport heights per second) mapped to a
// 0 to 1 streak amount, rising quickly and settling slowly.
const WARP_SPEED_FLOOR = 0.35;
const WARP_SPEED_RANGE = 4;
const WARP_ATTACK = 9;
const WARP_RELEASE = 2.2;
const WARP_TRAVEL_BOOST = 2.5;

// Hover raycasts run whenever the pointer moved this frame, and otherwise only
// every few frames to catch planets drifting under a still pointer.
const IDLE_HOVER_FRAME_INTERVAL = 6;

/**
 * Devices that ask to save data or report very little memory or very few
 * cores get the compact scene budget regardless of screen width.
 */
function isLowPowerDevice(): boolean {
  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (
    nav.connection?.saveData === true ||
    (nav.deviceMemory !== undefined && nav.deviceMemory <= 2) ||
    (nav.hardwareConcurrency !== undefined && nav.hardwareConcurrency <= 2)
  );
}

/** Viewport pixel coordinates of the focal planet's center and radius; radius is 0 when it is off screen. */
export type FocalListener = (x: number, y: number, radius: number) => void;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export class SpaceScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene: ThreeScene;
  private readonly camera: Camera;
  private readonly stars: Stars;
  private readonly planets: Planets;
  private readonly galaxy: Galaxy;
  private readonly lighting: Lighting;
  private readonly spaceship: Spaceship;
  private readonly destinations: Destinations;
  private readonly interactiveMeshes: Mesh[];
  private readonly timer = new Timer();
  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();
  private readonly focalNdc = new Vector3();
  private focalListener: FocalListener | null = null;
  private viewportWidth = 1;
  private viewportHeight = 1;
  private maxScroll = 1;
  private scrollY = 0;
  private lastTickScrollY = 0;
  private warp = 0;
  private pointerMoved = false;
  private idleHoverFrames = 0;
  private readonly onDocumentResize = (): void => this.measureScroll();
  private readonly documentResizeObserver = new ResizeObserver(this.onDocumentResize);

  private reducedMotion: boolean;
  private motionScale: number;
  private viewMode: ViewMode = "fpp";
  private frameId: number | null = null;
  private lastFrameTime = 0;
  private readonly isCompact: boolean;
  private smoothedFrameTime = 0;
  private throttled: boolean;
  private resizeScheduled = false;
  private isDisposed = false;
  private lastPointerX = -1;
  private lastPointerY = -1;
  private hoveredMesh: Object3D | null = null;

  private isDragging = false;
  private dragPointerId: number | null = null;
  private dragLastX = 0;
  private dragLastY = 0;
  private dragDistance = 0;

  private tapPointerId: number | null = null;
  private tapStartX = 0;
  private tapStartY = 0;

  private readonly cockpitKeys = { left: false, right: false, up: false, down: false };
  private keyboardYaw = 0;
  private keyboardThrottle = 0;
  private buttonYaw = 0;
  private buttonThrottle = 0;

  private renderSuspended = false;

  private activeDestinationId: string | null = null;
  private pendingDestinationId: string | null = null;
  private arrivalNotified = false;
  private onArrivalCallback: ((id: string) => void) | null = null;
  private onDestinationSelectCallback: ((id: string) => void) | null = null;

  private readonly onResize = (): void => {
    if (this.resizeScheduled) {
      return;
    }
    this.resizeScheduled = true;
    requestAnimationFrame(() => {
      this.resizeScheduled = false;
      this.handleResize();
    });
  };

  private readonly onPointerMove = (event: PointerEvent): void => this.handlePointerMove(event.clientX, event.clientY);
  private readonly onTouchMove = (event: TouchEvent): void => {
    const touch = event.touches[0];
    if (touch) {
      this.handlePointerMove(touch.clientX, touch.clientY);
    }
  };
  private readonly onTouchEnd = (): void => {
    this.lastPointerX = -1;
    this.lastPointerY = -1;
  };
  private readonly onScroll = (): void => this.handleScroll();
  private readonly onMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    this.motionScale = this.reducedMotion ? 0.06 : 1;
    this.camera.setReducedMotion(this.reducedMotion);
    this.spaceship.setReducedMotion(this.reducedMotion);
  };

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    this.tapPointerId = event.pointerId;
    this.tapStartX = event.clientX;
    this.tapStartY = event.clientY;

    if (this.viewMode !== "tpp") {
      return;
    }
    this.isDragging = true;
    this.dragPointerId = event.pointerId;
    this.dragLastX = event.clientX;
    this.dragLastY = event.clientY;
    this.dragDistance = 0;
    this.canvas.setPointerCapture(event.pointerId);
  };

  private readonly onCanvasPointerDrag = (event: PointerEvent): void => {
    if (!this.isDragging || event.pointerId !== this.dragPointerId) {
      return;
    }
    const dx = event.clientX - this.dragLastX;
    const dy = event.clientY - this.dragLastY;
    this.dragLastX = event.clientX;
    this.dragLastY = event.clientY;
    this.dragDistance += Math.abs(dx) + Math.abs(dy);
    this.camera.onOrbitDrag(dx, dy);
  };

  private readonly onCanvasPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.tapPointerId) {
      return;
    }
    this.tapPointerId = null;

    if (this.viewMode === "tpp") {
      this.isDragging = false;
      this.dragPointerId = null;
      if (this.dragDistance < 6) {
        this.handleClick(event.clientX, event.clientY);
      }
      return;
    }

    const tapDistance = Math.abs(event.clientX - this.tapStartX) + Math.abs(event.clientY - this.tapStartY);
    if (tapDistance < 6) {
      this.handleClick(event.clientX, event.clientY);
    }
  };
  private readonly onCockpitKeyDown = (event: KeyboardEvent): void => {
    const handled = this.setCockpitKey(event.key, true);
    if (handled && this.viewMode === "cockpit") {
      event.preventDefault();
    }
  };

  private readonly onCockpitKeyUp = (event: KeyboardEvent): void => {
    this.setCockpitKey(event.key, false);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.frameId !== null) {
        cancelAnimationFrame(this.frameId);
        this.frameId = null;
      }
    } else if (!this.isDisposed && !this.renderSuspended && this.frameId === null) {
      this.lastTickScrollY = this.scrollY;
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.reducedMotion = this.motionQuery.matches;
    this.motionScale = this.reducedMotion ? 0.06 : 1;

    const isCompact = window.innerWidth < COMPACT_WIDTH_THRESHOLD || isLowPowerDevice();
    this.isCompact = isCompact;
    this.throttled = isCompact;

    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      antialias: !isCompact,
      alpha: false,
      powerPreference: "high-performance"
    });
    this.renderer.setClearColor(new Color(0x05060a), 1);

    this.scene = new ThreeScene();
    this.scene.fog = new FogExp2(0x05060a, 0.028);

    this.camera = new Camera(window.innerWidth / window.innerHeight);
    this.camera.setReducedMotion(this.reducedMotion);
    this.stars = new Stars(isCompact);
    this.planets = new Planets(isCompact);
    this.galaxy = new Galaxy(isCompact);
    this.lighting = new Lighting();
    this.spaceship = new Spaceship();
    this.spaceship.setReducedMotion(this.reducedMotion);
    this.destinations = new Destinations(isCompact, DESTINATION_DEFS);
    this.interactiveMeshes = [...this.planets.getInteractiveMeshes(), ...this.destinations.getInteractiveMeshes()];

    this.scene.add(
      this.galaxy.group,
      this.stars.group,
      this.planets.group,
      this.destinations.group,
      this.lighting.group,
      this.spaceship.group
    );

    this.handleResize();
    this.bindEvents();
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    this.camera.setViewMode(mode);
    this.spaceship.setTargetVisible(mode === "tpp");
    this.canvas.style.touchAction = mode === "fpp" ? "pan-y" : "none";
    if (mode === "fpp") {
      this.isDragging = false;
      this.dragPointerId = null;
      this.canvas.style.cursor = this.hoveredMesh ? "pointer" : "";
    }
    if (mode !== "cockpit") {
      this.cockpitKeys.left = false;
      this.cockpitKeys.right = false;
      this.cockpitKeys.up = false;
      this.cockpitKeys.down = false;
      this.keyboardYaw = 0;
      this.keyboardThrottle = 0;
      this.buttonYaw = 0;
      this.buttonThrottle = 0;
      this.camera.setCockpitYawInput(0);
      this.camera.setThrottleInput(0);
    }
  }

  /** On-screen control pad input, combined with any held keyboard input. */
  setPilotYawButton(direction: number): void {
    this.buttonYaw = clamp(direction, -1, 1);
    this.applyPilotInput();
  }

  /** On-screen control pad input, combined with any held keyboard input. */
  setPilotThrottleButton(direction: number): void {
    this.buttonThrottle = clamp(direction, -1, 1);
    this.applyPilotInput();
  }

  private applyPilotInput(): void {
    this.camera.setCockpitYawInput(clamp(this.keyboardYaw + this.buttonYaw, -1, 1));
    this.camera.setThrottleInput(clamp(this.keyboardThrottle + this.buttonThrottle, -1, 1));
  }

  private setCockpitKey(key: string, pressed: boolean): boolean {
    switch (key) {
      case "ArrowLeft":
      case "a":
      case "A":
        this.cockpitKeys.left = pressed;
        break;
      case "ArrowRight":
      case "d":
      case "D":
        this.cockpitKeys.right = pressed;
        break;
      case "ArrowUp":
      case "w":
      case "W":
        this.cockpitKeys.up = pressed;
        break;
      case "ArrowDown":
      case "s":
      case "S":
        this.cockpitKeys.down = pressed;
        break;
      default:
        return false;
    }
    this.keyboardYaw = (this.cockpitKeys.right ? 1 : 0) - (this.cockpitKeys.left ? 1 : 0);
    this.keyboardThrottle = (this.cockpitKeys.up ? 1 : 0) - (this.cockpitKeys.down ? 1 : 0);
    this.applyPilotInput();
    return true;
  }

  setSectionNudge(x: number, y: number): void {
    this.camera.setSectionNudge(x, y);
  }

  onFocalProjected(listener: FocalListener | null): void {
    this.focalListener = listener;
  }

  /** Turn the first person view toward a destination planet, or back to rest with null. */
  setSectionFocus(id: string | null): void {
    this.camera.setFocusTarget(id ? this.destinations.getPositionFor(id) : null);
  }

  getViewMode(): ViewMode {
    return this.viewMode;
  }

  getActiveSection(): string | null {
    return this.activeDestinationId;
  }

  onArrival(callback: (id: string) => void): void {
    this.onArrivalCallback = callback;
  }

  onDestinationSelect(callback: (id: string) => void): void {
    this.onDestinationSelectCallback = callback;
  }

  flyToSection(id: string): void {
    if (this.activeDestinationId === id) {
      return;
    }
    const stillMoving = this.camera.getLandingProgress() > 0.001;
    if (this.activeDestinationId !== null || stillMoving) {
      this.pendingDestinationId = id;
      this.camera.setLandingActive(false);
      this.activeDestinationId = null;
      this.arrivalNotified = false;
      return;
    }
    this.armDestination(id);
  }

  returnToCruise(): void {
    this.pendingDestinationId = null;
    this.camera.setLandingActive(false);
    this.activeDestinationId = null;
    this.arrivalNotified = false;
  }

  private armDestination(id: string): void {
    const position = this.destinations.getPositionFor(id);
    const shipTarget = this.destinations.getShipTargetFor(id);
    const radius = this.destinations.getRadiusFor(id);
    if (!position || !shipTarget || radius === null) {
      return;
    }
    this.camera.setLandingTarget(position);
    this.camera.setLandingCameraOffset(getLandingCameraOffset(radius));
    this.spaceship.setLandingTarget(shipTarget);
    this.camera.setLandingActive(true);
    this.activeDestinationId = id;
    this.arrivalNotified = false;
  }

  private bindEvents(): void {
    window.addEventListener("resize", this.onResize);
    window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    window.addEventListener("touchmove", this.onTouchMove, { passive: true });
    window.addEventListener("touchend", this.onTouchEnd, { passive: true });
    window.addEventListener("scroll", this.onScroll, { passive: true });
    this.documentResizeObserver.observe(document.body);
    this.canvas.addEventListener("pointerdown", this.onCanvasPointerDown);
    this.canvas.addEventListener("pointermove", this.onCanvasPointerDrag);
    this.canvas.addEventListener("pointerup", this.onCanvasPointerUp);
    this.canvas.addEventListener("pointercancel", this.onCanvasPointerUp);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    document.addEventListener("keydown", this.onCockpitKeyDown);
    document.addEventListener("keyup", this.onCockpitKeyUp);
    this.motionQuery.addEventListener("change", this.onMotionPreferenceChange);
  }

  private unbindEvents(): void {
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("touchmove", this.onTouchMove);
    window.removeEventListener("touchend", this.onTouchEnd);
    window.removeEventListener("scroll", this.onScroll);
    this.documentResizeObserver.disconnect();
    this.canvas.removeEventListener("pointerdown", this.onCanvasPointerDown);
    this.canvas.removeEventListener("pointermove", this.onCanvasPointerDrag);
    this.canvas.removeEventListener("pointerup", this.onCanvasPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onCanvasPointerUp);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    document.removeEventListener("keydown", this.onCockpitKeyDown);
    document.removeEventListener("keyup", this.onCockpitKeyUp);
    this.motionQuery.removeEventListener("change", this.onMotionPreferenceChange);
  }

  private handleResize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const isCompact = width < COMPACT_WIDTH_THRESHOLD;
    const maxPixelRatio = isCompact ? MAX_PIXEL_RATIO_MOBILE : MAX_PIXEL_RATIO_DESKTOP;
    const pixelRatio = Math.min(window.devicePixelRatio, maxPixelRatio);

    this.viewportWidth = width;
    this.viewportHeight = height;
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.camera.setAspect(width / height);
    this.planets.setViewportAspect(width / height);
    this.measureScroll();
    this.stars.setPixelRatio(pixelRatio);
  }

  private handlePointerMove(clientX: number, clientY: number): void {
    const normalizedX = (clientX / window.innerWidth) * 2 - 1;
    const normalizedY = (clientY / window.innerHeight) * 2 - 1;
    this.camera.onPointerMove(normalizedX, -normalizedY);

    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
    this.pointerMoved = true;
  }

  /** Layout read, kept out of the scroll path: runs on resize and when the document height changes. */
  private measureScroll(): void {
    this.maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    this.handleScroll();
  }

  private handleScroll(): void {
    this.scrollY = window.scrollY;
    this.camera.onScroll(Math.min(this.scrollY / this.maxScroll, 1));
  }

  private updateWarp(delta: number): void {
    const scrolled = Math.abs(this.scrollY - this.lastTickScrollY);
    this.lastTickScrollY = this.scrollY;
    let target = 0;
    if (!this.reducedMotion) {
      const speed = scrolled / Math.max(delta, 1 / 240) / this.viewportHeight;
      target = clamp((speed - WARP_SPEED_FLOOR) / WARP_SPEED_RANGE, 0, 1);
    }
    const rate = target > this.warp ? WARP_ATTACK : WARP_RELEASE;
    this.warp += (target - this.warp) * (1 - Math.exp(-rate * delta));
    if (this.warp < 0.001) {
      this.warp = 0;
    }
    this.stars.setWarp(this.warp);
  }

  private raycastInteractive(clientX: number, clientY: number): Object3D | null {
    this.pointerNdc.set((clientX / window.innerWidth) * 2 - 1, -(clientY / window.innerHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera.instance);
    const hits = this.raycaster.intersectObjects(this.interactiveMeshes, false);
    return hits.length > 0 ? hits[0].object : null;
  }

  private handleClick(clientX: number, clientY: number): void {
    const mesh = this.raycastInteractive(clientX, clientY);
    if (!mesh) {
      return;
    }
    const destinationId = this.destinations.idForMesh(mesh);
    if (destinationId) {
      this.destinations.pulseMesh(mesh);
      this.onDestinationSelectCallback?.(destinationId);
      return;
    }
    this.planets.pulseMesh(mesh);
  }

  private updateHover(): void {
    if (this.lastPointerX < 0) {
      if (this.hoveredMesh !== null) {
        this.hoveredMesh = null;
        this.planets.setHoverMesh(null);
        this.destinations.setHoverMesh(null);
        this.canvas.style.cursor = "";
      }
      return;
    }

    if (!this.pointerMoved && ++this.idleHoverFrames < IDLE_HOVER_FRAME_INTERVAL) {
      return;
    }
    this.pointerMoved = false;
    this.idleHoverFrames = 0;

    const mesh = this.raycastInteractive(this.lastPointerX, this.lastPointerY);
    if (mesh !== this.hoveredMesh) {
      this.hoveredMesh = mesh;
      const destinationId = mesh ? this.destinations.idForMesh(mesh) : null;
      this.planets.setHoverMesh(destinationId ? null : mesh);
      this.destinations.setHoverMesh(destinationId ? mesh : null);
      this.canvas.style.cursor = mesh ? "pointer" : "";
    }
  }

  start(): void {
    if (this.frameId !== null || document.hidden || this.renderSuspended) {
      return;
    }
    this.timer.reset();
    this.lastTickScrollY = this.scrollY;
    this.frameId = requestAnimationFrame(this.tick);
  }

  suspendRendering(): void {
    if (this.renderSuspended) {
      return;
    }
    this.renderSuspended = true;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
  }

  resumeRendering(): void {
    if (!this.renderSuspended) {
      return;
    }
    this.renderSuspended = false;
    if (!this.isDisposed && !document.hidden && this.frameId === null) {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private readonly tick = (timestamp: number): void => {
    if (this.isDisposed) {
      return;
    }

    // Reduced motion leaves little on screen that benefits from a full frame rate.
    const frameInterval = this.isCompact || this.throttled || this.reducedMotion ? THROTTLE_FRAME_INTERVAL : 0;
    if (frameInterval > 0 && timestamp - this.lastFrameTime < frameInterval) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    this.lastFrameTime = timestamp;

    this.timer.update(timestamp);
    const delta = Math.min(this.timer.getDelta(), 0.1);
    const elapsed = this.timer.getElapsed();

    if (!this.isCompact && !this.throttled) {
      const frameMs = delta * 1000;
      this.smoothedFrameTime =
        this.smoothedFrameTime === 0
          ? frameMs
          : this.smoothedFrameTime + (frameMs - this.smoothedFrameTime) * FRAME_TIME_SMOOTHING;
      if (this.smoothedFrameTime > THROTTLE_ENGAGE_FRAME_TIME) {
        this.throttled = true;
      }
    }

    this.camera.update(delta, this.motionScale);
    const landingProgress = this.camera.getLandingProgress();

    if (this.pendingDestinationId !== null && landingProgress <= RETREAT_REARM_THRESHOLD) {
      const next = this.pendingDestinationId;
      this.pendingDestinationId = null;
      this.armDestination(next);
    }
    if (this.activeDestinationId !== null && !this.arrivalNotified && landingProgress >= ARRIVAL_THRESHOLD) {
      this.arrivalNotified = true;
      this.onArrivalCallback?.(this.activeDestinationId);
    }

    this.updateHover();
    this.updateWarp(delta);
    const worldMotionScale =
      this.motionScale * this.camera.getThrottleMultiplier() * (1 + this.warp * WARP_TRAVEL_BOOST);
    this.stars.update(elapsed, delta, worldMotionScale);
    this.planets.update(elapsed, delta, worldMotionScale, this.camera.instance.position);
    this.galaxy.update(elapsed, delta, worldMotionScale);
    this.destinations.update(
      elapsed,
      delta,
      this.motionScale,
      this.camera.instance.position,
      this.activeDestinationId,
      landingProgress
    );
    this.lighting.update(this.camera.instance.position);
    this.spaceship.setLandingProgress(landingProgress);
    this.spaceship.update(elapsed, delta, this.motionScale, this.camera.getOrbitAzimuth(), this.camera.getOrbitPolar());

    this.renderer.render(this.scene, this.camera.instance);
    this.emitFocalProjection();

    if (!this.renderSuspended) {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitFocalProjection(): void {
    if (!this.focalListener) {
      return;
    }
    const cameraInstance = this.camera.instance;
    const focal = this.planets.getFocalPosition();
    this.focalNdc.copy(focal).project(cameraInstance);
    if (this.focalNdc.z > 1 || this.focalNdc.z < -1) {
      this.focalListener(0, 0, 0);
      return;
    }
    const distance = cameraInstance.position.distanceTo(focal);
    const halfHeightAtDepth = distance * Math.tan(MathUtils.degToRad(cameraInstance.fov) / 2);
    const radius = (this.planets.getFocalRadius() / halfHeightAtDepth) * (this.viewportHeight / 2);
    this.focalListener(
      ((this.focalNdc.x + 1) / 2) * this.viewportWidth,
      ((1 - this.focalNdc.y) / 2) * this.viewportHeight,
      radius
    );
  }

  dispose(): void {
    this.isDisposed = true;
    this.focalListener = null;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.unbindEvents();
    this.stars.dispose();
    this.planets.dispose();
    this.galaxy.dispose();
    this.destinations.dispose();
    this.lighting.dispose();
    this.spaceship.dispose();
    this.timer.dispose();
    this.renderer.dispose();
  }
}
