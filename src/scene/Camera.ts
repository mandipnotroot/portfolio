import { PerspectiveCamera, Vector2 } from "three";

export type ViewMode = "fpp" | "tpp";

const OFFSET_LERP_FACTOR = 2.4;
const BLEND_LERP_FACTOR = 1.6;
const ORBIT_LERP_FACTOR = 5.5;
const LANDING_LERP_FACTOR = 1.1;
const ORBIT_SENSITIVITY = 0.0035;
const MAX_AZIMUTH = Math.PI * 0.42;
const MAX_POLAR = 0.55;

const FPP_BASE = { x: 0, y: 0, z: 7.5 };
const TPP_PIVOT = { x: 0, y: 2.6, z: 8.5 };
const TPP_RADIUS = 6.5;
const DEFAULT_LANDING_CAMERA_OFFSET = { x: 2.2, y: 3.6, z: 7.2 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export class Camera {
  readonly instance: PerspectiveCamera;

  private reducedMotion = false;
  private modeBlend = 0;
  private modeBlendTarget = 0;

  private orbitAzimuth = 0;
  private orbitAzimuthTarget = 0;
  private orbitPolar = 0;
  private orbitPolarTarget = 0;

  private landingTarget = { x: 0, y: 0, z: 0 };
  private landingCameraOffset = DEFAULT_LANDING_CAMERA_OFFSET;
  private landingProgress = 0;
  private landingProgressTarget = 0;

  private readonly pointer = new Vector2(0, 0);
  private readonly targetOffset = new Vector2(0, 0);
  private readonly currentOffset = new Vector2(0, 0);
  private scrollOffset = 0;
  private targetScrollOffset = 0;

  constructor(aspect: number) {
    this.instance = new PerspectiveCamera(50, aspect, 0.1, 200);
    this.instance.position.set(FPP_BASE.x, FPP_BASE.y, FPP_BASE.z);
  }

  setAspect(aspect: number): void {
    this.instance.aspect = aspect;
    this.instance.updateProjectionMatrix();
  }

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  setViewMode(mode: ViewMode): void {
    this.modeBlendTarget = mode === "tpp" ? 1 : 0;
    if (mode === "fpp") {
      this.orbitAzimuthTarget = 0;
      this.orbitPolarTarget = 0;
    }
    if (this.reducedMotion) {
      this.modeBlend = this.modeBlendTarget;
    }
  }

  setLandingTarget(target: { x: number; y: number; z: number }): void {
    this.landingTarget = target;
  }

  setLandingCameraOffset(offset: { x: number; y: number; z: number }): void {
    this.landingCameraOffset = offset;
  }

  setLandingActive(active: boolean): void {
    this.landingProgressTarget = active ? 1 : 0;
  }

  getLandingProgress(): number {
    return this.landingProgress;
  }

  onPointerMove(normalizedX: number, normalizedY: number): void {
    this.pointer.set(normalizedX, normalizedY);
  }

  onScroll(normalizedScroll: number): void {
    this.targetScrollOffset = normalizedScroll;
  }

  onOrbitDrag(deltaX: number, deltaY: number): void {
    this.orbitAzimuthTarget = clamp(this.orbitAzimuthTarget - deltaX * ORBIT_SENSITIVITY, -MAX_AZIMUTH, MAX_AZIMUTH);
    this.orbitPolarTarget = clamp(this.orbitPolarTarget + deltaY * ORBIT_SENSITIVITY, -MAX_POLAR, MAX_POLAR);
  }

  update(delta: number, motionScale: number): void {
    this.targetOffset.set(this.pointer.x * 0.35 * motionScale, this.pointer.y * 0.22 * motionScale);

    const offsetLerp = 1 - Math.exp(-OFFSET_LERP_FACTOR * delta);
    this.currentOffset.lerp(this.targetOffset, offsetLerp);
    this.scrollOffset += (this.targetScrollOffset - this.scrollOffset) * offsetLerp;

    const blendLerp = 1 - Math.exp(-BLEND_LERP_FACTOR * delta);
    this.modeBlend += (this.modeBlendTarget - this.modeBlend) * blendLerp;

    const orbitLerp = 1 - Math.exp(-ORBIT_LERP_FACTOR * delta);
    this.orbitAzimuth += (this.orbitAzimuthTarget - this.orbitAzimuth) * orbitLerp;
    this.orbitPolar += (this.orbitPolarTarget - this.orbitPolar) * orbitLerp;

    const landingLerp = this.reducedMotion ? 1 : 1 - Math.exp(-LANDING_LERP_FACTOR * delta);
    this.landingProgress += (this.landingProgressTarget - this.landingProgress) * landingLerp;

    const fppX = FPP_BASE.x + this.currentOffset.x;
    const fppY = FPP_BASE.y + this.currentOffset.y - this.scrollOffset * 0.6 * motionScale;
    const fppZ = FPP_BASE.z + this.scrollOffset * 0.8 * motionScale;

    const tppX = TPP_PIVOT.x + TPP_RADIUS * Math.sin(this.orbitAzimuth) * Math.cos(this.orbitPolar);
    const tppY = TPP_PIVOT.y + TPP_RADIUS * Math.sin(this.orbitPolar);
    const tppZ = TPP_PIVOT.z + TPP_RADIUS * Math.cos(this.orbitAzimuth) * Math.cos(this.orbitPolar);

    const modeBlend = this.modeBlend;
    const flightX = fppX + (tppX - fppX) * modeBlend;
    const flightY = fppY + (tppY - fppY) * modeBlend;
    const flightZ = fppZ + (tppZ - fppZ) * modeBlend;

    const landingCamX = this.landingTarget.x + this.landingCameraOffset.x;
    const landingCamY = this.landingTarget.y + this.landingCameraOffset.y;
    const landingCamZ = this.landingTarget.z + this.landingCameraOffset.z;

    const landing = this.landingProgress;
    this.instance.position.set(
      flightX + (landingCamX - flightX) * landing,
      flightY + (landingCamY - flightY) * landing,
      flightZ + (landingCamZ - flightZ) * landing
    );

    const flightLookAtX = TPP_PIVOT.x * modeBlend;
    const flightLookAtY = TPP_PIVOT.y * modeBlend;
    const flightLookAtZ = TPP_PIVOT.z * modeBlend;

    this.instance.lookAt(
      flightLookAtX + (this.landingTarget.x - flightLookAtX) * landing,
      flightLookAtY + (this.landingTarget.y - flightLookAtY) * landing,
      flightLookAtZ + (this.landingTarget.z - flightLookAtZ) * landing
    );
  }
}
