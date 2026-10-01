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

  void main() {
    vNormal = normalize(normalMatrix * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function createCoreFragmentShader(octaves: number): string {
  return /* glsl */ `
    precision highp float;

    uniform vec3 uLightDirection;
    uniform vec3 uBaseColorA;
    uniform vec3 uBaseColorB;
    uniform vec3 uCameraPosition;
    uniform float uTime;

    varying vec3 vNormal;
    varying vec3 vWorldPosition;

    float hash(vec3 p) {
      p = fract(p * 0.3183099 + 0.1);
      p *= 17.0;
      return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
    }

    float noise(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash(i + vec3(0, 0, 0)), hash(i + vec3(1, 0, 0)), f.x),
            mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x),
            mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
        f.z
      );
    }

    float fbm(vec3 p) {
      float value = 0.0;
      float amplitude = 0.55;
      for (int i = 0; i < ${octaves}; i++) {
        value += amplitude * noise(p);
        p *= 2.05;
        amplitude *= 0.5;
      }
      return value;
    }

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);

      float diffuse = max(dot(normal, normalize(uLightDirection)), 0.0);
      float terminator = smoothstep(0.0, 0.55, diffuse);

      float grain = fbm(vWorldPosition * 0.85 + vec3(0.0, uTime * 0.008, 0.0));
      vec3 surface = mix(uBaseColorA, uBaseColorB, grain);

      float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.5);

      vec3 lit = surface * (0.12 + terminator * 0.95);
      lit += fresnel * 0.22 * uBaseColorB;

      gl_FragColor = vec4(lit, 1.0);
    }
  `;
}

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

  constructor(isCompact: boolean, defs: DestinationDef[]) {
    this.group = new Group();

    const segments = isCompact ? 36 : 56;
    const octaves = isCompact ? 2 : 4;

    this.coreGeometry = new SphereGeometry(1, segments, segments);
    this.atmosphereGeometry = new SphereGeometry(1.07, segments, segments);
    this.beaconGeometry = new CircleGeometry(0.4, isCompact ? 24 : 32);

    const coreFragmentShader = createCoreFragmentShader(octaves);

    for (const def of defs) {
      const coreMaterial = new ShaderMaterial({
        uniforms: {
          uLightDirection: { value: new Vector3(4, 2.5, 5) },
          uBaseColorA: { value: def.colorA },
          uBaseColorB: { value: def.colorB },
          uCameraPosition: { value: new Vector3() },
          uTime: { value: 0 }
        },
        vertexShader: CORE_VERTEX_SHADER,
        fragmentShader: coreFragmentShader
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
      instance.coreMaterial.uniforms.uTime.value = elapsed;
      instance.coreMaterial.uniforms.uCameraPosition.value.copy(cameraPosition);
      instance.beaconMaterial.uniforms.uTime.value = elapsed;

      const arrivalTarget = instance.id === activeId ? arrivalProgress : 0;
      instance.arrival += (arrivalTarget - instance.arrival) * arrivalLerp;
      instance.beaconMaterial.uniforms.uArrival.value = instance.arrival;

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
