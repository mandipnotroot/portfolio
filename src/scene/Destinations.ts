import {
  AdditiveBlending,
  BackSide,
  CircleGeometry,
  Group,
  Mesh,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from "three";
import type { PlanetSurface } from "./PlanetSurface";

export interface DestinationDef {
  id: string;
  position: { x: number; y: number; z: number };
  radius: number;
  colorA: [number, number, number];
  colorB: [number, number, number];
  glow: [number, number, number];
  beacon: [number, number, number];
}

export const DESTINATION_DEFS: DestinationDef[] = [
  {
    id: "about",
    position: { x: -9, y: -3.2, z: -21 },
    radius: 1.05,
    colorA: [0.03, 0.05, 0.09],
    colorB: [0.5, 0.72, 0.95],
    glow: [0.5, 0.75, 1.0],
    beacon: [0.65, 0.82, 1.0]
  },
  {
    id: "skills",
    position: { x: -9.5, y: 3.4, z: -25 },
    radius: 1.1,
    colorA: [0.08, 0.03, 0.02],
    colorB: [0.72, 0.4, 0.26],
    glow: [0.9, 0.48, 0.32],
    beacon: [1.0, 0.65, 0.42]
  },
  {
    id: "projects",
    position: { x: 9, y: -3, z: -23 },
    radius: 1.0,
    colorA: [0.03, 0.06, 0.04],
    colorB: [0.42, 0.62, 0.4],
    glow: [0.55, 0.85, 0.55],
    beacon: [0.6, 0.9, 0.62]
  },
  {
    id: "contact",
    position: { x: 9.5, y: 3.2, z: -27 },
    radius: 1.1,
    colorA: [0.05, 0.02, 0.09],
    colorB: [0.52, 0.34, 0.74],
    glow: [0.65, 0.45, 0.95],
    beacon: [0.78, 0.6, 1.0]
  }
];

// Baseline tuning from the original single landing planet (radius 3.4). The
// camera and ship landing offsets scale with each destination's own radius so
// a "landed" view looks equally close regardless of how big that planet is.
const RADIUS_BASELINE = 3.4;
const CAMERA_OFFSET_BASELINE = { x: 2.2, y: 3.6, z: 7.2 };
const SHIP_CLEARANCE_BASELINE = 0.9;
const SHIP_FORWARD_BASELINE = 1.8;

export function getLandingCameraOffset(radius: number): { x: number; y: number; z: number } {
  const scale = radius / RADIUS_BASELINE;
  return {
    x: CAMERA_OFFSET_BASELINE.x * scale,
    y: CAMERA_OFFSET_BASELINE.y * scale,
    z: CAMERA_OFFSET_BASELINE.z * scale
  };
}

function getShipOffset(radius: number): { x: number; y: number; z: number } {
  const scale = radius / RADIUS_BASELINE;
  return {
    x: 0,
    y: radius + SHIP_CLEARANCE_BASELINE * scale,
    z: SHIP_FORWARD_BASELINE * scale
  };
}

const CORE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPosition;
  varying vec3 vSurfacePosition;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    vSurfacePosition = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORE_FRAGMENT_SHADER = /* glsl */ `
    precision highp float;

    uniform vec3 uLightDirection;
    uniform vec3 uBaseColorA;
    uniform vec3 uBaseColorB;
    uniform vec3 uCameraPosition;
    uniform highp sampler3D uSurface;
    uniform float uSeed;

    varying vec3 vNormal;
    varying vec3 vWorldPosition;
    varying vec3 vSurfacePosition;

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);

      float diffuse = max(dot(normal, normalize(uLightDirection)), 0.0);
      float terminator = smoothstep(0.0, 0.55, diffuse);

      float grain = texture(uSurface, vSurfacePosition * 0.45 + vec3(uSeed)).r;
      vec3 surface = mix(uBaseColorA, uBaseColorB, grain);

      float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.5);

      vec3 lit = surface * (0.12 + terminator * 0.95);
      lit += fresnel * 0.22 * uBaseColorB;

      gl_FragColor = vec4(lit, 1.0);
    }
  `;

const ATMOSPHERE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vNormal;

  void main() {
    vNormal = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ATMOSPHERE_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform vec3 uGlowColor;
  varying vec3 vNormal;

  void main() {
    float intensity = pow(0.68 - max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0), 3.0);
    gl_FragColor = vec4(uGlowColor, clamp(intensity, 0.0, 1.0) * 0.9);
  }
`;

const BEACON_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEACON_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform vec3 uColor;
  uniform float uArrival;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    vec2 centered = vUv - 0.5;
    float radius = length(centered) * 2.0;
    float rings = 0.5 + 0.5 * sin(radius * 26.0 - uTime * 2.4);
    float falloff = smoothstep(1.0, 0.0, radius);
    float alpha = falloff * rings * uArrival * 0.8;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

interface DestinationInstance {
  id: string;
  group: Group;
  coreMesh: Mesh;
  coreMaterial: ShaderMaterial;
  atmosphereMaterial: ShaderMaterial;
  beaconMaterial: ShaderMaterial;
  beaconMesh: Mesh;
  position: Vector3;
  shipTarget: Vector3;
  radius: number;
  arrival: number;
  hoverTarget: number;
  hoverCurrent: number;
  pulse: number;
}

export class Destinations {
  readonly group: Group;

  private readonly instances: DestinationInstance[] = [];
  private readonly coreGeometry: SphereGeometry;
  private readonly atmosphereGeometry: SphereGeometry;
  private readonly beaconGeometry: CircleGeometry;

  constructor(isCompact: boolean, defs: DestinationDef[], surface: PlanetSurface) {
    this.group = new Group();

    const segments = isCompact ? 24 : 40;

    this.coreGeometry = new SphereGeometry(1, segments, segments);
    this.atmosphereGeometry = new SphereGeometry(1.07, segments, segments);
    this.beaconGeometry = new CircleGeometry(0.4, isCompact ? 24 : 32);

    for (const def of defs) {
      const coreMaterial = new ShaderMaterial({
        uniforms: {
          uLightDirection: { value: new Vector3(4, 2.5, 5) },
          uBaseColorA: { value: def.colorA },
          uBaseColorB: { value: def.colorB },
          uCameraPosition: { value: new Vector3() },
          uSurface: { value: surface.texture },
          uSeed: { value: Math.random() }
        },
        vertexShader: CORE_VERTEX_SHADER,
        fragmentShader: CORE_FRAGMENT_SHADER
      });
      const core = new Mesh(this.coreGeometry, coreMaterial);

      const atmosphereMaterial = new ShaderMaterial({
        uniforms: { uGlowColor: { value: def.glow } },
        vertexShader: ATMOSPHERE_VERTEX_SHADER,
        fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: BackSide,
        blending: AdditiveBlending
      });
      const atmosphere = new Mesh(this.atmosphereGeometry, atmosphereMaterial);

      const beaconMaterial = new ShaderMaterial({
        uniforms: {
          uColor: { value: def.beacon },
          uArrival: { value: 0 },
          uTime: { value: 0 }
        },
        vertexShader: BEACON_VERTEX_SHADER,
        fragmentShader: BEACON_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending
      });
      const beacon = new Mesh(this.beaconGeometry, beaconMaterial);
      beacon.visible = false;
      beacon.position.set(0, 1.03, 0.6);
      beacon.rotation.x = -Math.PI / 2;

      const instanceGroup = new Group();
      instanceGroup.scale.setScalar(def.radius);
      instanceGroup.add(core, atmosphere, beacon);
      instanceGroup.position.set(def.position.x, def.position.y, def.position.z);

      this.group.add(instanceGroup);

      const shipOffset = getShipOffset(def.radius);

      this.instances.push({
        id: def.id,
        group: instanceGroup,
        coreMesh: core,
        coreMaterial,
        atmosphereMaterial,
        beaconMaterial,
        beaconMesh: beacon,
        position: new Vector3(def.position.x, def.position.y, def.position.z),
        shipTarget: new Vector3(
          def.position.x + shipOffset.x,
          def.position.y + shipOffset.y,
          def.position.z + shipOffset.z
        ),
        radius: def.radius,
        arrival: 0,
        hoverTarget: 0,
        hoverCurrent: 0,
        pulse: 0
      });
    }
  }

  update(
    elapsed: number,
    delta: number,
    motionScale: number,
    cameraPosition: Vector3,
    activeId: string | null,
    arrivalProgress: number
  ): void {
    const arrivalLerp = 1 - Math.exp(-6 * delta);
    const hoverLerp = 1 - Math.exp(-6 * delta);

    for (const instance of this.instances) {
      instance.coreMaterial.uniforms.uCameraPosition.value.copy(cameraPosition);
      instance.beaconMaterial.uniforms.uTime.value = elapsed;

      const arrivalTarget = instance.id === activeId ? arrivalProgress : 0;
      instance.arrival += (arrivalTarget - instance.arrival) * arrivalLerp;
      instance.beaconMaterial.uniforms.uArrival.value = instance.arrival;
      instance.beaconMesh.visible = instance.arrival > 0.001;

      instance.hoverCurrent += (instance.hoverTarget - instance.hoverCurrent) * hoverLerp;
      instance.pulse *= Math.exp(-3.2 * delta);

      const highlight = Math.min(instance.hoverCurrent * 0.8 + instance.pulse, 1.4);
      instance.group.scale.setScalar(instance.radius * (1 + highlight * 0.05));
      instance.group.rotation.y += 0.03 * delta * motionScale;
    }
  }

  getInteractiveMeshes(): Mesh[] {
    return this.instances.map((instance) => instance.coreMesh);
  }

  idForMesh(mesh: Object3D): string | null {
    const instance = this.instances.find((candidate) => candidate.coreMesh === mesh);
    return instance ? instance.id : null;
  }

  getPositionFor(id: string): Vector3 | null {
    return this.instances.find((instance) => instance.id === id)?.position ?? null;
  }

  getShipTargetFor(id: string): Vector3 | null {
    return this.instances.find((instance) => instance.id === id)?.shipTarget ?? null;
  }

  getRadiusFor(id: string): number | null {
    return this.instances.find((instance) => instance.id === id)?.radius ?? null;
  }

  setHoverMesh(mesh: Object3D | null): void {
    for (const instance of this.instances) {
      instance.hoverTarget = instance.coreMesh === mesh ? 1 : 0;
    }
  }

  pulseMesh(mesh: Object3D): void {
    const instance = this.instances.find((candidate) => candidate.coreMesh === mesh);
    if (instance) {
      instance.pulse = 1.2;
    }
  }

  dispose(): void {
    for (const instance of this.instances) {
      instance.coreMaterial.dispose();
      instance.atmosphereMaterial.dispose();
      instance.beaconMaterial.dispose();
    }
    this.coreGeometry.dispose();
    this.atmosphereGeometry.dispose();
    this.beaconGeometry.dispose();
  }
}
