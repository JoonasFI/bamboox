declare module 'cdt2d' {
  /**
   * Constrained Delaunay triangulation of `points` that keeps every one of `edges`.
   * With `exterior: false` only the triangles inside the loops the edges form are
   * returned (inside a loop inside a loop is outside again).
   */
  export default function cdt2d(
    points: [number, number][],
    edges?: [number, number][],
    options?: { delaunay?: boolean; interior?: boolean; exterior?: boolean; infinity?: boolean },
  ): [number, number, number][];
}
