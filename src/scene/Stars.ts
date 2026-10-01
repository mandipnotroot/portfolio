import {
  AdditiveBlending,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  Points,
  ShaderMaterial
} from "three";

interface StarLayerConfig {
  count: number;
  radius: number;
  size: number;
  rotationSpeed: number;
  driftSpeed: number;
  travelSpeed: number;
  opacity: number;
}

const VERTEX_SHADER = /* glsl */ `
  attribute float size;
  attribute float phase;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uTravel;
  uniform float uWrapRange;
  varying float vTwinkle;

  void main() {
    float z = mod(position.z - uTravel + uWrapRange * 0.5, uWrapRange) - uWrapRange * 0.5;
    vec4 mvPosition = modelViewMatrix * vec4(position.x, position.y, z, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.6 + 0.4 * sin(uTime * 0.6 + phase);
    vTwinkle = twinkle;

    gl_PointSize = size * uPixelRatio * (280.0 / -mvPosition.z) * twinkle;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord.xy - vec2(0.5);
    float dist = length(uv);
    float alpha = smoothstep(0.5, 0.0, dist);
    alpha *= uOpacity * vTwinkle;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

class StarLayer {
  readonly points: Points;
  private readonly material: ShaderMaterial;
  private readonly geometry: BufferGeometry;
  private readonly rotationSpeed: number;
  private readonly driftSpeed: number;
  private readonly travelSpeed: number;
  private travel = 0;

  constructor(config: StarLayerConfig, color: Color) {
    this.rotationSpeed = config.rotationSpeed;
    this.driftSpeed = config.driftSpeed;
    this.travelSpeed = config.travelSpeed;

    const wrapRange = config.radius * 2.2;

    const positions = new Float32Array(config.count * 3);
    const sizes = new Float32Array(config.count);
    const phases = new Float32Array(config.count);

    for (let i = 0; i < config.count; i++) {
      const radius = config.radius * (0.55 + Math.random() * 0.45);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);

      const x = radius * Math.sin(phi) * Math.cos(theta);
      const y = radius * Math.sin(phi) * Math.sin(theta) * 0.6;
      const z = radius * Math.cos(phi);

      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;

      sizes[i] = config.size * (0.4 + Math.random() * 1.2);
      phases[i] = Math.random() * Math.PI * 2;
    }

    this.geometry = new BufferGeometry();
    this.geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
    this.geometry.setAttribute("size", new Float32BufferAttribute(sizes, 1));
    this.geometry.setAttribute("phase", new Float32BufferAttribute(phases, 1));

    this.material = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: 1 },
        uColor: { value: color },
        uOpacity: { value: config.opacity },
        uTravel: { value: 0 },
        uWrapRange: { value: wrapRange }
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending
    });

    this.points = new Points(this.geometry, this.material);
  }

  setPixelRatio(ratio: number): void {
    this.material.uniforms.uPixelRatio.value = ratio;
  }

  update(elapsed: number, delta: number, motionScale: number): void {
    this.material.uniforms.uTime.value = elapsed;

    this.travel += delta * this.travelSpeed * motionScale;
    this.material.uniforms.uTravel.value = this.travel;

    this.points.rotation.y += this.rotationSpeed * delta * motionScale;
    this.points.rotation.x = Math.sin(elapsed * this.driftSpeed) * 0.02 * motionScale;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

export class Stars {
  readonly group: Group;
  private readonly layers: StarLayer[];

  constructor(isCompact: boolean) {
    this.group = new Group();

    const scale = isCompact ? 0.4 : 1;

    const configs: Array<{ config: StarLayerConfig; color: Color }> = [
      {
        config: {
          count: Math.floor(3600 * scale),
          radius: 90,
          size: 1.1,
          rotationSpeed: 0.004,
          driftSpeed: 0.02,
          travelSpeed: 1.1,
          opacity: 0.55
        },
        color: new Color(0.6, 0.66, 0.85)
      },
      {
        config: {
          count: Math.floor(1800 * scale),
          radius: 55,
          size: 1.6,
          rotationSpeed: 0.008,
          driftSpeed: 0.035,
          travelSpeed: 2.0,
          opacity: 0.75
        },
        color: new Color(0.75, 0.8, 0.95)
      },
      {
        config: {
          count: Math.floor(700 * scale),
          radius: 30,
          size: 2.4,
          rotationSpeed: 0.014,
          driftSpeed: 0.05,
          travelSpeed: 3.2,
          opacity: 0.95
        },
        color: new Color(0.9, 0.93, 1.0)
      }
    ];

    this.layers = configs.map(({ config, color }) => new StarLayer(config, color));
    for (const layer of this.layers) {
      this.group.add(layer.points);
    }
  }

  setPixelRatio(ratio: number): void {
    for (const layer of this.layers) {
      layer.setPixelRatio(ratio);
    }
  }

  update(elapsed: number, delta: number, motionScale: number): void {
    for (const layer of this.layers) {
      layer.update(elapsed, delta, motionScale);
    }
  }

  dispose(): void {
    for (const layer of this.layers) {
      layer.dispose();
    }
  }
}
