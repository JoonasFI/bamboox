// Measurements of a mesh: volume, bounding boxes and the build volume check.

import type { MeshData } from './mesh';

/** Signed volume (mm³) by the divergence theorem; positive for outward-facing triangles. */
export function meshVolume(mesh: MeshData): number {
  const { positions: p, indices } = mesh;
  let sum = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    sum +=
      p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) +
      p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2]) +
      p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return sum / 6;
}

/** Axis-aligned bounding box in model space. */
export interface Aabb {
  min: [number, number, number];
  max: [number, number, number];
}

/** Bounding box of a run of xyz positions. */
export function aabbOf(positions: Float32Array): Aabb {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < positions.length; k += 3) {
    for (let a = 0; a < 3; a++) {
      const v = positions[k + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { min, max };
}

export interface BoundingBox {
  sizeX: number;
  sizeY: number;
  sizeZ: number;
}

export function boundingBox(mesh: MeshData): BoundingBox {
  const p = mesh.positions;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let k = 0; k < p.length; k += 3) {
    for (let a = 0; a < 3; a++) {
      const v = p[k + a];
      if (v < min[a]) min[a] = v;
      if (v > max[a]) max[a] = v;
    }
  }
  return { sizeX: max[0] - min[0], sizeY: max[1] - min[1], sizeZ: max[2] - min[2] };
}

export interface BuildVolume {
  width: number;
  depth: number;
  height: number;
}

/** True when the model's bounding box fits inside the printer's build volume. */
export function fitsBuildVolume(bounds: BoundingBox, volume: BuildVolume): boolean {
  // Float32 vertex positions can exceed the nominal size by a rounding error.
  const eps = 1e-3;
  return (
    bounds.sizeX <= volume.width + eps &&
    bounds.sizeY <= volume.depth + eps &&
    bounds.sizeZ <= volume.height + eps
  );
}
