import { MathUtils, PerspectiveCamera, Vector2, Vector3 } from "three";

export type ViewMode = "fpp" | "tpp" | "cockpit";

const OFFSET_LERP_FACTOR = 2.4;
const BLEND_LERP_FACTOR = 1.6;
const ORBIT_LERP_FACTOR = 5.5;
const LANDING_LERP_FACTOR = 1.1;
// Deliberately slower than the pointer offset so a section change reads as a
// heavy drift of the whole view rather than a twitch.
const NUDGE_LERP_FACTOR = 0.9;
// Section focus: the first person view turns toward a planet and drifts a
// little closer, slowly. The planet is framed right of center so it sits
// beside the slab text rather than behind it.
const FOCUS_LERP_FACTOR = 0.7;
const FOCUS_DRIFT = 0.25;
const FOCUS_SCREEN_X = 0.42;
const FOCUS_Y_FOLLOW = 0.75;
const FOV = 50;
const TAN_HALF_FOV = Math.tan(MathUtils.degToRad(FOV) / 2);
const ORBIT_SENSITIVITY = 0.0035;
const MAX_AZIMUTH = Math.PI * 0.42;
const MAX_POLAR = 0.55;

const FPP_BASE = { x: 0, y: 0, z: 7.5 };
const TPP_PIVOT = { x: 0, y: 2.6, z: 8.5 };
const TPP_RADIUS = 6.5;
// A dead-stern chase angle hides the ship's silhouette behind its own engines.
// Default to a gentle three-quarter angle so the hull and wings read clearly;
// the visitor can still drag back to a straight tail view if they want it.
const DEFAULT_TPP_AZIMUTH = 0.34;
const DEFAULT_TPP_POLAR = 0.1;
const DEFAULT_LANDING_CAMERA_OFFSET = { x: 2.2, y: 3.6, z: 7.2 };

// Cockpit mode sits the camera at the pilot's eye point, just behind the
// canopy, and looks around using yaw/pitch instead of orbiting a pivot.
const COCKPIT_EYE_OFFSET = { x: 0, y: 0.1, z: -0.55 };
const COCKPIT_LOOK_DISTANCE = 12;
const COCKPIT_YAW_RANGE = 0.7;
const COCKPIT_PITCH_RANGE = 0.4;
const COCKPIT_MAX_YAW = Math.PI * 0.85;
const COCKPIT_KEY_YAW_RATE = 1.0;
const COCKPIT_LOOK_LERP_FACTOR = 4.0;
const COCKPIT_ROLL_LERP_FACTOR = 3.0;
const COCKPIT_ROLL_FROM_YAW = 0.5;
const INTERIOR_BLEND_LERP_FACTOR = 2.2;
const THROTTLE_LERP_FACTOR = 3.2;
const THROTTLE_BOOST_GAIN = 1.4;
const THROTTLE_BRAKE_GAIN = 0.88;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export class Camera {
  readonly instance: PerspectiveCamera;

  private reducedMotion = false;
  private mode: ViewMode = "fpp";
  private modeBlend = 0;
  private modeBlendTarget = 0;
  private interiorBlend = 0;
  private interiorBlendTarget = 0;

  private orbitAzimuth = 0;
  private orbitAzimuthTarget = 0;
  private orbitPolar = 0;
  private orbitPolarTarget = 0;

  // The pointer and the keyboard each steer their own share of the look
  // angle, then get summed. Keeping them separate means centering the mouse
  // can't fight (and cancel out) a heading change made with the keys.
  private cockpitPointerYaw = 0;
  private cockpitKeyYaw = 0;
  private cockpitPitch = 0;
  private cockpitRoll = 0;
  private keyYawInput = 0;
  private throttleInput = 0;
  private throttleMultiplier = 1;

  private landingTarget = { x: 0, y: 0, z: 0 };
  private landingCameraOffset = DEFAULT_LANDING_CAMERA_OFFSET;
  private landingProgress = 0;
  private landingProgressTarget = 0;

  private readonly pointer = new Vector2(0, 0);
  private readonly targetOffset = new Vector2(0, 0);
  private readonly currentOffset = new Vector2(0, 0);
  private scrollOffset = 0;
  private targetScrollOffset = 0;
  private readonly nudge = new Vector2(0, 0);
  private readonly focusPoint = new Vector3();
  private readonly focusPointTarget = new Vector3();
  private focusBlend = 0;
  private focusBlendTarget = 0;
  private readonly targetNudge = new Vector2(0, 0);

  constructor(aspect: number) {
    this.instance = new PerspectiveCamera(FOV, aspect, 0.1, 200);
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
    this.mode = mode;
    this.modeBlendTarget = mode === "fpp" ? 0 : 1;
    this.interiorBlendTarget = mode === "cockpit" ? 1 : 0;

    if (mode === "fpp") {
      this.orbitAzimuthTarget = 0;
      this.orbitPolarTarget = 0;
    } else if (mode === "tpp") {
      this.orbitAzimuthTarget = DEFAULT_TPP_AZIMUTH;
      this.orbitPolarTarget = DEFAULT_TPP_POLAR;
    }

    if (mode !== "cockpit") {
      this.keyYawInput = 0;
      this.throttleInput = 0;
      this.cockpitKeyYaw = 0;
      this.cockpitPointerYaw = 0;
    }

    if (this.reducedMotion) {
      this.modeBlend = this.modeBlendTarget;
      this.interiorBlend = this.interiorBlendTarget;
      this.orbitAzimuth = this.orbitAzimuthTarget;
      this.orbitPolar = this.orbitPolarTarget;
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

  getOrbitAzimuth(): number {
    return this.orbitAzimuth;
  }

  getOrbitPolar(): number {
    return this.orbitPolar;
  }

  /** Multiplier applied to the stars/planets travel speed while piloting from the cockpit. */
  getThrottleMultiplier(): number {
    return this.throttleMultiplier;
  }

  onPointerMove(normalizedX: number, normalizedY: number): void {
    this.pointer.set(normalizedX, normalizedY);
  }

  onScroll(normalizedScroll: number): void {
    this.targetScrollOffset = normalizedScroll;
  }

  /** Small cosmetic offset of the first person view, driven by the content section in view. */
  setSectionNudge(x: number, y: number): void {
    this.targetNudge.set(x, y);
    if (this.reducedMotion) {
      this.nudge.copy(this.targetNudge);
    }
  }

  /** World point to turn toward while a content section is in view, or null to return to rest. */
  setFocusTarget(target: { x: number; y: number; z: number } | null): void {
    if (!target) {
      this.focusBlendTarget = 0;
      return;
    }
    this.focusPointTarget.set(target.x, target.y, target.z);
    // Starting from rest, there is no previous point to glide from.
    if (this.focusBlend < 0.001) {
      this.focusPoint.copy(this.focusPointTarget);
    }
    this.focusBlendTarget = 1;
  }

  onOrbitDrag(deltaX: number, deltaY: number): void {
    this.orbitAzimuthTarget = clamp(this.orbitAzimuthTarget - deltaX * ORBIT_SENSITIVITY, -MAX_AZIMUTH, MAX_AZIMUTH);
    this.orbitPolarTarget = clamp(this.orbitPolarTarget + deltaY * ORBIT_SENSITIVITY, -MAX_POLAR, MAX_POLAR);
  }

  /** -1 (left), 0, or 1 (right); held keyboard input for turning the ship while piloting. */
  setCockpitYawInput(direction: number): void {
    this.keyYawInput = clamp(direction, -1, 1);
  }

  /** -1 (brake), 0, or 1 (boost); held keyboard input for throttle while piloting. */
  setThrottleInput(direction: number): void {
    this.throttleInput = clamp(direction, -1, 1);
  }

  update(delta: number, motionScale: number): void {
    this.targetOffset.set(this.pointer.x * 0.35 * motionScale, this.pointer.y * 0.22 * motionScale);

    const offsetLerp = 1 - Math.exp(-OFFSET_LERP_FACTOR * delta);
    this.currentOffset.lerp(this.targetOffset, offsetLerp);
    this.scrollOffset += (this.targetScrollOffset - this.scrollOffset) * offsetLerp;
    this.nudge.lerp(this.targetNudge, 1 - Math.exp(-NUDGE_LERP_FACTOR * delta));
    const focusLerp = 1 - Math.exp(-FOCUS_LERP_FACTOR * delta);
    this.focusBlend += (this.focusBlendTarget - this.focusBlend) * focusLerp;
    this.focusPoint.lerp(this.focusPointTarget, focusLerp);
    // Scaled by motionScale so reduced motion all but removes the turn.
    const focus = this.focusBlend * motionScale;

    const blendLerp = 1 - Math.exp(-BLEND_LERP_FACTOR * delta);
    this.modeBlend += (this.modeBlendTarget - this.modeBlend) * blendLerp;

    const interiorLerp = this.reducedMotion ? 1 : 1 - Math.exp(-INTERIOR_BLEND_LERP_FACTOR * delta);
    this.interiorBlend += (this.interiorBlendTarget - this.interiorBlend) * interiorLerp;

    const orbitLerp = 1 - Math.exp(-ORBIT_LERP_FACTOR * delta);
    this.orbitAzimuth += (this.orbitAzimuthTarget - this.orbitAzimuth) * orbitLerp;
    this.orbitPolar += (this.orbitPolarTarget - this.orbitPolar) * orbitLerp;

    // Mouse/touch pointer position steers its own share of the look angle;
    // held keys accumulate the rest independently, so centering the pointer
    // can't undo a turn made with the keyboard (and vice versa).
    const isCockpit = this.mode === "cockpit";
    const lookLerp = this.reducedMotion ? 1 : 1 - Math.exp(-COCKPIT_LOOK_LERP_FACTOR * delta);
    const cockpitYawTarget = isCockpit ? this.pointer.x * COCKPIT_YAW_RANGE : 0;
    const cockpitPitchTarget = isCockpit ? this.pointer.y * COCKPIT_PITCH_RANGE : 0;
    this.cockpitPitch += (cockpitPitchTarget - this.cockpitPitch) * lookLerp;
    this.cockpitPointerYaw += (cockpitYawTarget - this.cockpitPointerYaw) * lookLerp;
    if (isCockpit) {
      this.cockpitKeyYaw = clamp(
        this.cockpitKeyYaw + this.keyYawInput * COCKPIT_KEY_YAW_RATE * motionScale * delta,
        -COCKPIT_MAX_YAW,
        COCKPIT_MAX_YAW
      );
    }
    const cockpitYaw = clamp(this.cockpitPointerYaw + this.cockpitKeyYaw, -COCKPIT_MAX_YAW, COCKPIT_MAX_YAW);

    const rollTarget = isCockpit ? -this.keyYawInput * COCKPIT_ROLL_FROM_YAW : 0;
    const rollLerp = this.reducedMotion ? 1 : 1 - Math.exp(-COCKPIT_ROLL_LERP_FACTOR * delta);
    this.cockpitRoll += (rollTarget - this.cockpitRoll) * rollLerp;

    const throttleDirection = isCockpit ? this.throttleInput : 0;
    const throttleGain = throttleDirection >= 0 ? THROTTLE_BOOST_GAIN : THROTTLE_BRAKE_GAIN;
    const throttleTarget = 1 + throttleDirection * throttleGain * motionScale;
    const throttleLerp = this.reducedMotion ? 1 : 1 - Math.exp(-THROTTLE_LERP_FACTOR * delta);
    this.throttleMultiplier += (throttleTarget - this.throttleMultiplier) * throttleLerp;
    const landingLerp = this.reducedMotion ? 1 : 1 - Math.exp(-LANDING_LERP_FACTOR * delta);
    this.landingProgress += (this.landingProgressTarget - this.landingProgress) * landingLerp;

    const restX = FPP_BASE.x + this.currentOffset.x + this.nudge.x * motionScale;
    const restY = FPP_BASE.y + this.currentOffset.y + this.nudge.y * motionScale - this.scrollOffset * 0.6 * motionScale;
    const restZ = FPP_BASE.z + this.scrollOffset * 0.8 * motionScale;
    const focusPoint = this.focusPoint;
    const fppX = restX + (focusPoint.x - restX) * FOCUS_DRIFT * focus;
    const fppY = restY + (focusPoint.y - restY) * FOCUS_DRIFT * focus;
    const fppZ = restZ + (focusPoint.z - restZ) * FOCUS_DRIFT * focus;

    const focusDepth = Math.max(fppZ - focusPoint.z, 1);
    const focusSideOffset = FOCUS_SCREEN_X * focusDepth * TAN_HALF_FOV * this.instance.aspect;
    const fppLookX = (focusPoint.x - focusSideOffset) * focus;
    const fppLookY = focusPoint.y * FOCUS_Y_FOLLOW * focus;
    const fppLookZ = focusPoint.z * focus;

    const tppX = TPP_PIVOT.x + TPP_RADIUS * Math.sin(this.orbitAzimuth) * Math.cos(this.orbitPolar);
    const tppY = TPP_PIVOT.y + TPP_RADIUS * Math.sin(this.orbitPolar);
    const tppZ = TPP_PIVOT.z + TPP_RADIUS * Math.cos(this.orbitAzimuth) * Math.cos(this.orbitPolar);

    const cockpitX = TPP_PIVOT.x + COCKPIT_EYE_OFFSET.x;
    const cockpitY = TPP_PIVOT.y + COCKPIT_EYE_OFFSET.y;
    const cockpitZ = TPP_PIVOT.z + COCKPIT_EYE_OFFSET.z;

    const interior = this.interiorBlend;
    const shipX = tppX + (cockpitX - tppX) * interior;
    const shipY = tppY + (cockpitY - tppY) * interior;
    const shipZ = tppZ + (cockpitZ - tppZ) * interior;

    const modeBlend = this.modeBlend;
    const flightX = fppX + (shipX - fppX) * modeBlend;
    const flightY = fppY + (shipY - fppY) * modeBlend;
    const flightZ = fppZ + (shipZ - fppZ) * modeBlend;

    const landingCamX = this.landingTarget.x + this.landingCameraOffset.x;
    const landingCamY = this.landingTarget.y + this.landingCameraOffset.y;
    const landingCamZ = this.landingTarget.z + this.landingCameraOffset.z;

    const landing = this.landingProgress;
    this.instance.position.set(
      flightX + (landingCamX - flightX) * landing,
      flightY + (landingCamY - flightY) * landing,
      flightZ + (landingCamZ - flightZ) * landing
    );

    // The ship's nose rests on -Z, so yaw/pitch of zero looks straight ahead.
    const cosPitch = Math.cos(this.cockpitPitch);
    const cockpitLookX = cockpitX + Math.sin(cockpitYaw) * cosPitch * COCKPIT_LOOK_DISTANCE;
    const cockpitLookY = cockpitY + Math.sin(this.cockpitPitch) * COCKPIT_LOOK_DISTANCE;
    const cockpitLookZ = cockpitZ - Math.cos(cockpitYaw) * cosPitch * COCKPIT_LOOK_DISTANCE;

    const shipLookAtX = TPP_PIVOT.x + (cockpitLookX - TPP_PIVOT.x) * interior;
    const shipLookAtY = TPP_PIVOT.y + (cockpitLookY - TPP_PIVOT.y) * interior;
    const shipLookAtZ = TPP_PIVOT.z + (cockpitLookZ - TPP_PIVOT.z) * interior;

    const flightLookAtX = fppLookX + (shipLookAtX - fppLookX) * modeBlend;
    const flightLookAtY = fppLookY + (shipLookAtY - fppLookY) * modeBlend;
    const flightLookAtZ = fppLookZ + (shipLookAtZ - fppLookZ) * modeBlend;

    this.instance.lookAt(
      flightLookAtX + (this.landingTarget.x - flightLookAtX) * landing,
      flightLookAtY + (this.landingTarget.y - flightLookAtY) * landing,
      flightLookAtZ + (this.landingTarget.z - flightLookAtZ) * landing
    );

    if (this.cockpitRoll !== 0) {
      this.instance.rotateZ(this.cockpitRoll * (1 - landing));
    }
  }
}
