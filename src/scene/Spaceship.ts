import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  SphereGeometry,
  Vector3
} from "three";

const FADE_LERP_FACTOR = 4.5;
const BANK_LERP_FACTOR = 3.2;
const CRUISE_POSITION = { x: 0, y: 2.6, z: 8.5 };
const BANK_FROM_AZIMUTH = 0.7;
const PITCH_FROM_POLAR = 0.45;

function createWingGeometry(mirror: boolean): BufferGeometry {
  // A swept delta silhouette: inboard leading edge, outboard tip, inboard trailing edge.
  // The mirrored copy reverses winding order so both wings share the same normal
  // direction instead of lighting unevenly under a negative-scale mirror.
  const positions = mirror
    ? new Float32Array([-0.06, 0, -0.38, -0.1, 0, 0.56, -1.05, 0, 0.3])
    : new Float32Array([0.06, 0, -0.38, 1.05, 0, 0.3, 0.1, 0, 0.56]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function createFinGeometry(): BufferGeometry {
  const positions = new Float32Array([
    -0.03, 0, 0.2,
    0, 0.52, -0.22,
    0.03, 0, 0.32
  ]);
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class Spaceship {
  readonly group: Group;

  private readonly geometries: BufferGeometry[] = [];
  private readonly fadingMaterials: MeshPhongMaterial[] = [];
  private readonly cockpitMaterial: MeshPhongMaterial;
  private readonly engineGlowMaterial: MeshBasicMaterial;
  private readonly engineCoreMaterial: MeshBasicMaterial;

  private targetOpacity = 0;
  private currentOpacity = 0;
  private reducedMotion = false;
  private landingTarget = new Vector3(CRUISE_POSITION.x, CRUISE_POSITION.y, CRUISE_POSITION.z);
  private landingProgress = 0;
  private bankCurrent = 0;
  private pitchCurrent = 0;

  constructor() {
    this.group = new Group();

    // A faceted (low radial segment) hull reads as deliberately angular and
    // modern rather than a smooth rocket, and costs fewer triangles besides.
    const hullGeometry = new CylinderGeometry(0.08, 0.32, 2.4, 6);
    hullGeometry.rotateX(-Math.PI / 2);
    const hullMaterial = new MeshPhongMaterial({
      color: 0x838da0,
      shininess: 55,
      specular: 0x3d4654,
      transparent: true,
      depthWrite: false
    });
    const hull = new Mesh(hullGeometry, hullMaterial);
    hull.position.z = 0.1;

    const noseGeometry = new ConeGeometry(0.08, 0.55, 6);
    noseGeometry.rotateX(-Math.PI / 2);
    const nose = new Mesh(noseGeometry, hullMaterial);
    nose.position.z = -1.37;

    const spineGeometry = new BoxGeometry(0.045, 0.045, 1.6);
    const spineMaterial = new MeshPhongMaterial({
      color: 0x0a1f2b,
      emissive: 0x33d6ff,
      emissiveIntensity: 0.6,
      transparent: true,
      depthWrite: false
    });
    const spine = new Mesh(spineGeometry, spineMaterial);
    spine.position.set(0, 0.24, 0.2);
    // Two low trim strips along the flanks reuse the same thin box geometry
    // and material as the spine, so the modern accent lighting costs nothing
    // extra beyond two more draw calls on an already tiny object.
    const trimLeft = new Mesh(spineGeometry, spineMaterial);
    trimLeft.scale.z = 0.7;
    trimLeft.position.set(-0.16, 0.02, 0.35);
    const trimRight = new Mesh(spineGeometry, spineMaterial);
    trimRight.scale.z = 0.7;
    trimRight.position.set(0.16, 0.02, 0.35);

    const cockpitGeometry = new SphereGeometry(0.26, 8, 6);
    this.cockpitMaterial = new MeshPhongMaterial({
      color: 0x163548,
      emissive: 0x2fc8ff,
      emissiveIntensity: 0.55,
      shininess: 90,
      specular: 0x3fd0ff,
      transparent: true,
      depthWrite: false
    });
    const cockpit = new Mesh(cockpitGeometry, this.cockpitMaterial);
    cockpit.scale.set(1, 0.82, 1.3);
    cockpit.position.set(0, 0.15, -0.78);

    const wingGeometry = createWingGeometry(false);
    const wingGeometryMirrored = createWingGeometry(true);
    const wingMaterial = new MeshPhongMaterial({
      color: 0x5b6472,
      shininess: 65,
      specular: 0x323a46,
      transparent: true,
      depthWrite: false,
      side: DoubleSide
    });
    const wingLeft = new Mesh(wingGeometryMirrored, wingMaterial);
    wingLeft.position.set(-0.4, -0.02, 0.32);
    wingLeft.rotation.y = -0.08;
    const wingRight = new Mesh(wingGeometry, wingMaterial);
    wingRight.position.set(0.4, -0.02, 0.32);
    wingRight.rotation.y = 0.08;

    const finGeometry = createFinGeometry();
    const fin = new Mesh(finGeometry, wingMaterial);
    fin.position.set(0, 0.16, 1.0);

    // Small forward canards give a modern multi-surface silhouette for free:
    // they reuse the wing geometries at a smaller scale, no new allocation.
    const canardLeft = new Mesh(wingGeometryMirrored, wingMaterial);
    canardLeft.scale.setScalar(0.4);
    canardLeft.position.set(-0.14, -0.01, -0.95);
    const canardRight = new Mesh(wingGeometry, wingMaterial);
    canardRight.scale.setScalar(0.4);
    canardRight.position.set(0.14, -0.01, -0.95);

    const engineGlowGeometry = new SphereGeometry(0.1, 6, 6);
    this.engineGlowMaterial = new MeshBasicMaterial({
      color: 0x6fd8ff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false
    });
    const engineCoreGeometry = new SphereGeometry(0.045, 6, 6);
    this.engineCoreMaterial = new MeshBasicMaterial({
      color: 0xdff6ff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false
    });

    const engineLeftGlow = new Mesh(engineGlowGeometry, this.engineGlowMaterial);
    engineLeftGlow.position.set(-0.22, 0, 1.1);
    engineLeftGlow.scale.z = 1.6;
    const engineRightGlow = new Mesh(engineGlowGeometry, this.engineGlowMaterial);
    engineRightGlow.position.set(0.22, 0, 1.1);
    engineRightGlow.scale.z = 1.6;

    const engineLeftCore = new Mesh(engineCoreGeometry, this.engineCoreMaterial);
    engineLeftCore.position.set(-0.22, 0, 1.05);
    const engineRightCore = new Mesh(engineCoreGeometry, this.engineCoreMaterial);
    engineRightCore.position.set(0.22, 0, 1.05);

    this.group.add(
      hull,
      nose,
      spine,
      trimLeft,
      trimRight,
      cockpit,
      wingLeft,
      wingRight,
      fin,
      canardLeft,
      canardRight,
      engineLeftGlow,
      engineRightGlow,
      engineLeftCore,
      engineRightCore
    );
    this.group.position.set(CRUISE_POSITION.x, CRUISE_POSITION.y, CRUISE_POSITION.z);
    this.group.visible = false;

    this.geometries.push(
      hullGeometry,
      noseGeometry,
      spineGeometry,
      cockpitGeometry,
      wingGeometry,
      wingGeometryMirrored,
      finGeometry,
      engineGlowGeometry,
      engineCoreGeometry
    );
    this.fadingMaterials.push(hullMaterial, spineMaterial, wingMaterial);
  }

  setReducedMotion(reducedMotion: boolean): void {
    this.reducedMotion = reducedMotion;
  }

  setLandingTarget(target: Vector3): void {
    this.landingTarget.copy(target);
  }

  setLandingProgress(progress: number): void {
    this.landingProgress = progress;
  }

  setTargetVisible(visible: boolean): void {
    this.targetOpacity = visible ? 1 : 0;
    if (visible) {
      this.group.visible = true;
    }
    if (this.reducedMotion) {
      this.currentOpacity = this.targetOpacity;
      if (!visible) {
        this.group.visible = false;
      }
    }
  }

  update(elapsed: number, delta: number, motionScale: number, orbitAzimuth: number, orbitPolar: number): void {
    const fadeLerp = 1 - Math.exp(-FADE_LERP_FACTOR * delta);
    this.currentOpacity += (this.targetOpacity - this.currentOpacity) * fadeLerp;

    if (this.currentOpacity <= 0.002 && this.targetOpacity === 0) {
      this.group.visible = false;
      return;
    }

    for (const material of this.fadingMaterials) {
      material.opacity = this.currentOpacity;
    }
    this.cockpitMaterial.opacity = this.currentOpacity * 0.92;

    const landing = this.landingProgress;
    const settle = 1 - landing;

    const flicker = Math.max(motionScale, 0.25) * (1 - landing * 0.6);
    const glow = (0.5 + 0.3 * Math.sin(elapsed * 7.0) * flicker) * this.currentOpacity;
    this.engineGlowMaterial.opacity = glow;
    this.engineCoreMaterial.opacity = Math.min(glow * 1.6, this.currentOpacity);

    const baseX = CRUISE_POSITION.x + (this.landingTarget.x - CRUISE_POSITION.x) * landing;
    const baseY = CRUISE_POSITION.y + (this.landingTarget.y - CRUISE_POSITION.y) * landing;
    const baseZ = CRUISE_POSITION.z + (this.landingTarget.z - CRUISE_POSITION.z) * landing;

    this.group.position.set(
      baseX,
      baseY + Math.sin(elapsed * 0.6) * 0.06 * motionScale * settle,
      baseZ
    );

    const bankLerp = this.reducedMotion ? 1 : 1 - Math.exp(-BANK_LERP_FACTOR * delta);
    const bankTarget = -orbitAzimuth * BANK_FROM_AZIMUTH * settle;
    const pitchTarget = orbitPolar * PITCH_FROM_POLAR * settle;
    this.bankCurrent += (bankTarget - this.bankCurrent) * bankLerp;
    this.pitchCurrent += (pitchTarget - this.pitchCurrent) * bankLerp;

    const dive = -Math.sin(landing * Math.PI) * 0.3;
    this.group.rotation.x = dive + this.pitchCurrent + Math.sin(elapsed * 0.35) * 0.015 * motionScale * settle;
    this.group.rotation.z = this.bankCurrent + Math.sin(elapsed * 0.4) * 0.03 * motionScale * settle;
  }

  dispose(): void {
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    for (const material of this.fadingMaterials) {
      material.dispose();
    }
    this.cockpitMaterial.dispose();
    this.engineGlowMaterial.dispose();
    this.engineCoreMaterial.dispose();
  }
}
