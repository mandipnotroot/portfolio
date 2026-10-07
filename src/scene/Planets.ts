import {
  AdditiveBlending,
  BackSide,
  Group,
  Mesh,
  Object3D,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from "three";
import type { PlanetSurface } from "./PlanetSurface";
import { axialSpeed, SOLAR_DATA } from "./SolarData";

interface Palette {
  colorA: [number, number, number];
  colorB: [number, number, number];
  glow: [number, number, number];
}

// Earth as seen from space: dark ocean, muted land and a thin blue atmosphere.
const FOCAL_PALETTE: Palette = {
  colorA: [0.018, 0.055, 0.115],
  colorB: [0.27, 0.35, 0.30],
  glow: [0.30, 0.46, 0.70]
};
const FOCAL_POSITION = { x: 7, y: -2.65, z: -6 };
const FOCAL_RADIUS_WIDE = 1.5;
const FOCAL_RADIUS_NARROW = 0.7;
// Horizontal placement per unit of aspect ratio. At the focal depth this keeps
// the planet at a fixed fraction of the screen width, so it stays beside the
// short second line of the name instead of covering it.
const FOCAL_X_PER_ASPECT_WIDE = 4.4;
const FOCAL_X_PER_ASPECT_NARROW = 3.15;
const FOCAL_Y_NARROW = -2.85;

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
    uniform float uSeed;
    uniform highp sampler3D uSurface;
    uniform float uHighlight;

    varying vec3 vNormal;
    varying vec3 vWorldPosition;
    varying vec3 vSurfacePosition;

    void main() {
      vec3 normal = normalize(vNormal);
      vec3 viewDirection = normalize(uCameraPosition - vWorldPosition);

      float diffuse = max(dot(normal, normalize(uLightDirection)), 0.0);
      float terminator = smoothstep(0.0, 0.55, diffuse);

      float grain = texture(uSurface, vSurfacePosition * 0.8 + vec3(uSeed)).r;
      vec3 surface = mix(uBaseColorA, uBaseColorB, grain);

      float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.5);

      vec3 lit = surface * (0.12 + terminator * 0.95);
      lit += fresnel * 0.25 * uBaseColorB;
      lit += uHighlight * 0.18 * uBaseColorB;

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
  uniform float uHighlight;
  varying vec3 vNormal;

  void main() {
    float intensity = pow(0.68 - max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0), 3.0);
    float alpha = clamp(intensity, 0.0, 1.0) * (0.9 + uHighlight * 0.6);
    gl_FragColor = vec4(uGlowColor, alpha);
  }
`;

interface PlanetHandle {
  group: Group;
  coreMesh: Mesh;
  coreMaterial: ShaderMaterial;
  atmosphereMaterial: ShaderMaterial;
  radius: number;
  offsetX: number;
  offsetY: number;
  baseZ: number;
  hoverTarget: number;
  hoverCurrent: number;
  pulse: number;
}

export class Planets {
  readonly group: Group;

  private readonly planets: PlanetHandle[] = [];
  private readonly coreGeometry: SphereGeometry;
  private readonly atmosphereGeometry: SphereGeometry;
  private readonly focal: PlanetHandle;

  constructor(isCompact: boolean, private readonly surface: PlanetSurface) {
    this.group = new Group();

    const segments = isCompact ? 24 : 40;

    this.coreGeometry = new SphereGeometry(1, segments, segments);
    this.atmosphereGeometry = new SphereGeometry(1.08, segments, segments);
    this.focal = this.createPlanet(FOCAL_PALETTE, FOCAL_RADIUS_WIDE);
    this.focal.offsetX = FOCAL_POSITION.x;
    this.focal.offsetY = FOCAL_POSITION.y;
    this.focal.baseZ = FOCAL_POSITION.z;
    this.focal.group.rotation.z = SOLAR_DATA.earth.tiltDegrees * Math.PI / 180;
  }

  private createPlanet(
    palette: Palette,
    radius: number
  ): PlanetHandle {
    const coreMaterial = new ShaderMaterial({
      uniforms: {
        uLightDirection: { value: new Vector3(4, 2.5, 5) },
        uBaseColorA: { value: palette.colorA },
        uBaseColorB: { value: palette.colorB },
        uCameraPosition: { value: new Vector3() },
        uSeed: { value: Math.random() * 100 },
        uSurface: { value: this.surface.texture },
        uHighlight: { value: 0 }
      },
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: CORE_FRAGMENT_SHADER
    });
    const core = new Mesh(this.coreGeometry, coreMaterial);

    const atmosphereMaterial = new ShaderMaterial({
      uniforms: { uGlowColor: { value: palette.glow }, uHighlight: { value: 0 } },
      vertexShader: ATMOSPHERE_VERTEX_SHADER,
      fragmentShader: ATMOSPHERE_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: BackSide,
      blending: AdditiveBlending
    });
    const atmosphere = new Mesh(this.atmosphereGeometry, atmosphereMaterial);

    const planetGroup = new Group();
    planetGroup.scale.setScalar(radius);
    planetGroup.add(core, atmosphere);

    planetGroup.position.set(FOCAL_POSITION.x, FOCAL_POSITION.y, FOCAL_POSITION.z);

    this.group.add(planetGroup);

    const handle: PlanetHandle = {
      group: planetGroup,
      coreMesh: core,
      coreMaterial,
      atmosphereMaterial,
      radius,
      offsetX: FOCAL_POSITION.x,
      offsetY: FOCAL_POSITION.y,
      baseZ: FOCAL_POSITION.z,
      hoverTarget: 0,
      hoverCurrent: 0,
      pulse: 0
    };
    this.planets.push(handle);
    return handle;
  }

  /** Keeps the focal planet framed beside the hero name on portrait and landscape screens. */
  setViewportAspect(aspect: number): void {
    const narrow = aspect < 1;
    this.focal.offsetX = aspect * (narrow ? FOCAL_X_PER_ASPECT_NARROW : FOCAL_X_PER_ASPECT_WIDE);
    this.focal.offsetY = narrow ? FOCAL_Y_NARROW : FOCAL_POSITION.y;
    this.focal.radius = narrow ? FOCAL_RADIUS_NARROW : FOCAL_RADIUS_WIDE;
  }

  update(delta: number, motionScale: number, cameraPosition: Vector3): void {
    const hoverLerp = 1 - Math.exp(-6 * delta);

    for (const planet of this.planets) {
      planet.coreMaterial.uniforms.uCameraPosition.value.copy(cameraPosition);

      planet.group.position.set(planet.offsetX, planet.offsetY, planet.baseZ);
      planet.coreMesh.rotation.y += axialSpeed("earth") * delta * motionScale;

      planet.hoverCurrent += (planet.hoverTarget - planet.hoverCurrent) * hoverLerp;
      planet.pulse *= Math.exp(-3.2 * delta);

      const highlight = Math.min(planet.hoverCurrent * 0.8 + planet.pulse, 1.4);
      planet.coreMaterial.uniforms.uHighlight.value = highlight;
      planet.atmosphereMaterial.uniforms.uHighlight.value = highlight;
      planet.group.scale.setScalar(planet.radius * (1 + highlight * 0.05));
    }
  }

  getInteractiveMeshes(): Mesh[] {
    return this.planets.map((planet) => planet.coreMesh);
  }

  setHoverMesh(mesh: Object3D | null): void {
    for (const planet of this.planets) {
      planet.hoverTarget = planet.coreMesh === mesh ? 1 : 0;
    }
  }

  pulseMesh(mesh: Object3D): void {
    const planet = this.planets.find((candidate) => candidate.coreMesh === mesh);
    if (planet) {
      planet.pulse = 1.2;
    }
  }

  dispose(): void {
    for (const planet of this.planets) {
      planet.coreMaterial.dispose();
      planet.atmosphereMaterial.dispose();
    }
    this.coreGeometry.dispose();
    this.atmosphereGeometry.dispose();
  }
}
