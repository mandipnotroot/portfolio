import {
  AdditiveBlending,
  BackSide,
  DoubleSide,
  Group,
  Mesh,
  Object3D,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from "three";

interface Palette {
  colorA: [number, number, number];
  colorB: [number, number, number];
  glow: [number, number, number];
}

const PALETTES: Palette[] = [
  { colorA: [0.04, 0.07, 0.12], colorB: [0.5, 0.72, 0.95], glow: [0.5, 0.75, 1.0] },
  { colorA: [0.08, 0.03, 0.02], colorB: [0.72, 0.4, 0.26], glow: [0.9, 0.48, 0.32] },
  { colorA: [0.03, 0.06, 0.04], colorB: [0.42, 0.62, 0.4], glow: [0.55, 0.85, 0.55] },
  { colorA: [0.08, 0.06, 0.02], colorB: [0.82, 0.68, 0.4], glow: [0.95, 0.8, 0.5] },
  { colorA: [0.05, 0.02, 0.09], colorB: [0.52, 0.34, 0.74], glow: [0.65, 0.45, 0.95] },
  { colorA: [0.04, 0.04, 0.05], colorB: [0.52, 0.56, 0.6], glow: [0.6, 0.65, 0.75] }
];

// The hero's focal planet: a cold, desaturated body that holds still in the
// open space to the lower right of the hero name, clear of the lettering.
const FOCAL_PALETTE: Palette = {
  colorA: [0.025, 0.035, 0.055],
  colorB: [0.44, 0.52, 0.62],
  glow: [0.46, 0.56, 0.72]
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
    uniform float uSeed;
    uniform float uTime;
    uniform float uHighlight;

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

      float grain = fbm(vWorldPosition * 1.6 + vec3(uSeed, uTime * 0.01, uSeed * 0.5));
      vec3 surface = mix(uBaseColorA, uBaseColorB, grain);

      float fresnel = pow(1.0 - max(dot(normal, viewDirection), 0.0), 2.5);

      vec3 lit = surface * (0.12 + terminator * 0.95);
      lit += fresnel * 0.25 * uBaseColorB;
      lit += uHighlight * 0.18 * uBaseColorB;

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
  uniform float uHighlight;
  varying vec3 vNormal;

  void main() {
    float intensity = pow(0.68 - max(dot(vNormal, vec3(0.0, 0.0, 1.0)), 0.0), 3.0);
    float alpha = clamp(intensity, 0.0, 1.0) * (0.9 + uHighlight * 0.6);
    gl_FragColor = vec4(uGlowColor, alpha);
  }
`;

const RING_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const RING_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;

  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    float radial = vUv.y;
    float bands = 0.6 + 0.4 * sin(radial * 42.0);
    float edgeFade = smoothstep(0.0, 0.12, radial) * smoothstep(1.0, 0.82, radial);
    gl_FragColor = vec4(uColor, bands * edgeFade * 0.55);
  }
`;

function randomRange(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

interface PlanetHandle {
  group: Group;
  coreMesh: Mesh;
  coreMaterial: ShaderMaterial;
  atmosphereMaterial: ShaderMaterial;
  ringMaterial: ShaderMaterial | null;
  radius: number;
  offsetX: number;
  offsetY: number;
  baseZ: number;
  wrapRange: number;
  travelSpeed: number;
  rotationSpeed: number;
  ringTilt: number;
  travel: number;
  hoverTarget: number;
  hoverCurrent: number;
  pulse: number;
  fixed: boolean;
}

export class Planets {
  readonly group: Group;

  private readonly planets: PlanetHandle[] = [];
  private readonly coreGeometry: SphereGeometry;
  private readonly atmosphereGeometry: SphereGeometry;
  private readonly ringGeometry: RingGeometry;
  private readonly focal: PlanetHandle;

  constructor(isCompact: boolean) {
    this.group = new Group();

    const segments = isCompact ? 32 : 48;
    const octaves = isCompact ? 2 : 4;
    const count = isCompact ? 4 : 7;
    const wrapRange = 130;

    this.coreGeometry = new SphereGeometry(1, segments, segments);
    this.atmosphereGeometry = new SphereGeometry(1.08, segments, segments);
    this.ringGeometry = new RingGeometry(1.35, 2.15, isCompact ? 32 : 56);

    for (let i = 0; i < count; i++) {
      const palette = PALETTES[Math.floor(Math.random() * PALETTES.length)];
      this.createPlanet(palette, randomRange(0.9, 2.5), Math.random() < 0.35, octaves, wrapRange, false);
    }

    this.focal = this.createPlanet(FOCAL_PALETTE, FOCAL_RADIUS_WIDE, false, octaves, wrapRange, true);
    this.focal.offsetX = FOCAL_POSITION.x;
    this.focal.offsetY = FOCAL_POSITION.y;
    this.focal.baseZ = FOCAL_POSITION.z;
    this.focal.rotationSpeed = 0.02;
  }

  private createPlanet(
    palette: Palette,
    radius: number,
    hasRing: boolean,
    octaves: number,
    wrapRange: number,
    fixed: boolean
  ): PlanetHandle {
    const coreMaterial = new ShaderMaterial({
      uniforms: {
        uLightDirection: { value: new Vector3(4, 2.5, 5) },
        uBaseColorA: { value: palette.colorA },
        uBaseColorB: { value: palette.colorB },
        uCameraPosition: { value: new Vector3() },
        uSeed: { value: randomRange(0, 100) },
        uTime: { value: 0 },
        uHighlight: { value: 0 }
      },
      vertexShader: CORE_VERTEX_SHADER,
      fragmentShader: createCoreFragmentShader(octaves)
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

    let ringMaterial: ShaderMaterial | null = null;
    const ringTilt = randomRange(-0.5, 0.5);

    if (hasRing) {
      ringMaterial = new ShaderMaterial({
        uniforms: { uColor: { value: palette.colorB } },
        vertexShader: RING_VERTEX_SHADER,
        fragmentShader: RING_FRAGMENT_SHADER,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending
      });
      const ring = new Mesh(this.ringGeometry, ringMaterial);
      ring.rotation.x = Math.PI / 2 + ringTilt;
      planetGroup.add(ring);
    }

    const offsetX = randomRange(-16, 16);
    const offsetY = randomRange(-9, 9);
    const baseZ = randomRange(-wrapRange / 2, wrapRange / 2);

    planetGroup.rotation.z = randomRange(0, Math.PI * 2);
    planetGroup.position.set(offsetX, offsetY, baseZ);

    this.group.add(planetGroup);

    const handle: PlanetHandle = {
      group: planetGroup,
      coreMesh: core,
      coreMaterial,
      atmosphereMaterial,
      ringMaterial,
      radius,
      offsetX,
      offsetY,
      baseZ,
      wrapRange,
      travelSpeed: randomRange(1.4, 4.2),
      rotationSpeed: randomRange(0.03, 0.12),
      ringTilt,
      travel: 0,
      hoverTarget: 0,
      hoverCurrent: 0,
      pulse: 0,
      fixed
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

  /** World position and current scaled radius of the focal planet. The vector is live; do not mutate it. */
  getFocalPosition(): Vector3 {
    return this.focal.group.position;
  }

  getFocalRadius(): number {
    return this.focal.group.scale.x;
  }

  update(elapsed: number, delta: number, motionScale: number, cameraPosition: Vector3): void {
    const hoverLerp = 1 - Math.exp(-6 * delta);

    for (const planet of this.planets) {
      planet.coreMaterial.uniforms.uTime.value = elapsed;
      planet.coreMaterial.uniforms.uCameraPosition.value.copy(cameraPosition);

      if (planet.fixed) {
        planet.group.position.set(planet.offsetX, planet.offsetY, planet.baseZ);
      } else {
        planet.travel += delta * planet.travelSpeed * motionScale;
        const z = ((((planet.baseZ - planet.travel) + planet.wrapRange / 2) % planet.wrapRange) + planet.wrapRange) % planet.wrapRange - planet.wrapRange / 2;
        planet.group.position.set(planet.offsetX, planet.offsetY, z);
      }

      planet.group.rotation.y += planet.rotationSpeed * delta * motionScale;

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
      planet.ringMaterial?.dispose();
    }
    this.coreGeometry.dispose();
    this.atmosphereGeometry.dispose();
    this.ringGeometry.dispose();
  }
}
