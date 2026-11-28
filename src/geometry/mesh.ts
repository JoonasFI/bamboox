// The mesh format every generator produces and every exporter consumes.
// Plain typed arrays, so generators stay free of Three.js and can move to a Web Worker.

export interface MeshData {
  /** xyz triplets, mm, Z up, resting on z = 0. */
  positions: Float32Array;
  /** Triangles, counter-clockwise seen from outside. */
  indices: Uint32Array;
}
