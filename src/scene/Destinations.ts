import {
  AdditiveBlending,
  BackSide,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  Object3D,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from "three";
import type { PlanetSurface } from "./PlanetSurface";
import { axialSpeed, displayRadius, ORBIT_DAYS_PER_SECOND, SOLAR_DATA, type SolarBody } from "./SolarData";

export interface DestinationDef {
  id: string;
  body: SolarBody;
  position: { x: number; y: number; z: number };
  radius: number;
  colorA: [number, number, number];
  colorB: [number, number, number];
  glow: [number, number, number];
  beacon: [number, number, number];
  ring?: boolean;
}

export const DESTINATION_DEFS: DestinationDef[] = [
  {
    id: "about",
    body: "mercury",
    position: { x: -9, y: -3.2, z: -21 },
    radius: displayRadius("mercury"),
    colorA: [0.09, 0.085, 0.08],
    colorB: [0.47, 0.44, 0.40],
    glow: [0.26, 0.25, 0.23],
    beacon: [0.65, 0.68, 0.72]
  },
  {
    id: "skills",
    body: "venus",
    position: { x: -9.5, y: 3.4, z: -25 },
    radius: displayRadius("venus"),
    colorA: [0.24, 0.20, 0.14],
    colorB: [0.77, 0.67, 0.52],
    glow: [0.48, 0.40, 0.29],
    beacon: [0.79, 0.73, 0.63]
  },
  {
    id: "projects",
    body: "mars",
    position: { x: 9, y: -3, z: -23 },
    radius: displayRadius("mars"),
    colorA: [0.15, 0.065, 0.04],
    colorB: [0.63, 0.31, 0.19],
    glow: [0.42, 0.21, 0.15],
    beacon: [0.80, 0.57, 0.46]
  },
  {
    id: "contact",
    body: "saturn",
    position: { x: 9.5, y: 3.2, z: -27 },
    radius: displayRadius("saturn"),
    colorA: [0.20, 0.18, 0.14],
    colorB: [0.70, 0.62, 0.48],
    glow: [0.40, 0.36, 0.28],
    beacon: [0.78, 0.74, 0.67],
    ring: true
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
    vNormal = normalize(mat3(modelMatrix) * normal);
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
    uniform float uBands;

    varying vec3 vNormal;
    varying vec3 vWorldPosition;
    varying vec3 vSurfacePosition;

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);

      float diffuse = max(dot(normal, normalize(uLightDirection)), 0.0);
      float terminator = smoothstep(0.0, 0.55, diffuse);

      float grain = texture(uSurface, vSurfacePosition * 0.45 + vec3(uSeed)).r;
      float bands = sin(vSurfacePosition.y * 20.0 + grain * 3.0);
      grain = mix(grain, 0.5 + bands * 0.24, uBands);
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
  anchor: Vector3;
  body: SolarBody;
  orbitPhase: number;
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
  private readonly ringGeometry: RingGeometry;
  private readonly ringMaterial: ShaderMaterial;

  constructor(isCompact: boolean, defs: DestinationDef[], surface: PlanetSurface) {
    this.group = new Group();

    const segments = isCompact ? 24 : 40;

    this.coreGeometry = new SphereGeometry(1, segments, segments);
    this.atmosphereGeometry = new SphereGeometry(1.07, segments, segments);
    this.beaconGeometry = new CircleGeometry(0.4, isCompact ? 24 : 32);
    this.ringGeometry = new RingGeometry(1.25, 2.25, isCompact ? 40 : 64);
    this.ringMaterial = new ShaderMaterial({
      uniforms: { uColor: { value: [0.58, 0.52, 0.42] } },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = vec2(length(position.xy) - 1.25, 0.0);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision mediump float;
        uniform vec3 uColor;
        varying vec2 vUv;
        void main() {
          float band = 0.5 + 0.25 * sin(vUv.x * 46.0);
          float gap = 1.0 - 0.75 * smoothstep(0.47, 0.49, vUv.x) * (1.0 - smoothstep(0.54, 0.56, vUv.x));
          float edge = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.85, 1.0, vUv.x));
          gl_FragColor = vec4(uColor, band * gap * edge);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: DoubleSide
    });

    for (const def of defs) {
      const coreMaterial = new ShaderMaterial({
        uniforms: {
          uLightDirection: { value: new Vector3(4, 2.5, 5) },
          uBaseColorA: { value: def.colorA },
          uBaseColorB: { value: def.colorB },
          uCameraPosition: { value: new Vector3() },
          uSurface: { value: surface.texture },
          uSeed: { value: Math.random() },
          uBands: { value: def.body === "saturn" ? 1 : def.body === "venus" ? 0.25 : 0 }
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
      atmosphere.visible = def.body !== "mercury";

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
      if (def.ring) {
        // Stage the viewing angle so the equatorial ring is visible from the
        // page camera; the axial tilt is retained relative to that stage.
        instanceGroup.rotation.x = 0.8;
        instanceGroup.rotation.z = SOLAR_DATA[def.body].tiltDegrees * Math.PI / 180;
      } else {
        core.rotation.z = SOLAR_DATA[def.body].tiltDegrees * Math.PI / 180;
      }
      if (def.ring) {
        const ring = new Mesh(this.ringGeometry, this.ringMaterial);
        ring.rotation.x = Math.PI / 2;
        instanceGroup.add(ring);
      }
      instanceGroup.position.set(def.position.x, def.position.y, def.position.z);

      this.group.add(instanceGroup);

      const shipOffset = getShipOffset(def.radius);

      this.instances.push({
        id: def.id,
        body: def.body,
        group: instanceGroup,
        coreMesh: core,
        coreMaterial,
        atmosphereMaterial,
        beaconMaterial,
        beaconMesh: beacon,
        position: new Vector3(def.position.x, def.position.y, def.position.z),
        anchor: new Vector3(def.position.x, def.position.y, def.position.z),
        orbitPhase: [0.6, 2.1, 3.8, 5.2][this.instances.length],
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
      instance.coreMesh.rotation.y += axialSpeed(instance.body) * delta * motionScale;
      // A small elliptical path around each editorial anchor expresses the
      // relative orbital period and eccentricity. These are not heliocentric
      // positions: the Sun and distances are intentionally not to scale.
      instance.orbitPhase = (instance.orbitPhase + 2 * Math.PI * ORBIT_DAYS_PER_SECOND * delta * motionScale /
        SOLAR_DATA[instance.body].yearDays) % (2 * Math.PI);
      const eccentricity = SOLAR_DATA[instance.body].eccentricity;
      // Solve M = E - e sin(E) using a fixed number of Newton steps. The
      // eccentricity is measured; the small path around the anchor is not.
      let anomaly = instance.orbitPhase;
      for (let i = 0; i < 4; i++) {
        anomaly -= (anomaly - eccentricity * Math.sin(anomaly) - instance.orbitPhase) /
          (1 - eccentricity * Math.cos(anomaly));
      }
      instance.position.set(
        instance.anchor.x + 0.55 * (Math.cos(anomaly) - eccentricity),
        instance.anchor.y + 0.28 * Math.sin(anomaly) * Math.sqrt(1 - eccentricity * eccentricity),
        instance.anchor.z
      );
      instance.group.position.copy(instance.position);
      instance.shipTarget.set(instance.position.x,
        instance.position.y + instance.radius * (1 + SHIP_CLEARANCE_BASELINE / RADIUS_BASELINE),
        instance.position.z + instance.radius * SHIP_FORWARD_BASELINE / RADIUS_BASELINE);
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
    this.ringGeometry.dispose();
    this.ringMaterial.dispose();
  }
}
