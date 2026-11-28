import { describe, expect, it } from 'vitest';
import { generateBox } from '../src/box/geometry';
import { DEFAULT_BOX_PARAMS } from '../src/box/params';
import { STL_HEADER_BYTES, STL_TRIANGLE_BYTES, encodeBinaryStl, stlByteLength } from '../src/export/stl';

describe('binary STL', () => {
  const { mesh } = generateBox({ ...DEFAULT_BOX_PARAMS });
  const buffer = encodeBinaryStl(mesh);
  const view = new DataView(buffer);
  const triangleCount = mesh.indices.length / 3;

  it('has an 80-byte header that does not start with "solid"', () => {
    const header = new TextDecoder().decode(new Uint8Array(buffer, 0, STL_HEADER_BYTES));
    expect(header.startsWith('solid')).toBe(false);
    expect(header.startsWith('Bamboox')).toBe(true);
  });

  it('stores the triangle count and has the matching byte length', () => {
    expect(triangleCount).toBeGreaterThan(100);
    expect(view.getUint32(STL_HEADER_BYTES, true)).toBe(triangleCount);
    expect(buffer.byteLength).toBe(STL_HEADER_BYTES + 4 + triangleCount * STL_TRIANGLE_BYTES);
    expect(buffer.byteLength).toBe(stlByteLength(triangleCount));
  });

  it('writes unit normals that agree with the triangle winding, and exact vertices', () => {
    const p = mesh.positions;
    for (let t = 0; t < triangleCount; t += 17) {
      const o = STL_HEADER_BYTES + 4 + t * STL_TRIANGLE_BYTES;
      const n = [view.getFloat32(o, true), view.getFloat32(o + 4, true), view.getFloat32(o + 8, true)];
      expect(Math.hypot(n[0], n[1], n[2])).toBeCloseTo(1, 5);

      const verts: number[][] = [];
      for (let v = 0; v < 3; v++) {
        const vo = o + 12 + v * 12;
        const xyz = [view.getFloat32(vo, true), view.getFloat32(vo + 4, true), view.getFloat32(vo + 8, true)];
        const src = mesh.indices[t * 3 + v] * 3;
        expect(xyz).toEqual([p[src], p[src + 1], p[src + 2]]);
        verts.push(xyz);
      }
      const u = verts[1].map((c, k) => c - verts[0][k]);
      const w = verts[2].map((c, k) => c - verts[0][k]);
      const cross = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      expect(cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2]).toBeGreaterThan(0);
      expect(view.getUint16(o + 48, true)).toBe(0);
    }
  });

  it('truncates a header that is too long', () => {
    const long = encodeBinaryStl(mesh, 'x'.repeat(200));
    expect(long.byteLength).toBe(buffer.byteLength);
    expect(new DataView(long).getUint32(STL_HEADER_BYTES, true)).toBe(triangleCount);
  });
});
