import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhongMaterial,
  SphereGeometry,
  Vector3
} from "three";

const FADE_LERP_FACTOR = 4.5;
const CRUISE_POSITION = { x: 0, y: 2.6, z: 8.5 };

export class Spaceship {
  readonly group: Group;

  private readonly geometries: BufferGeometry[] = [];
  private readonly fadingMaterials: MeshPhongMaterial[] = [];
  private readonly engineMaterial: MeshBasicMaterial;

  private targetOpacity = 0;
  private currentOpacity = 0;
  private reducedMotion = false;
  private landingTarget = new Vector3(CRUISE_POSITION.x, CRUISE_POSITION.y, CRUISE_POSITION.z);
  private landingProgress = 0;

  constructor() {
    this.group = new Group();

    const hullGeometry = new CylinderGeometry(0.22, 0.48, 2.5, 8);
    hullGeometry.rotateX(-Math.PI / 2);
    const hullMaterial = new MeshPhongMaterial({
      color: 0x1a1d26,
      shininess: 22,
      specular: 0x33465c,
      transparent: true,
      depthWrite: false
    });
    const hull = new Mesh(hullGeometry, hullMaterial);

    const cockpitGeometry = new SphereGeometry(0.3, 12, 12);
    const cockpitMaterial = new MeshPhongMaterial({
      color: 0x0c2233,
      emissive: 0x2f6fb0,
      emissiveIntensity: 0.65,
      shininess: 55,
      transparent: true,
      depthWrite: false
    });
    const cockpit = new Mesh(cockpitGeometry, cockpitMaterial);
    cockpit.position.set(0, 0.14, -0.95);

    const wingGeometry = new BoxGeometry(1.5, 0.05, 0.55);
    const wingMaterial = new MeshPhongMaterial({
      color: 0x13151b,
      shininess: 16,
      transparent: true,
      depthWrite: false
    });
    const wingLeft = new Mesh(wingGeometry, wingMaterial);
    wingLeft.position.set(-0.78, -0.02, 0.35);
    wingLeft.rotation.z = 0.06;
    const wingRight = wingLeft.clone();
    wingRight.position.x = 0.78;
    wingRight.rotation.z = -0.06;

    const engineGeometry = new SphereGeometry(0.13, 8, 8);
    this.engineMaterial = new MeshBasicMaterial({
      color: 0x6fd8ff,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false
    });
    const engineLeft = new Mesh(engineGeometry, this.engineMaterial);
    engineLeft.position.set(-0.32, 0, 1.2);
    const engineRight = new Mesh(engineGeometry, this.engineMaterial);
    engineRight.position.set(0.32, 0, 1.2);

    this.group.add(hull, cockpit, wingLeft, wingRight, engineLeft, engineRight);
    this.group.position.set(CRUISE_POSITION.x, CRUISE_POSITION.y, CRUISE_POSITION.z);
    this.group.visible = false;

    this.geometries.push(hullGeometry, cockpitGeometry, wingGeometry, engineGeometry);
    this.fadingMaterials.push(hullMaterial, cockpitMaterial, wingMaterial);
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

  update(elapsed: number, delta: number, motionScale: number): void {
    const fadeLerp = 1 - Math.exp(-FADE_LERP_FACTOR * delta);
    this.currentOpacity += (this.targetOpacity - this.currentOpacity) * fadeLerp;

    if (this.currentOpacity <= 0.002 && this.targetOpacity === 0) {
      this.group.visible = false;
      return;
    }

    for (const material of this.fadingMaterials) {
      material.opacity = this.currentOpacity;
    }

    const landing = this.landingProgress;
    const settle = 1 - landing;

    const flicker = Math.max(motionScale, 0.25) * (1 - landing * 0.6);
    this.engineMaterial.opacity = (0.55 + 0.35 * Math.sin(elapsed * 7.0) * flicker) * this.currentOpacity;

    const baseX = CRUISE_POSITION.x + (this.landingTarget.x - CRUISE_POSITION.x) * landing;
    const baseY = CRUISE_POSITION.y + (this.landingTarget.y - CRUISE_POSITION.y) * landing;
    const baseZ = CRUISE_POSITION.z + (this.landingTarget.z - CRUISE_POSITION.z) * landing;

    this.group.position.set(
      baseX,
      baseY + Math.sin(elapsed * 0.6) * 0.06 * motionScale * settle,
      baseZ
    );

    const dive = -Math.sin(landing * Math.PI) * 0.3;
    this.group.rotation.x = dive + Math.sin(elapsed * 0.35) * 0.015 * motionScale * settle;
    this.group.rotation.z = Math.sin(elapsed * 0.4) * 0.03 * motionScale * settle;
  }

  dispose(): void {
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    for (const material of this.fadingMaterials) {
      material.dispose();
    }
    this.engineMaterial.dispose();
  }
}
