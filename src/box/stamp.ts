// The maker's mark: a small infinity sign, raised a couple of layers from a flat
// face. It is made of two elliptical rings that overlap in the middle, like the two
// o's of the app's name. Each ring is a closed shape of its own that sinks a little
// into the face it stands on, so the slicer fuses it with the part.

export interface StampMesh {
  positions: Float32Array;
  indices: Uint32Array;
  /** Volume of the shape, mm³. */
  volume: number;
}

/** Full width of the sign at its normal size, mm. */
export const STAMP_WIDTH = 12;
/** Its height as a share of its width. */
const ASPECT = 0.42;
/** Width of the line, mm: two passes of a 0.4 mm nozzle. */
const BAND = 0.9;
/** How far the sign stands out from the face, mm. */
export const STAMP_RELIEF = 0.4;
/** How far it sinks into the face, mm. */
const SINK = 0.2;
const SEGMENTS = 40;
/** The sign is made smaller for a small part, but not below this share of its normal size. */
const MIN_SCALE = 0.6;

/** Half the width and half the height of the sign at the given scale. */
export function stampHalfSize(scale: number): { x: number; y: number } {
  return { x: (STAMP_WIDTH * scale) / 2, y: (STAMP_WIDTH * scale * ASPECT) / 2 };
}

/**
 * The largest scale (at most 1) at which the sign fits a free rectangle of the
 * given half-size; 0 if even the smallest sign does not fit.
 */
export function stampScale(freeHalfX: number, freeHalfY: number): number {
  const full = stampHalfSize(1);
  const scale = Math.min(1, freeHalfX / full.x, freeHalfY / full.y);
  return scale >= MIN_SCALE ? scale : 0;
}

/** An elliptical ring from z0 to z1: a closed, watertight band. */
function ring(cx: number, cy: number, rx: number, ry: number, band: number, z0: number, z1: number): StampMesh {
  const n = SEGMENTS;
  // Four loops of n vertices: outer bottom, outer top, inner bottom, inner top.
  const positions = new Float32Array(4 * n * 3);
  for (let i = 0; i < n; i++) {
    const angle = (i / n) * 2 * Math.PI;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const loops: [number, number, number][] = [
      [rx, ry, z0],
      [rx, ry, z1],
      [rx - band, ry - band, z0],
      [rx - band, ry - band, z1],
    ];
    loops.forEach(([a, b, z], k) => {
      const o = (k * n + i) * 3;
      positions[o] = cx + a * c;
      positions[o + 1] = cy + b * s;
      positions[o + 2] = z;
    });
  }
  const indices = new Uint32Array(n * 8 * 3);
  let o = 0;
  const quad = (a: number, b: number, c: number, d: number): void => {
    indices[o++] = a; indices[o++] = b; indices[o++] = c;
    indices[o++] = a; indices[o++] = c; indices[o++] = d;
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [ob, ot, ib, it] = [i, n + i, 2 * n + i, 3 * n + i];
    const [ob1, ot1, ib1, it1] = [j, n + j, 2 * n + j, 3 * n + j];
    quad(ob, ob1, ot1, ot); // outer wall, facing out
    quad(ib1, ib, it, it1); // inner wall, facing the middle
    quad(ot, ot1, it1, it); // top
    quad(ob1, ob, ib, ib1); // bottom
  }
  // Area of the band between the two polygons that stand in for the ellipses, times its height.
  const polygon = (n / 2) * Math.sin((2 * Math.PI) / n);
  const area = polygon * (rx * ry - (rx - band) * (ry - band));
  return { positions, indices, volume: area * Math.abs(z1 - z0) };
}

/**
 * The sign centred on (cx, cy), standing on a face at height `face` and rising in
 * the direction `up` (1 or −1). Returns its two rings.
 */
export function infinityStamp(cx: number, cy: number, face: number, up: 1 | -1, scale: number): StampMesh[] {
  const half = stampHalfSize(scale);
  const band = BAND * Math.max(scale, 0.8);
  // Two rings side by side, overlapping by one line width in the middle.
  const rx = (half.x + band / 2) / 2;
  const offset = half.x - rx;
  const low = Math.min(face - up * SINK, face + up * STAMP_RELIEF);
  const high = Math.max(face - up * SINK, face + up * STAMP_RELIEF);
  return [ring(cx - offset, cy, rx, half.y, band, low, high), ring(cx + offset, cy, rx, half.y, band, low, high)];
}
