import { Data3DTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, RepeatWrapping } from "three";

/** One tileable volume shared by every planet, instead of per-fragment noise loops. */
export class PlanetSurface {
  readonly texture: Data3DTexture;

  constructor(isCompact: boolean) {
    const size = isCompact ? 32 : 64;
    const values = new Float32Array(size ** 3);
    const octaves = isCompact ? 3 : 4;
    let amplitude = 0.55;

    for (let octave = 0; octave < octaves; octave++) {
      const cells = 2 ** (octave + 1);
      const lattice = new Float32Array(cells ** 3);
      for (let i = 0; i < lattice.length; i++) lattice[i] = Math.random();
      const sample = (x: number, y: number, z: number): number =>
        lattice[(x % cells) + cells * ((y % cells) + cells * (z % cells))];

      for (let z = 0; z < size; z++) {
        const pz = (z + 0.5) * cells / size;
        const iz = Math.floor(pz);
        const fz = pz - iz;
        const tz = fz * fz * (3 - 2 * fz);
        for (let y = 0; y < size; y++) {
          const py = (y + 0.5) * cells / size;
          const iy = Math.floor(py);
          const fy = py - iy;
          const ty = fy * fy * (3 - 2 * fy);
          for (let x = 0; x < size; x++) {
            const px = (x + 0.5) * cells / size;
            const ix = Math.floor(px);
            const fx = px - ix;
            const tx = fx * fx * (3 - 2 * fx);
            const a = sample(ix, iy, iz) * (1 - tx) + sample(ix + 1, iy, iz) * tx;
            const b = sample(ix, iy + 1, iz) * (1 - tx) + sample(ix + 1, iy + 1, iz) * tx;
            const c = sample(ix, iy, iz + 1) * (1 - tx) + sample(ix + 1, iy, iz + 1) * tx;
            const d = sample(ix, iy + 1, iz + 1) * (1 - tx) + sample(ix + 1, iy + 1, iz + 1) * tx;
            values[x + size * (y + size * z)] += amplitude *
              ((a * (1 - ty) + b * ty) * (1 - tz) + (c * (1 - ty) + d * ty) * tz);
          }
        }
      }
      amplitude *= 0.5;
    }

    const data = new Uint8Array(values.length);
    for (let i = 0; i < data.length; i++) data[i] = Math.min(255, Math.round(values[i] * 255));
    this.texture = new Data3DTexture(data, size, size, size);
    this.texture.format = RedFormat;
    this.texture.wrapS = this.texture.wrapT = this.texture.wrapR = RepeatWrapping;
    this.texture.magFilter = LinearFilter;
    this.texture.minFilter = LinearMipmapLinearFilter;
    this.texture.generateMipmaps = true;
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
