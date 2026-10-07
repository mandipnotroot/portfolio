import { Color, FogExp2, Mesh, Object3D, Raycaster, Scene as ThreeScene, Sphere, Timer, Vector2, Vector3, WebGLRenderer } from "three";
import { Camera, ViewMode } from "./Camera";
import { DESTINATION_DEFS, Destinations, getLandingCameraOffset } from "./Destinations";
import { Galaxy } from "./Galaxy";
import { Lighting } from "./Lighting";
import { Planets } from "./Planets";
import { PlanetSurface } from "./PlanetSurface";
import { Spaceship } from "./Spaceship";
import { Stars } from "./Stars";

// Text stays at native resolution; only the soft background is downsampled.
const MAX_PIXEL_RATIO_DESKTOP = 1.25;
const MAX_PIXEL_RATIO_MOBILE = 1;
const MAX_PIXELS_DESKTOP = 1_500_000;
const MAX_PIXELS_MOBILE = 600_000;
const COMPACT_WIDTH_THRESHOLD = 768;
const ARRIVAL_THRESHOLD = 0.94;
const RETREAT_REARM_THRESHOLD = 0.05;

// Frame pacing: never above 60 fps (high refresh displays would otherwise
// render 120 to 144 frames a second of slow drifting space), and 30 fps once
// the visitor has not interacted for a few seconds. Compact, low power, and
// reduced motion sessions stay at 30 fps throughout.
const ACTIVE_FRAME_INTERVAL = 1000 / 60;
const IDLE_FRAME_INTERVAL = 1000 / 30;
const FRAME_INTERVAL_TOLERANCE = 1.5;
const IDLE_AFTER_MS = 3000;

// Adaptive resolution: when frames arrive late for a sustained stretch, render
// at a lower resolution (the canvas is upscaled by CSS); when there is
// headroom again for longer, step back up. Sustained trouble at the lowest
// scale falls back to 30 fps.
const FRAME_TIME_SMOOTHING = 0.08;
const RENDER_SCALE_MIN = 0.6;
const RENDER_SCALE_STEP_DOWN = 0.15;
const RENDER_SCALE_STEP_UP = 0.1;
const OVER_BUDGET_RATIO = 1.3;
const UNDER_BUDGET_RATIO = 1.08;
const OVER_BUDGET_SECONDS = 1;
const UNDER_BUDGET_SECONDS = 5;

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
  private readonly planetSurface: PlanetSurface;
  private readonly galaxy: Galaxy;
  private readonly lighting: Lighting;
  private readonly spaceship: Spaceship;
  private readonly destinations: Destinations;
  private readonly interactiveMeshes: Mesh[];
  private readonly timer = new Timer();
  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();
  private readonly hitSphere = new Sphere();
  private readonly hitPoint = new Vector3();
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
  private nextFrameTime = 0;
  private lastFrameInterval = 0;
  private elapsed = 0;
  private lastInteractionTime = 0;
  private renderScale = 1;
  private basePixelRatio = 1;
  private overBudgetSeconds = 0;
  private underBudgetSeconds = 0;
  private readonly isCompact: boolean;
  private smoothedFrameTime = 0;
  private throttled: boolean;
  private resizeFrameId: number | null = null;
  private isDisposed = false;
  private lastPointerX = -1;
  private lastPointerY = -1;
  private hoveredMesh: Object3D | null = null;

  private isDragging = false;
  private dragPointerId: number | null = null;
  private dragLastX = 0;
  private dragLastY = 0;
  private dragDistance = 0;
  private pendingDragX = 0;
  private pendingDragY = 0;
  private pendingClickX = -1;
  private pendingClickY = -1;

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
  private focusedDestinationId: string | null = null;
  private pendingDestinationId: string | null = null;
  private arrivalNotified = false;
  private onArrivalCallback: ((id: string) => void) | null = null;
  private onDestinationSelectCallback: ((id: string) => void) | null = null;

  private readonly onResize = (): void => {
    if (this.resizeFrameId !== null) {
      return;
    }
    this.resizeFrameId = requestAnimationFrame(() => {
      this.resizeFrameId = null;
      if (!this.isDisposed) this.handleResize();
    });
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    // Swiping through content must not steer the scene or create sticky hover.
    if (event.pointerType === "touch" && (event.target !== this.canvas || this.viewMode !== "cockpit")) return;
    this.handlePointerMove(event.clientX, event.clientY);
    // Only the exposed canvas is interactive, never content laid over it.
    if (event.target !== this.canvas) this.lastPointerX = -1;
  };
  private readonly onTouchEnd = (): void => {
    this.lastPointerX = -1;
    this.lastPointerY = -1;
    this.camera.onPointerMove(0, 0);
  };
  private readonly onScroll = (): void => this.handleScroll();
  private readonly onMotionPreferenceChange = (event: MediaQueryListEvent): void => {
    this.reducedMotion = event.matches;
    this.motionScale = this.reducedMotion ? 0 : 1;
    if (this.reducedMotion) {
      this.warp = 0;
      this.stars.setWarp(0);
    }
    this.camera.setReducedMotion(this.reducedMotion);
    this.spaceship.setReducedMotion(this.reducedMotion);
    this.markInteraction();
  };

  private readonly onCanvasPointerDown = (event: PointerEvent): void => {
    this.markInteraction();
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
    this.pendingDragX += dx;
    // Touch reserves vertical gestures for page scrolling and pinch for zoom.
    if (event.pointerType !== "touch") this.pendingDragY += dy;
  };

  private readonly onCanvasPointerUp = (event: PointerEvent): void => {
    if (event.pointerId !== this.tapPointerId) {
      return;
    }
    this.tapPointerId = null;
    if (event.type === "pointercancel") {
      this.isDragging = false;
      this.dragPointerId = null;
      this.pendingDragX = this.pendingDragY = 0;
      return;
    }

    if (this.viewMode === "tpp") {
      this.isDragging = false;
      this.dragPointerId = null;
      if (this.dragDistance < 6) {
        this.queueClick(event.clientX, event.clientY);
      }
      return;
    }

    const tapDistance = Math.abs(event.clientX - this.tapStartX) + Math.abs(event.clientY - this.tapStartY);
    if (tapDistance < 6) {
      this.queueClick(event.clientX, event.clientY);
    }
  };
  private readonly onCockpitKeyDown = (event: KeyboardEvent): void => {
    // Letters typed into a field (the terminal, for one) are text, not thrust.
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA")) {
      return;
    }
    const handled = this.setCockpitKey(event.key, true);
    if (handled) {
      this.markInteraction();
    }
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
      this.start();
    }
  };

  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.reducedMotion = this.motionQuery.matches;
    this.motionScale = this.reducedMotion ? 0 : 1;

    const isCompact = Math.min(window.innerWidth, window.innerHeight) < COMPACT_WIDTH_THRESHOLD ||
      window.matchMedia("(pointer: coarse)").matches || isLowPowerDevice();
    this.isCompact = isCompact;
    this.throttled = isCompact;

    this.renderer = new WebGLRenderer({
      canvas: this.canvas,
      // Planet edges are softened by their atmospheres and stars are soft
      // sprites, so multisampling costs far more than it adds here.
      antialias: false,
      alpha: false,
      powerPreference: "low-power"
    });
    this.renderer.setClearColor(new Color(0x05060a), 1);

    this.scene = new ThreeScene();
    this.scene.fog = new FogExp2(0x05060a, 0.028);

    this.camera = new Camera(window.innerWidth / window.innerHeight);
    this.camera.setReducedMotion(this.reducedMotion);
    this.stars = new Stars(isCompact);
    this.planetSurface = new PlanetSurface(isCompact);
    this.planets = new Planets(isCompact, this.planetSurface);
    this.galaxy = new Galaxy(isCompact);
    this.lighting = new Lighting();
    this.spaceship = new Spaceship();
    this.spaceship.setReducedMotion(this.reducedMotion);
    this.destinations = new Destinations(isCompact, DESTINATION_DEFS, this.planetSurface);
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
    this.markInteraction();
    this.viewMode = mode;
    this.camera.setViewMode(mode);
    this.spaceship.setTargetVisible(mode === "tpp");
    this.canvas.style.touchAction = "pan-y pinch-zoom";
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
    this.markInteraction();
    this.camera.setCockpitYawInput(clamp(this.keyboardYaw + this.buttonYaw, -1, 1));
    this.camera.setThrottleInput(clamp(this.keyboardThrottle + this.buttonThrottle, -1, 1));
  }

  private setCockpitKey(key: string, pressed: boolean): boolean {
    if (this.viewMode !== "cockpit") return false;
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
    this.markInteraction();
  }

  /** Turn the first person view toward a destination planet, or back to rest with null. */
  setSectionFocus(id: string | null): void {
    this.focusedDestinationId = id;
    this.camera.setFocusTarget(id ? this.destinations.getPositionFor(id) : null);
    this.markInteraction();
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
    const isCompact = Math.min(width, height) < COMPACT_WIDTH_THRESHOLD || this.isCompact;
    const maxPixelRatio = isCompact ? MAX_PIXEL_RATIO_MOBILE : MAX_PIXEL_RATIO_DESKTOP;
    const maxPixels = isCompact ? MAX_PIXELS_MOBILE : MAX_PIXELS_DESKTOP;
    this.basePixelRatio = Math.min(window.devicePixelRatio, maxPixelRatio, Math.sqrt(maxPixels / (width * height)));

    this.viewportWidth = width;
    this.viewportHeight = height;
    this.applyRenderScale();
    this.camera.setAspect(width / height);
    this.planets.setViewportAspect(width / height);
    this.measureScroll();
    this.markInteraction();
  }

  private applyRenderScale(): void {
    const pixelRatio = this.basePixelRatio * this.renderScale;
    // Resize once at the final budget, avoiding a temporary full-size buffer.
    this.renderer.setDrawingBufferSize(this.viewportWidth, this.viewportHeight, pixelRatio);
    this.stars.setPixelRatio(pixelRatio);
  }

  private markInteraction(): void {
    this.lastInteractionTime = performance.now();
    if (this.reducedMotion && this.frameId === null && !this.isDisposed) this.start();
  }

  /** Steps render resolution down under sustained load and back up with headroom. */
  private adaptResolution(delta: number, targetInterval: number): void {
    const frameMs = delta * 1000;
    this.smoothedFrameTime =
      this.smoothedFrameTime === 0
        ? frameMs
        : this.smoothedFrameTime + (frameMs - this.smoothedFrameTime) * FRAME_TIME_SMOOTHING;

    if (this.smoothedFrameTime > targetInterval * OVER_BUDGET_RATIO) {
      this.overBudgetSeconds += delta;
      this.underBudgetSeconds = 0;
    } else if (this.smoothedFrameTime < targetInterval * UNDER_BUDGET_RATIO) {
      this.underBudgetSeconds += delta;
      this.overBudgetSeconds = 0;
    } else {
      this.overBudgetSeconds = 0;
      this.underBudgetSeconds = 0;
    }

    if (this.overBudgetSeconds >= OVER_BUDGET_SECONDS) {
      this.overBudgetSeconds = 0;
      if (this.renderScale > RENDER_SCALE_MIN) {
        this.renderScale = Math.max(this.renderScale - RENDER_SCALE_STEP_DOWN, RENDER_SCALE_MIN);
        this.applyRenderScale();
      } else {
        this.throttled = true;
      }
      // Let the smoothed value re-settle at the new cost before judging again.
      this.smoothedFrameTime = 0;
    } else if (targetInterval === ACTIVE_FRAME_INTERVAL && !this.throttled &&
      this.underBudgetSeconds >= UNDER_BUDGET_SECONDS && this.renderScale < 1) {
      this.underBudgetSeconds = 0;
      this.renderScale = Math.min(this.renderScale + RENDER_SCALE_STEP_UP, 1);
      this.applyRenderScale();
      this.smoothedFrameTime = 0;
    }
  }

  private handlePointerMove(clientX: number, clientY: number): void {
    const normalizedX = (clientX / this.viewportWidth) * 2 - 1;
    const normalizedY = (clientY / this.viewportHeight) * 2 - 1;
    this.camera.onPointerMove(normalizedX, -normalizedY);

    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
    this.pointerMoved = true;
    this.markInteraction();
  }

  /** Layout read, kept out of the scroll path: runs on resize and when the document height changes. */
  private measureScroll(): void {
    this.maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 1);
    this.handleScroll();
  }

  private handleScroll(): void {
    this.scrollY = window.scrollY;
    this.markInteraction();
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
    this.pointerNdc.set((clientX / this.viewportWidth) * 2 - 1, -(clientY / this.viewportHeight) * 2 + 1);
    this.raycaster.setFromCamera(this.pointerNdc, this.camera.instance);
    let nearest: Mesh | null = null;
    let distance = Infinity;
    // All hit targets are unit spheres with uniform scale. Analytic hits avoid
    // testing thousands of triangles and allocating intersection records.
    for (const mesh of this.interactiveMeshes) {
      this.hitSphere.center.setFromMatrixPosition(mesh.matrixWorld);
      this.hitSphere.radius = mesh.matrixWorld.getMaxScaleOnAxis();
      if (this.raycaster.ray.intersectSphere(this.hitSphere, this.hitPoint)) {
        const hitDistance = this.hitPoint.distanceToSquared(this.raycaster.ray.origin);
        if (hitDistance < distance) {
          distance = hitDistance;
          nearest = mesh;
        }
      }
    }
    return nearest;
  }

  private queueClick(clientX: number, clientY: number): void {
    this.pendingClickX = clientX;
    this.pendingClickY = clientY;
    this.markInteraction();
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
    if (this.isDisposed || this.frameId !== null || document.hidden || this.renderSuspended) {
      return;
    }
    this.timer.reset();
    this.lastFrameTime = 0;
    this.nextFrameTime = 0;
    this.smoothedFrameTime = 0;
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
      this.start();
    }
  }

  private readonly tick = (timestamp: number): void => {
    if (this.isDisposed) {
      return;
    }

    const piloting = this.isDragging || this.keyboardYaw !== 0 || this.keyboardThrottle !== 0 ||
      this.buttonYaw !== 0 || this.buttonThrottle !== 0;
    const idle = !piloting && timestamp - this.lastInteractionTime > IDLE_AFTER_MS && this.warp === 0;
    const frameInterval =
      this.isCompact || this.throttled || this.reducedMotion || idle ? IDLE_FRAME_INTERVAL : ACTIVE_FRAME_INTERVAL;
    if (frameInterval !== this.lastFrameInterval) {
      this.nextFrameTime = timestamp;
      this.lastFrameInterval = frameInterval;
      this.smoothedFrameTime = 0;
      this.overBudgetSeconds = this.underBudgetSeconds = 0;
    }
    if (timestamp < this.nextFrameTime - FRAME_INTERVAL_TOLERANCE) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    // A frame that arrives after a long gap (tab switch, first frame) says
    // nothing about rendering cost, so it does not feed the adaptive check.
    const measurable = this.lastFrameTime > 0 && timestamp - this.lastFrameTime < 250;
    this.lastFrameTime = timestamp;
    // Preserve cadence on 90/120/144 Hz displays without catch-up renders.
    this.nextFrameTime += frameInterval;
    if (this.nextFrameTime <= timestamp) this.nextFrameTime = timestamp + frameInterval;

    this.timer.update(timestamp);
    const delta = Math.min(this.timer.getDelta(), 0.1);
    this.elapsed += delta * this.motionScale;
    const elapsed = this.elapsed;

    if (measurable) {
      this.adaptResolution(delta, frameInterval);
    }

    if (this.pendingDragX !== 0 || this.pendingDragY !== 0) {
      this.camera.onOrbitDrag(this.pendingDragX, this.pendingDragY);
      this.pendingDragX = this.pendingDragY = 0;
    }
    this.destinations.update(
      elapsed, delta, this.motionScale, this.camera.instance.position,
      this.activeDestinationId, this.camera.getLandingProgress()
    );
    if (this.focusedDestinationId) {
      this.camera.setFocusTarget(this.destinations.getPositionFor(this.focusedDestinationId));
    }
    if (this.activeDestinationId) {
      const target = this.destinations.getShipTargetFor(this.activeDestinationId);
      if (target) this.spaceship.setLandingTarget(target);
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

    this.updateWarp(delta);
    const worldMotionScale =
      this.motionScale * this.camera.getThrottleMultiplier() * (1 + this.warp * WARP_TRAVEL_BOOST);
    this.stars.update(elapsed, delta, worldMotionScale);
    this.planets.update(delta, worldMotionScale, this.camera.instance.position);
    this.lighting.update(this.camera.instance.position);
    this.spaceship.setLandingProgress(landingProgress);
    this.spaceship.update(elapsed, delta, this.motionScale, this.camera.getOrbitAzimuth(), this.camera.getOrbitPolar());

    this.renderer.render(this.scene, this.camera.instance);
    // Rendering has updated world matrices, so hits use this frame's positions.
    if (this.pendingClickX >= 0) {
      this.handleClick(this.pendingClickX, this.pendingClickY);
      this.pendingClickX = -1;
    } else {
      this.updateHover();
    }

    this.frameId = null;
    if (!this.renderSuspended && !(this.reducedMotion && idle)) {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  dispose(): void {
    this.isDisposed = true;
    if (this.frameId !== null) {
      cancelAnimationFrame(this.frameId);
      this.frameId = null;
    }
    this.unbindEvents();
    if (this.resizeFrameId !== null) cancelAnimationFrame(this.resizeFrameId);
    this.stars.dispose();
    this.planets.dispose();
    this.galaxy.dispose();
    this.destinations.dispose();
    this.planetSurface.dispose();
    this.lighting.dispose();
    this.spaceship.dispose();
    this.timer.dispose();
    this.renderer.dispose();
  }
}
