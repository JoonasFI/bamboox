// Shapes sunk into the flat face that closes a swept part: the lid's text.
//
// The face is no longer a fan of triangles. A band joins the part's ring to an
// inner loop, and everything inside that loop is triangulated around the shapes.
// Each shape gets walls down to a floor of its own. All of it shares vertices with
// its neighbours, so the part stays one watertight shell without boolean operations.

import cdt2d from 'cdt2d';

/** One shape to sink: an outer loop (counter-clockwise) and its holes (clockwise), as flat x, y lists. */
export interface EngraveShape {
  loops: number[][];
}

export interface EngraveInput {
  /** The part's vertices so far; the ring and the hole are read from here. */
  positions: Float32Array;
  /** The ring round the face: first vertex and count, counter-clockwise. */
  ringBase: number;
  ringSize: number;
  /** A round hole through the face, as the loop of vertices on the face. */
  hole: { base: number; size: number } | null;
  /** A point both the ring and the inner loop go round. */
  centre: [number, number];
  /** A loop inside the ring and around everything else, counter-clockwise, with no three points in line. */
  inner: number[];
  shapes: EngraveShape[];
  /** Height of the face, and how far the shapes go from it into the part (signed). */
  z: number;
  step: number;
  /** Index the first new vertex gets. */
  vertexBase: number;
}

export interface EngraveResult {
  /** New vertices, x y z. */
  positions: number[];
  /** Triangles of the face, the walls and the floors, wound as the face's own fan would be. */
  indices: number[];
  /** Where in `indices` the sunk shapes begin: their floors and walls run from here to the end. */
  sunkStart: number;
}

function loopArea(xy: number[]): number {
  let sum = 0;
  for (let i = 0; i < xy.length; i += 2) {
    const j = (i + 2) % xy.length;
    sum += xy[i] * xy[j + 1] - xy[j] * xy[i + 1];
  }
  return sum / 2;
}

/** Directions of a loop's points seen from the centre, always increasing, with one more for the way back to the start. */
function unwrappedAngles(xy: number[], centre: [number, number], near: number): number[] {
  const count = xy.length / 2;
  const angles = new Array<number>(count + 1);
  for (let i = 0; i < count; i++) {
    let angle = Math.atan2(xy[2 * i + 1] - centre[1], xy[2 * i] - centre[0]);
    const floor = i === 0 ? near - Math.PI : angles[i - 1];
    while (angle < floor) angle += 2 * Math.PI;
    if (i === 0) while (angle >= near + Math.PI) angle -= 2 * Math.PI;
    angles[i] = angle;
  }
  angles[count] = angles[0] + 2 * Math.PI;
  return angles;
}

/**
 * Builds the face with the shapes sunk into it. Null if the triangulation does not
 * come out exactly right, in which case the caller makes the plain face instead.
 */
export function engravedFace(input: EngraveInput): EngraveResult | null {
  const { positions: part, ringBase, ringSize, hole, centre, shapes, z, step, vertexBase } = input;
  const positions: number[] = [];
  const indices: number[] = [];
  /** x, y of every vertex this face uses, by its index in the part. */
  const xy = new Map<number, [number, number]>();
  const add = (x: number, y: number, height: number): number => {
    const index = vertexBase + positions.length / 3;
    // Triangulate what the mesh will hold: its coordinates are single precision.
    const point: [number, number] = [Math.fround(x), Math.fround(y)];
    positions.push(point[0], point[1], height);
    xy.set(index, point);
    return index;
  };
  const existing = (index: number): number => {
    xy.set(index, [part[index * 3], part[index * 3 + 1]]);
    return index;
  };
  const flat = (loop: number[]): number[] => loop.flatMap((index) => xy.get(index) as [number, number]);

  const ring = Array.from({ length: ringSize }, (_, i) => existing(ringBase + i));
  const holeLoop = hole ? Array.from({ length: hole.size }, (_, i) => existing(hole.base + i)) : null;
  const addLoop = (loop: number[], height: number): number[] =>
    Array.from({ length: loop.length / 2 }, (_, i) => add(loop[2 * i], loop[2 * i + 1], height));

  // Start the inner loop at the point nearest in direction to the ring's first vertex.
  const ringAngles = unwrappedAngles(flat(ring), centre, 0);
  const innerCount = input.inner.length / 2;
  let first = 0;
  let best = Infinity;
  for (let i = 0; i < innerCount; i++) {
    const angle = Math.atan2(input.inner[2 * i + 1] - centre[1], input.inner[2 * i] - centre[0]);
    const off = Math.abs(Math.atan2(Math.sin(angle - ringAngles[0]), Math.cos(angle - ringAngles[0])));
    if (off < best) {
      best = off;
      first = i;
    }
  }
  const innerXY = [...input.inner.slice(2 * first), ...input.inner.slice(0, 2 * first)];
  const inner = addLoop(innerXY, z);
  const innerAngles = unwrappedAngles(flat(inner), centre, ringAngles[0]);

  const tops = shapes.map((shape) => shape.loops.map((loop) => addLoop(loop, z)));
  const floors = shapes.map((shape) => shape.loops.map((loop) => addLoop(loop, z + step)));

  // The band between the ring and the inner loop: walk round both at once, always
  // advancing the one whose next vertex comes first.
  let i = 0;
  let j = 0;
  while (i < ringSize || j < innerCount) {
    const r = ring[i % ringSize];
    const h = inner[j % innerCount];
    if (j >= innerCount || (i < ringSize && ringAngles[i + 1] <= innerAngles[j + 1])) {
      indices.push(h, ring[(i + 1) % ringSize], r);
      i++;
    } else {
      indices.push(inner[(j + 1) % innerCount], r, h);
      j++;
    }
  }

  /** Triangulates the area inside the loops (inside a loop inside a loop is outside again). */
  const fill = (loops: number[][], expectedArea: number): boolean => {
    const vertices = loops.flat();
    const points = vertices.map((index) => xy.get(index) as [number, number]);
    const edges: [number, number][] = [];
    let base = 0;
    for (const loop of loops) {
      for (let k = 0; k < loop.length; k++) edges.push([base + k, base + ((k + 1) % loop.length)]);
      base += loop.length;
    }
    let area = 0;
    for (const [a, b, c] of cdt2d(points, edges, { exterior: false })) {
      const [ax, ay] = points[a];
      const twice = (points[b][0] - ax) * (points[c][1] - ay) - (points[b][1] - ay) * (points[c][0] - ax);
      if (twice === 0) return false;
      area += Math.abs(twice) / 2;
      // Clockwise seen from above, like the fan this face replaces.
      if (twice < 0) indices.push(vertices[a], vertices[b], vertices[c]);
      else indices.push(vertices[a], vertices[c], vertices[b]);
    }
    return Math.abs(area - expectedArea) <= 1e-4 * Math.max(1, expectedArea);
  };

  const shapeArea = (loops: number[][]): number => loops.reduce((sum, loop) => sum + loopArea(flat(loop)), 0);
  const sunk = tops.reduce((sum, loops) => sum + shapeArea(loops), 0);
  const faceArea = loopArea(flat(inner)) - (holeLoop ? loopArea(flat(holeLoop)) : 0) - sunk;
  if (!fill([inner, ...(holeLoop ? [holeLoop] : []), ...tops.flat()], faceArea)) return null;
  const sunkStart = indices.length;
  if (!fill(floors.flat(), sunk)) return null;

  // Walls: every loop of every shape, from the face to the floor. The sunk shape is
  // on the left of an outer loop and of a hole alike, and the wall faces it.
  tops.forEach((loops, s) => {
    loops.forEach((top, l) => {
      const floor = floors[s][l];
      for (let k = 0; k < top.length; k++) {
        const next = (k + 1) % top.length;
        indices.push(top[next], top[k], floor[k]);
        indices.push(top[next], floor[k], floor[next]);
      }
    });
  });
  return { positions, indices, sunkStart };
}
