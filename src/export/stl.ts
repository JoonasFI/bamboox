// Binary STL export. Units are mm, Z up; positions are written exactly as generated.

import type { MeshData } from '../geometry/mesh';

export const STL_HEADER_BYTES = 80;
export const STL_TRIANGLE_BYTES = 50;

export function stlByteLength(triangleCount: number): number {
  return STL_HEADER_BYTES + 4 + triangleCount * STL_TRIANGLE_BYTES;
}

export function encodeBinaryStl(mesh: MeshData, header = 'Bamboox binary STL (mm, Z up)'): ArrayBuffer {
  const { positions: p, indices } = mesh;
  const triangleCount = indices.length / 3;
  const buffer = new ArrayBuffer(stlByteLength(triangleCount));
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // The header must not start with "solid", or some readers treat the file as ASCII.
  for (let i = 0; i < Math.min(header.length, STL_HEADER_BYTES); i++) {
    bytes[i] = header.charCodeAt(i) & 0x7f;
  }
  view.setUint32(STL_HEADER_BYTES, triangleCount, true);

  let o = STL_HEADER_BYTES + 4;
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const vz = p[c + 2] - p[a + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      nx /= len;
      ny /= len;
      nz /= len;
    }
    view.setFloat32(o, nx, true);
    view.setFloat32(o + 4, ny, true);
    view.setFloat32(o + 8, nz, true);
    o += 12;
    for (const v of [a, b, c]) {
      view.setFloat32(o, p[v], true);
      view.setFloat32(o + 4, p[v + 1], true);
      view.setFloat32(o + 8, p[v + 2], true);
      o += 12;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return buffer;
}
