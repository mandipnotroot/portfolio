import { Clock, Color, FogExp2, Mesh, Object3D, Raycaster, Scene as ThreeScene, Vector2, WebGLRenderer } from "three";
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
const TARGET_FRAME_INTERVAL = 1000 / 30;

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
  private readonly clock: Clock;
  private readonly raycaster = new Raycaster();
  private readonly pointerNdc = new Vector2();

  private reducedMotion: boolean;
  private motionScale: number;
  private viewMode: ViewMode = "fpp";
  private frameId: number | null = null;
  private lastFrameTime = 0;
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
  private readonly onVisibilityChange = (): void => {
    if (document.hidden) {
      if (this.frameId !== null) {
        cancelAnimationFrame(this.frameId);
        this.frameId = null;
      }
    } else if (!this.isDisposed && !this.renderSuspended && this.frameId === null) {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private readonly motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.reducedMotion = this.motionQuery.matches;
    this.motionScale = this.reducedMotion ? 0.06 : 1;

    const isCompact = window.innerWidth < COMPACT_WIDTH_THRESHOLD;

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

    this.clock = new Clock();

    this.handleResize();
    this.bindEvents();
  }

  setViewMode(mode: ViewMode): void {
    this.viewMode = mode;
    this.camera.setViewMode(mode);
    this.spaceship.setTargetVisible(mode === "tpp");
    this.canvas.style.touchAction = mode === "tpp" ? "none" : "pan-y";
    if (mode === "fpp") {
      this.isDragging = false;
      this.dragPointerId = null;
      this.canvas.style.cursor = this.hoveredMesh ? "pointer" : "";
    }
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
    this.canvas.addEventListener("pointerdown", this.onCanvasPointerDown);
    this.canvas.addEventListener("pointermove", this.onCanvasPointerDrag);
    this.canvas.addEventListener("pointerup", this.onCanvasPointerUp);
    this.canvas.addEventListener("pointercancel", this.onCanvasPointerUp);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    this.motionQuery.addEventListener("change", this.onMotionPreferenceChange);
  }

  private unbindEvents(): void {
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointerMove);
    window.removeEventListener("touchmove", this.onTouchMove);
    window.removeEventListener("touchend", this.onTouchEnd);
    window.removeEventListener("scroll", this.onScroll);
    this.canvas.removeEventListener("pointerdown", this.onCanvasPointerDown);
    this.canvas.removeEventListener("pointermove", this.onCanvasPointerDrag);
    this.canvas.removeEventListener("pointerup", this.onCanvasPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onCanvasPointerUp);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.motionQuery.removeEventListener("change", this.onMotionPreferenceChange);
  }

  private handleResize(): void {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const isCompact = width < COMPACT_WIDTH_THRESHOLD;
    const maxPixelRatio = isCompact ? MAX_PIXEL_RATIO_MOBILE : MAX_PIXEL_RATIO_DESKTOP;
    const pixelRatio = Math.min(window.devicePixelRatio, maxPixelRatio);

    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(width, height);
    this.camera.setAspect(width / height);
    this.stars.setPixelRatio(pixelRatio);
  }

  private handlePointerMove(clientX: number, clientY: number): void {
    const normalizedX = (clientX / window.innerWidth) * 2 - 1;
    const normalizedY = (clientY / window.innerHeight) * 2 - 1;
    this.camera.onPointerMove(normalizedX, -normalizedY);

    this.lastPointerX = clientX;
    this.lastPointerY = clientY;
  }

  private handleScroll(): void {
    const maxScroll = Math.max(document.body.scrollHeight - window.innerHeight, 1);
    const normalizedScroll = Math.min(window.scrollY / maxScroll, 1);
    this.camera.onScroll(normalizedScroll);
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
    this.clock.start();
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

    if (timestamp - this.lastFrameTime < TARGET_FRAME_INTERVAL) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    this.lastFrameTime = timestamp;

    const delta = Math.min(this.clock.getDelta(), 0.1);
    const elapsed = this.clock.getElapsedTime();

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
    this.stars.update(elapsed, delta, this.motionScale);
    this.planets.update(elapsed, delta, this.motionScale, this.camera.instance.position);
    this.galaxy.update(elapsed, delta, this.motionScale);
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
    this.spaceship.update(elapsed, delta, this.motionScale);

    this.renderer.render(this.scene, this.camera.instance);

    if (!this.renderSuspended) {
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
    this.stars.dispose();
    this.planets.dispose();
    this.galaxy.dispose();
    this.destinations.dispose();
    this.lighting.dispose();
    this.spaceship.dispose();
    this.renderer.dispose();
  }
}
