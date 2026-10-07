import {
  AdditiveBlending,
  AmbientLight,
  BufferGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from "three";

const CORONA_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const CORONA_FRAGMENT_SHADER = /* glsl */ `
  precision mediump float;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 centered = vUv - 0.5;
    float dist = length(centered) * 2.0;
    float alpha = smoothstep(1.0, 0.0, dist);
    gl_FragColor = vec4(uColor, alpha * 0.55);
  }
`;

export class Lighting {
  readonly group: Group;

  private readonly key: DirectionalLight;
  private readonly rim: PointLight;
  private readonly ambient: AmbientLight;
  private readonly corona: Mesh;
  private readonly geometries: BufferGeometry[] = [];
  private readonly materials: Material[] = [];

  constructor() {
    this.group = new Group();

    const lightDirection = new Vector3(4, 2.5, 5).normalize();

    this.key = new DirectionalLight(0xdfe6ff, 2.4);
    this.key.position.copy(lightDirection).multiplyScalar(60);

    this.rim = new PointLight(0x798899, 1.2, 40, 2);
    this.rim.position.set(-6, -1.5, -3);

    this.ambient = new AmbientLight(0x10131f, 0.6);

    const sunPosition = lightDirection.clone().multiplyScalar(85);

    const sunGeometry = new SphereGeometry(2.4, 16, 16);
    const sunMaterial = new MeshBasicMaterial({ color: 0xfff3d8, fog: false });
    const sun = new Mesh(sunGeometry, sunMaterial);
    sun.position.copy(sunPosition);

    const coronaGeometry = new PlaneGeometry(16, 16);
    const coronaMaterial = new ShaderMaterial({
      uniforms: { uColor: { value: [1.0, 0.92, 0.72] } },
      vertexShader: CORONA_VERTEX_SHADER,
      fragmentShader: CORONA_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending
    });
    this.corona = new Mesh(coronaGeometry, coronaMaterial);
    this.corona.position.copy(sunPosition);

    this.geometries.push(sunGeometry, coronaGeometry);
    this.materials.push(sunMaterial, coronaMaterial);

    this.group.add(this.key, this.rim, this.ambient, sun, this.corona);
  }

  update(cameraPosition: Vector3): void {
    this.corona.lookAt(cameraPosition);
  }

  dispose(): void {
    this.key.dispose();
    this.rim.dispose();
    this.ambient.dispose();
    for (const geometry of this.geometries) {
      geometry.dispose();
    }
    for (const material of this.materials) {
      material.dispose();
    }
  }
}
