// The divider insert: the walls that split the inside of a box into compartments,
// made as one loose piece that drops into the body.
//
// Seen from above the insert is a set of overlapping axis-aligned bars. Their edges
// cut the plane into a grid of cells; a cell is solid if it lies inside a bar. The
// mesh is the solid cells extruded upward: a top and a bottom face per solid cell and
// a side face wherever a solid cell meets an empty one. Every vertex is a grid point
// shared by all its neighbours, so the mesh is watertight without boolean operations.

/** An axis-aligned rectangle, seen from above. */
export interface Bar {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

export interface DividerSpec {
  /** Half the cavity's width and depth, and its corner radius. */
  halfX: number;
  halfY: number;
  radius: number;
  /** Compartments across the width and across the depth; 1 means no wall that way. */
  columns: number;
  rows: number;
  /**
   * Centres of the walls across the width and the depth, measured from the middle.
   * Given, they replace the equal split of `columns` and `rows`.
   */
  columnWalls?: readonly number[];
  rowWalls?: readonly number[];
  /** Thickness of the walls. */
  wall: number;
  /**
   * Gap between the insert and the box's inner wall. Negative for walls built into
   * the body: they then reach that far into the box's own wall.
   */
  clearance: number;
  /**
   * Whether walls that all run the same way are tied together with rails (see
   * dividerBars). Walls built into the body need none: the body holds them.
   */
  rails?: boolean;
}

/** Shortest wall end that is still worth making, mm. */
const MIN_BAR = 0.5;
/** How far a foot reaches to each side of a lone wall, as a share of the free length. */
const FOOT_SHARE = 0.3;
/** A foot is at least this long to each side, when there is room. */
const MIN_FOOT = 6;

/**
 * How far the cavity reaches along one axis at `offset` from the centre along the
 * other: the full half-size beside the straight part of the side, less beside a
 * rounded corner.
 */
function reach(offset: number, halfAlong: number, halfAcross: number, radius: number): number {
  const into = Math.abs(offset) - (halfAcross - radius);
  if (into <= 0) return halfAlong;
  const r = Math.max(0, radius * radius - into * into);
  return halfAlong - radius + Math.sqrt(r);
}

/** Narrowest compartment the walls may be dragged to, mm. */
export const MIN_COMPARTMENT = 3;

/**
 * Centres of the walls that split a length of `2 * half` into `count` parts. With
 * a share (0–1) for every wall the walls stand there, pushed apart where they would
 * leave less than the narrowest compartment; otherwise the parts are equal.
 */
export function placeWalls(half: number, count: number, shares: readonly number[], wall: number): number[] {
  const equal = wallCentres(half, count, wall);
  if (count < 2 || shares.length !== count - 1) return equal;
  const gap = wall + MIN_COMPARTMENT;
  const edge = wall / 2 + MIN_COMPARTMENT;
  // No room to keep every compartment open: fall back on the equal split.
  if (2 * edge + (count - 2) * gap > 2 * half) return equal;
  const centres = [...shares].sort((a, b) => a - b).map((share) => -half + share * 2 * half);
  // Left to right, then right to left: each wall clear of its neighbours and the ends.
  for (let k = 0; k < centres.length; k++) {
    centres[k] = Math.max(centres[k], k === 0 ? -half + edge : centres[k - 1] + gap);
  }
  for (let k = centres.length - 1; k >= 0; k--) {
    centres[k] = Math.min(centres[k], k === centres.length - 1 ? half - edge : centres[k + 1] - gap);
  }
  return centres;
}

/** Inside sizes of the compartments between walls at `centres` in a length of `2 * half`, in order. */
export function compartmentSizes(half: number, centres: readonly number[], wall: number): number[] {
  if (centres.length === 0) return [2 * half];
  const sizes = [centres[0] + half - wall / 2];
  for (let k = 1; k < centres.length; k++) sizes.push(centres[k] - centres[k - 1] - wall);
  sizes.push(half - centres[centres.length - 1] - wall / 2);
  return sizes;
}

/**
 * Where wall `index` goes when it is dragged to `wanted`: the place nearest to it
 * that makes the compartment on its near side (towards the start of the axis) a
 * whole number of `step`s wide. The other walls stay where they are.
 */
export function snapWall(
  half: number,
  centres: readonly number[],
  index: number,
  wanted: number,
  wall: number,
  step: number,
): number {
  // The face the compartment starts from: the previous wall, or the box's own wall.
  const from = index > 0 ? centres[index - 1] + wall / 2 : -half;
  const width = Math.max(step, Math.round((wanted - wall / 2 - from) / step) * step);
  return from + width + wall / 2;
}

/** Inside size of the narrowest compartment between walls at `centres` in a length of `2 * half`. */
export function narrowestCompartment(half: number, centres: readonly number[], wall: number): number {
  if (centres.length === 0) return 2 * half;
  let narrowest = Math.min(centres[0] + half, half - centres[centres.length - 1]) - wall / 2;
  for (let k = 1; k < centres.length; k++) narrowest = Math.min(narrowest, centres[k] - centres[k - 1] - wall);
  return narrowest;
}

/**
 * Centres of the walls that split a length of `2 * half` into `count` compartments
 * of the same inside size. The walls take their thickness out of the length first;
 * spacing the centres evenly instead would make the two end compartments wider than
 * the ones between.
 */
function wallCentres(half: number, count: number, wall: number): number[] {
  const cell = (2 * half - (count - 1) * wall) / count;
  const centres: number[] = [];
  for (let k = 1; k < count; k++) centres.push(-half + k * cell + (k - 0.5) * wall);
  return centres;
}

/**
 * The bars of the insert, centred on the origin. Walls run the full way across and
 * stop short of the box's wall by the clearance, also where a rounded corner comes
 * in. When the walls all run the same way they would be separate planks, so a rail
 * along each end ties them into one piece; a single wall gets a foot at each end and
 * stands like an "I".
 */
export function dividerBars(spec: DividerSpec): Bar[] {
  const { wall, clearance } = spec;
  // The room the insert may fill: the cavity drawn in by the clearance all round,
  // so the gap is kept beside the rounded corners too.
  const halfX = spec.halfX - clearance;
  const halfY = spec.halfY - clearance;
  const radius = Math.max(0, spec.radius - clearance);
  const half = wall / 2;
  const bars: Bar[] = [];
  // Equal parts of the cavity itself, not of the room left after the clearance.
  const acrossX = [...(spec.columnWalls ?? wallCentres(spec.halfX, Math.max(1, Math.round(spec.columns)), wall))];
  const acrossY = [...(spec.rowWalls ?? wallCentres(spec.halfY, Math.max(1, Math.round(spec.rows)), wall))];

  // Walls parallel to Y, one per column boundary. The end is where the wall's outer
  // face meets the cavity, so the whole thickness clears a rounded corner.
  for (const x of acrossX) {
    const end = reach(Math.abs(x) + half, halfY, halfX, radius);
    if (end > MIN_BAR) bars.push({ x0: x - half, x1: x + half, y0: -end, y1: end });
  }
  // Walls parallel to X, one per row boundary.
  for (const y of acrossY) {
    const end = reach(Math.abs(y) + half, halfX, halfY, radius);
    if (end > MIN_BAR) bars.push({ x0: -end, x1: end, y0: y - half, y1: y + half });
  }

  // Rails: only when all walls run the same way.
  const rails = (
    centres: number[],
    halfAlong: number,
    halfAcross: number,
    make: (from: number, to: number, at0: number, at1: number) => Bar,
  ): void => {
    if (centres.length === 0) return;
    // A rail lies against the straight part of the box's side.
    const straight = halfAcross - radius;
    const first = centres[0];
    const last = centres[centres.length - 1];
    const free = Math.max(0, straight - Math.max(Math.abs(first), Math.abs(last)) - half);
    const foot = Math.min(free, Math.max(MIN_FOOT, free * FOOT_SHARE));
    // Never past the straight part, even if a wall itself stands beside a corner.
    const from = Math.max(-straight, first - half - foot);
    const to = Math.min(straight, last + half + foot);
    if (to - from <= wall + 2 * MIN_BAR) return;
    for (const side of [-1, 1]) {
      const outer = side * halfAlong;
      const inner = outer - side * wall;
      bars.push(make(from, to, Math.min(inner, outer), Math.max(inner, outer)));
    }
  };
  if (spec.rails === false) return bars;
  if (acrossY.length === 0) rails(acrossX, halfY, halfX, (from, to, y0, y1) => ({ x0: from, x1: to, y0, y1 }));
  if (acrossX.length === 0) rails(acrossY, halfX, halfY, (from, to, x0, x1) => ({ x0, x1, y0: from, y1: to }));
  return bars;
}

/** Which cells of the grid are inside a bar (row by row), and their total area. */
function solidCells(bars: readonly Bar[], xs: number[], ys: number[]): { solid: Uint8Array; area: number } {
  const nx = Math.max(0, xs.length - 1);
  const ny = Math.max(0, ys.length - 1);
  const solid = new Uint8Array(nx * ny);
  let area = 0;
  for (let j = 0; j < ny; j++) {
    const cy = (ys[j] + ys[j + 1]) / 2;
    for (let i = 0; i < nx; i++) {
      const cx = (xs[i] + xs[i + 1]) / 2;
      // A cell is solid if its centre is inside a bar.
      if (bars.some((bar) => cx > bar.x0 && cx < bar.x1 && cy > bar.y0 && cy < bar.y1)) {
        solid[j * nx + i] = 1;
        area += (xs[i + 1] - xs[i]) * (ys[j + 1] - ys[j]);
      }
    }
  }
  return { solid, area };
}

/** Area the bars cover seen from above, overlaps counted once. */
export function barsArea(bars: readonly Bar[]): number {
  const xs = breakpoints(bars.flatMap((bar) => [bar.x0, bar.x1]));
  const ys = breakpoints(bars.flatMap((bar) => [bar.y0, bar.y1]));
  return solidCells(bars, xs, ys).area;
}

/** Sorted values with near-duplicates merged. */
function breakpoints(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const out: number[] = [];
  for (const value of sorted) {
    if (out.length === 0 || value - out[out.length - 1] > 1e-6) out.push(value);
  }
  return out;
}

export interface DividerMesh {
  positions: Float32Array;
  indices: Uint32Array;
  /** Volume of plastic, mm³. */
  volume: number;
}

/**
 * Extrudes the bars from `z0` to `z1` into one watertight mesh, moved by
 * (shiftX, shiftY). Bars must overlap or be apart; two that touch only at a corner
 * would not give a solid piece.
 */
export function extrudeBars(bars: readonly Bar[], z0: number, z1: number, shiftX: number, shiftY: number): DividerMesh {
  const xs = breakpoints(bars.flatMap((bar) => [bar.x0, bar.x1]));
  const ys = breakpoints(bars.flatMap((bar) => [bar.y0, bar.y1]));
  const nx = xs.length - 1;
  const ny = ys.length - 1;
  if (nx < 1 || ny < 1) return { positions: new Float32Array(0), indices: new Uint32Array(0), volume: 0 };

  const { solid, area } = solidCells(bars, xs, ys);
  const isSolid = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < ny && solid[j * nx + i] === 1;

  // One vertex per used grid point and level, created on demand.
  const vertexOf = new Int32Array(xs.length * ys.length * 2).fill(-1);
  const positions: number[] = [];
  const vertex = (i: number, j: number, top: 0 | 1): number => {
    const key = (j * xs.length + i) * 2 + top;
    if (vertexOf[key] === -1) {
      vertexOf[key] = positions.length / 3;
      positions.push(xs[i] + shiftX, ys[j] + shiftY, top ? z1 : z0);
    }
    return vertexOf[key];
  };
  const indices: number[] = [];
  // Counter-clockwise seen from outside.
  const quad = (a: number, b: number, c: number, d: number): void => {
    indices.push(a, b, c, a, c, d);
  };

  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (!isSolid(i, j)) continue;
      // Top, seen from above, and bottom, seen from below.
      quad(vertex(i, j, 1), vertex(i + 1, j, 1), vertex(i + 1, j + 1, 1), vertex(i, j + 1, 1));
      quad(vertex(i, j + 1, 0), vertex(i + 1, j + 1, 0), vertex(i + 1, j, 0), vertex(i, j, 0));
      // Sides, where the neighbour is empty.
      if (!isSolid(i + 1, j)) quad(vertex(i + 1, j, 0), vertex(i + 1, j + 1, 0), vertex(i + 1, j + 1, 1), vertex(i + 1, j, 1));
      if (!isSolid(i - 1, j)) quad(vertex(i, j + 1, 0), vertex(i, j, 0), vertex(i, j, 1), vertex(i, j + 1, 1));
      if (!isSolid(i, j + 1)) quad(vertex(i + 1, j + 1, 0), vertex(i, j + 1, 0), vertex(i, j + 1, 1), vertex(i + 1, j + 1, 1));
      if (!isSolid(i, j - 1)) quad(vertex(i, j, 0), vertex(i + 1, j, 0), vertex(i + 1, j, 1), vertex(i, j, 1));
    }
  }
  return { positions: new Float32Array(positions), indices: new Uint32Array(indices), volume: area * (z1 - z0) };
}

/** Bounding size of the bars, seen from above. */
export function barsSize(bars: readonly Bar[]): { width: number; depth: number } {
  if (bars.length === 0) return { width: 0, depth: 0 };
  const x0 = Math.min(...bars.map((bar) => bar.x0));
  const x1 = Math.max(...bars.map((bar) => bar.x1));
  const y0 = Math.min(...bars.map((bar) => bar.y0));
  const y1 = Math.max(...bars.map((bar) => bar.y1));
  return { width: x1 - x0, depth: y1 - y0 };
}
