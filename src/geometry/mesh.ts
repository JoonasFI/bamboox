// The mesh format every generator produces and every exporter consumes.
// Plain typed arrays, so generators stay free of Three.js and can move to a Web Worker.

export interface MeshData {
  /** xyz triplets, mm, Z up, resting on z = 0. */
  positions: Float32Array;
  /** Triangles, counter-clockwise seen from outside. */
  indices: Uint32Array;
  /**
   * A run of `indices` that the preview draws darker, so that it stands out: the
   * letters sunk into a lid. It changes nothing in the shape or in what is exported.
   */
  shaded?: IndexRange;
}

/** A run of entries in an index array. */
export interface IndexRange {
  start: number;
  count: number;
}
