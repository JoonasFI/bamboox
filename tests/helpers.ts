import type { MeshData } from '../src/geometry/mesh';

export interface Topology {
  /** Directed edges that occur more than once (inconsistent winding or non-manifold). */
  duplicateDirectedEdges: number;
  /** Directed edges whose reverse is missing (holes or inconsistent winding). */
  unmatchedEdges: number;
  degenerateTriangles: number;
  nonFiniteValues: number;
}

/**
 * Checks that the mesh is a closed, consistently oriented 2-manifold: every directed
 * edge appears exactly once and its reverse appears exactly once, which means every
 * undirected edge is shared by exactly two triangles with compatible winding.
 */
export function inspectTopology(mesh: MeshData): Topology {
  const { positions: p, indices } = mesh;
  const vertexCount = p.length / 3;
  const edges = new Map<number, number>();
  let degenerateTriangles = 0;

  for (let t = 0; t < indices.length; t += 3) {
    const tri = [indices[t], indices[t + 1], indices[t + 2]];
    for (let e = 0; e < 3; e++) {
      const key = tri[e] * vertexCount + tri[(e + 1) % 3];
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
    const [a, b, c] = tri.map((v) => v * 3);
    const ux = p[b] - p[a];
    const uy = p[b + 1] - p[a + 1];
    const uz = p[b + 2] - p[a + 2];
    const vx = p[c] - p[a];
    const vy = p[c + 1] - p[a + 1];
    const vz = p[c + 2] - p[a + 2];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (!(area > 1e-9)) degenerateTriangles++;
  }

  let duplicateDirectedEdges = 0;
  let unmatchedEdges = 0;
  for (const [key, count] of edges) {
    if (count !== 1) duplicateDirectedEdges++;
    const from = Math.floor(key / vertexCount);
    const to = key % vertexCount;
    if (edges.get(to * vertexCount + from) !== 1) unmatchedEdges++;
  }

  let nonFiniteValues = 0;
  for (let k = 0; k < p.length; k++) if (!Number.isFinite(p[k])) nonFiniteValues++;

  return { duplicateDirectedEdges, unmatchedEdges, degenerateTriangles, nonFiniteValues };
}

export const CLEAN_TOPOLOGY: Topology = {
  duplicateDirectedEdges: 0,
  unmatchedEdges: 0,
  degenerateTriangles: 0,
  nonFiniteValues: 0,
};
