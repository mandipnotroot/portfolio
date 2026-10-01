import {
  AdditiveBlending,
  CircleGeometry,
  DoubleSide,
  Group,
  Mesh,
  ShaderMaterial
} from "three";

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

function createFragmentShader(octaves: number): string {
  return /* glsl */ `
    precision mediump float;

    uniform vec3 uColorCore;
    uniform vec3 uColorArm;
    uniform float uTime;
    varying vec2 vUv;

    float hash21(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise2(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
        f.y
      );
    }

    float fbm2(vec2 p) {
      float value = 0.0;
      float amplitude = 0.6;
      for (int i = 0; i < ${octaves}; i++) {
        value += amplitude * noise2(p);
        p *= 2.1;
        amplitude *= 0.5;
      }
      return value;
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float radius = length(centered) * 2.0;
      float angle = atan(centered.y, centered.x);

      float spiral = sin(angle * 2.0 + radius * 6.0 - uTime * 0.015);
      float arms = smoothstep(0.1, 0.95, spiral);

      float grain = fbm2(centered * 5.0);

      float core = smoothstep(0.55, 0.0, radius);
      float disc = smoothstep(1.0, 0.15, radius);

      vec3 color = mix(uColorArm, uColorCore, core);
      float density = disc * (0.22 + 0.55 * arms) * (0.55 + 0.45 * grain);

      gl_FragColor = vec4(color, density);
    }
  `;
}

export class Galaxy {
  readonly group: Group;

  private readonly mesh: Mesh;
  private readonly material: ShaderMaterial;
  private readonly geometry: CircleGeometry;

  constructor(isCompact: boolean) {
    this.group = new Group();

    const segments = isCompact ? 40 : 64;
    const octaves = isCompact ? 1 : 2;

    this.geometry = new CircleGeometry(48, segments);
    this.material = new ShaderMaterial({
      uniforms: {
        uColorCore: { value: [0.78, 0.8, 0.96] },
        uColorArm: { value: [0.14, 0.13, 0.28] },
        uTime: { value: 0 }
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: createFragmentShader(octaves),
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending
    });

    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.position.set(-6, 2, -62);
    this.mesh.rotation.set(-1.15, 0.3, 0.4);

    this.group.add(this.mesh);
  }

  update(elapsed: number, delta: number, motionScale: number): void {
    this.material.uniforms.uTime.value = elapsed;
    this.mesh.rotation.z += delta * 0.006 * motionScale;
  }

  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
