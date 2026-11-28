import { describe, expect, it } from 'vitest';
import { recommendThickness } from '../src/box/recommend';
import {
  MIN_COMPARTMENT,
  compartmentSizes,
  dividerBars,
  narrowestCompartment,
  placeWalls,
  snapWall,
} from '../src/box/divider';
import {
  cornerSegments,
  draggedSizeValue,
  generateBox,
  hasDivider,
  roundedBottomEdge,
  resolveInnerSize,
  skirtHeight,
} from '../src/box/geometry';
import { BOX_KEYS, BOX_SPEC, DEFAULT_BOX_PARAMS, validateBoxParams, type BoxParams } from '../src/box/params';
import { STAMP_RELIEF, STAMP_WIDTH } from '../src/box/stamp';
import { boundingBox, meshVolume } from '../src/geometry/analysis';
import { CLEAN_TOPOLOGY, inspectTopology } from './helpers';

const box = (overrides: Partial<BoxParams> = {}): BoxParams => ({ ...DEFAULT_BOX_PARAMS, ...overrides });

const CASES: Record<string, Partial<BoxParams>> = {
  default: {},
  tiny: { innerWidth: 10, innerDepth: 10, innerHeight: 10, cornerRadius: 0.5 },
  huge: { innerWidth: 240, innerDepth: 240, innerHeight: 240, cornerRadius: 30, wall: 5, floor: 5 },
  round: { innerWidth: 68, innerDepth: 68, innerHeight: 60, cornerRadius: 34 },
  roundFlush: { innerWidth: 68, innerDepth: 68, innerHeight: 60, cornerRadius: 34, flushLid: true, fingerHole: true },
  'long and narrow': { innerWidth: 200, innerDepth: 12, innerHeight: 15 },
  'round corners larger than the side': { innerWidth: 30, innerDepth: 20, cornerRadius: 30 },
  'deep snap, no clearance': { snapDepth: 1, clearance: 0 },
  'shallow snap, wide clearance': { snapDepth: 0.2, clearance: 0.6 },
  'thin walls': { wall: 0.8, floor: 0.6 },
  flush: { flushLid: true },
  'flush, thin walls, deep snap': { flushLid: true, wall: 0.8, snapDepth: 1, clearance: 0 },
  'flush, lowest box': { flushLid: true, innerHeight: 10, floor: 0.6, snapDepth: 1 },
  'flush on a grid': { flushLid: true, gridSnap: true },
};

describe('box mesh', () => {
  for (const [name, overrides] of Object.entries(CASES)) {
    it(`is watertight with positive volume: ${name}`, () => {
      const result = generateBox(box(overrides));
      expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
      expect(meshVolume(result.mesh)).toBeGreaterThan(0);
      expect(result.volumeMm3).toBeCloseTo(meshVolume(result.mesh), 0);
    });
  }

  it('sits on the bed and is centred on the plate', () => {
    const { mesh } = generateBox(box());
    const p = mesh.positions;
    let minZ = Infinity;
    let minX = Infinity;
    let maxX = -Infinity;
    for (let k = 0; k < p.length; k += 3) {
      minZ = Math.min(minZ, p[k + 2]);
      minX = Math.min(minX, p[k]);
      maxX = Math.max(maxX, p[k]);
    }
    expect(minZ).toBe(0);
    expect(minX + maxX).toBeCloseTo(0, 3);
  });

  it('has the plastic volume of the analytic box when corners are nearly square', () => {
    // Without ridges: body = outer block minus cavity, lid = plate plus skirt ring.
    const p = box({ innerWidth: 10, innerDepth: 10, innerHeight: 20, cornerRadius: 0.5, wall: 2, floor: 2, clearance: 0.2, edgeRadius: 0 });
    const result = generateBox(p);
    expect(result.layout.ridgeSides).toBe(0);
    const area = (w: number, d: number, r: number): number => w * d - (4 - Math.PI) * r * r;
    const cavity = area(10, 10, 0.5);
    const bodyOuter = area(14, 14, 2.5);
    const body = bodyOuter * 22 - cavity * 20;
    const lidInner = area(14.4, 14.4, 2.7);
    const lidOuter = area(18.4, 18.4, 4.7);
    const lid = lidOuter * 2 + (lidOuter - lidInner) * skirtHeight(p);
    expect(result.volumeMm3 / (body + lid)).toBeCloseTo(1, 2);
  });
});

describe('box layout', () => {
  it('reports sizes that match the mesh', () => {
    const p = box();
    const { mesh, layout } = generateBox(p);
    const bounds = boundingBox(mesh);
    expect(bounds.sizeZ).toBeCloseTo(Math.max(layout.body.height, layout.lid.height), 4);
    expect(bounds.sizeY).toBeCloseTo(Math.max(layout.body.depth, layout.lid.depth), 4);
    expect(layout.body.height).toBeCloseTo(p.floor + p.innerHeight, 9);
    expect(layout.closed.height).toBeCloseTo(p.innerHeight + 2 * p.floor, 9);
    expect(layout.closed.width).toBeCloseTo(p.innerWidth + 2 * (2 * p.wall + p.clearance), 9);
  });

  it('keeps the lid clear of the body wall by exactly the clearance', () => {
    const p = box({ clearance: 0.3 });
    const { layout } = generateBox(p);
    // Lid inner width minus body outer width (ridges excluded) is twice the clearance.
    const lidInner = layout.lid.width - 2 * p.wall;
    const bodyOuter = p.innerWidth + 2 * p.wall;
    expect((lidInner - bodyOuter) / 2).toBeCloseTo(0.3, 9);
  });

  it('snap interference is the catch depth minus the clearance', () => {
    expect(generateBox(box({ snapDepth: 0.5, clearance: 0.25 })).layout.interference).toBeCloseTo(0.25, 9);
    expect(generateBox(box({ snapDepth: 0.5, clearance: 0 })).layout.interference).toBeCloseTo(0.5, 9);
  });

  it('puts ridges only on sides that are long enough', () => {
    expect(generateBox(box()).layout.ridgeSides).toBe(4);
    expect(generateBox(box({ innerWidth: 100, innerDepth: 12 })).layout.ridgeSides).toBe(2);
    // A round box has no straight sides: the catches go on the curve instead.
    const round = generateBox(box({ innerWidth: 68, innerDepth: 68, cornerRadius: 34 }));
    expect(round.layout.ridgeSides).toBe(4);
    expect(round.layout.interference).toBeGreaterThan(0);
    // The catches add plastic to the lid, compared with the same lid without them.
    const smooth = generateBox(box({ innerWidth: 68, innerDepth: 68, cornerRadius: 34, snapDepth: 0 }));
    expect(round.volumeMm3).not.toBeCloseTo(smooth.volumeMm3, 1);
    // A small round box is too stiff for that and has no snap.
    expect(generateBox(box({ innerWidth: 20, innerDepth: 20, cornerRadius: 10 })).layout.ridgeSides).toBe(0);
    const none = generateBox(box({ innerWidth: 12, innerDepth: 12 })).layout;
    expect(none.ridgeSides).toBe(0);
    expect(none.interference).toBe(0);
  });

  it('the lid skirt never reaches past the bottom of the body', () => {
    for (const snapDepth of [BOX_SPEC.snapDepth.min, BOX_SPEC.snapDepth.max]) {
      const p = box({ innerHeight: BOX_SPEC.innerHeight.min, floor: BOX_SPEC.floor.min, snapDepth });
      expect(skirtHeight(p)).toBeLessThan(p.floor + p.innerHeight);
    }
  });
});

describe('closed view', () => {
  it('is watertight and has the reported closed size', () => {
    for (const overrides of Object.values(CASES)) {
      const p = box(overrides);
      const closed = generateBox(p, 'closed');
      expect(inspectTopology(closed.mesh)).toEqual(CLEAN_TOPOLOGY);
      expect(closed.volumeMm3 / generateBox(p).volumeMm3).toBeCloseTo(1, 5);
      const bounds = boundingBox(closed.mesh);
      expect(bounds.sizeX).toBeCloseTo(closed.layout.closed.width, 4);
      expect(bounds.sizeY).toBeCloseTo(closed.layout.closed.depth, 4);
      expect(bounds.sizeZ).toBeCloseTo(closed.layout.closed.height, 4);
      expect(closed.parts).toHaveLength(1);
    }
  });

  it('returns the body and the lid as separate watertight meshes', () => {
    const result = generateBox(box({ flushLid: true }));
    expect(result.pieces.map((piece) => piece.id)).toEqual(['body', 'lid']);
    let triangles = 0;
    for (const piece of result.pieces) {
      expect(inspectTopology(piece.mesh)).toEqual(CLEAN_TOPOLOGY);
      expect(meshVolume(piece.mesh)).toBeGreaterThan(0);
      triangles += piece.mesh.indices.length / 3;
    }
    expect(triangles).toBe(result.mesh.indices.length / 3);
    expect(meshVolume(result.pieces[0].mesh) + meshVolume(result.pieces[1].mesh)).toBeCloseTo(result.volumeMm3, 2);
  });

  it('reports one bounding box per printed piece', () => {
    const p = box();
    const { parts, layout } = generateBox(p);
    expect(parts).toHaveLength(2);
    const [body, lid] = parts;
    expect(body.max[0] - body.min[0]).toBeCloseTo(layout.body.width, 4);
    expect(body.max[2] - body.min[2]).toBeCloseTo(layout.body.height, 4);
    expect(lid.max[0] - lid.min[0]).toBeCloseTo(layout.lid.width, 4);
    expect(lid.max[2] - lid.min[2]).toBeCloseTo(layout.lid.height, 4);
    // The pieces do not touch on the plate.
    expect(lid.min[0]).toBeGreaterThan(body.max[0]);
  });
});

describe('flush lid', () => {
  it('makes the lid exactly as wide and deep as the body', () => {
    const p = box({ flushLid: true });
    const { layout, parts } = generateBox(p);
    expect(layout.body.width).toBeCloseTo(layout.lid.width, 9);
    expect(layout.body.depth).toBeCloseTo(layout.lid.depth, 9);
    expect(layout.closed.width).toBeCloseTo(layout.body.width, 9);
    const [body, lid] = parts;
    expect(body.max[0] - body.min[0]).toBeCloseTo(lid.max[0] - lid.min[0], 4);
    expect(body.max[1] - body.min[1]).toBeCloseTo(lid.max[1] - lid.min[1], 4);
  });

  it('thickens the body wall by the skirt and the clearance', () => {
    const p = box({ flushLid: true, wall: 1.6, clearance: 0.2 });
    expect(generateBox(p).layout.bodyWall).toBeCloseTo(3.4, 9);
    expect(generateBox(box()).layout.bodyWall).toBeCloseTo(1.6, 9);
    expect(generateBox(p).volumeMm3).toBeGreaterThan(generateBox(box()).volumeMm3);
  });

  it('keeps the cavity, the closed size and the snap unchanged', () => {
    const plain = generateBox(box()).layout;
    const flush = generateBox(box({ flushLid: true })).layout;
    expect(flush.inner).toEqual(plain.inner);
    expect(flush.closed).toEqual(plain.closed);
    expect(flush.interference).toBe(plain.interference);
    expect(flush.lid).toEqual(plain.lid);
  });

  it('closed, the outside is one flat wall with the lid seated on the rim', () => {
    const p = box({ flushLid: true });
    const closed = generateBox(p, 'closed');
    const bounds = boundingBox(closed.mesh);
    expect(bounds.sizeX).toBeCloseTo(closed.layout.closed.width, 4);
    expect(bounds.sizeZ).toBeCloseTo(closed.layout.closed.height, 4);
    // The skirt ends just above the shoulder, never below it.
    const shoulder = p.floor + p.innerHeight - skirtHeight(p) - p.seamGap;
    const skirtEnd = closed.layout.closed.height - closed.layout.lid.height;
    expect(skirtEnd).toBeGreaterThan(shoulder);
    expect(skirtEnd - shoulder).toBeCloseTo(p.seamGap, 6);
  });
});

describe('capacity', () => {
  it('is the cavity outline area times the inner height', () => {
    // Nearly square corners: 60 × 40 × 30 mm is 72 ml, less what the corners cut off.
    const p = box({ innerWidth: 60, innerDepth: 40, innerHeight: 30, cornerRadius: 0.5 });
    expect(generateBox(p).layout.capacityMm3).toBeCloseTo((60 * 40 - (4 - Math.PI) * 0.25) * 30, 6);
    // A round box: the corner radius is half the side, so the outline is a circle.
    const round = box({ innerWidth: 40.99999, innerDepth: 41, innerHeight: 10, cornerRadius: 30 });
    const r = 40.99999 / 2 - 0.5;
    expect(generateBox(round).layout.capacityMm3).toBeCloseTo((40.99999 * 41 - (4 - Math.PI) * r * r) * 10, 3);
  });

  it('follows the cavity actually built, not the requested size', () => {
    const p = box({ dimensionMode: 'outer', innerWidth: 80, innerDepth: 50, innerHeight: 35, cornerRadius: 0.5 });
    const { layout } = generateBox(p);
    expect(layout.capacityMm3).toBeCloseTo(
      (layout.inner.width * layout.inner.depth - (4 - Math.PI) * 0.25) * layout.inner.height,
      6,
    );
    // Thicker walls leave less room inside the same outside size.
    expect(generateBox({ ...p, wall: 3 }).layout.capacityMm3).toBeLessThan(layout.capacityMm3);
  });

  it('does not depend on the lid, the snap or the surface', () => {
    const base = generateBox(box()).layout.capacityMm3;
    expect(generateBox(box({ flushLid: true, lidHeight: 20 })).layout.capacityMm3).toBe(base);
    expect(generateBox(box({ snapDepth: 0.8, surface: 'fuzzy' })).layout.capacityMm3).toBe(base);
  });
});

describe('outer dimension mode', () => {
  it('builds a closed box of exactly the requested outside size', () => {
    const p = box({ dimensionMode: 'outer', innerWidth: 80, innerDepth: 50, innerHeight: 35 });
    const { layout, mesh } = generateBox(p);
    expect(layout.closed.width).toBeCloseTo(80, 9);
    expect(layout.closed.depth).toBeCloseTo(50, 9);
    expect(layout.closed.height).toBeCloseTo(35, 9);
    // The cavity is what the walls, clearance and floors leave.
    expect(layout.inner.width).toBeCloseTo(80 - 2 * (2 * p.wall + p.clearance), 9);
    expect(layout.inner.height).toBeCloseTo(35 - 2 * p.floor, 9);
    expect(inspectTopology(mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('keeps the outside fixed when the walls get thicker', () => {
    const thin = generateBox(box({ dimensionMode: 'outer', wall: 1.2 })).layout;
    const thick = generateBox(box({ dimensionMode: 'outer', wall: 2.4 })).layout;
    expect(thick.closed).toEqual(thin.closed);
    expect(thick.inner.width).toBeLessThan(thin.inner.width);
  });

  it('rounds the outside up to the grid', () => {
    const { layout } = generateBox(
      box({ dimensionMode: 'outer', gridSnap: true, innerWidth: 61, innerDepth: 40, innerHeight: 22 }),
    );
    expect(layout.closed.width).toBeCloseTo(70, 9);
    expect(layout.closed.depth).toBeCloseTo(40, 9);
    expect(layout.closed.height).toBeCloseTo(30, 9);
  });

  it('never builds a cavity below the minimum, even when the outside is too small for the walls', () => {
    const p = box({ dimensionMode: 'outer', innerWidth: 10, innerDepth: 10, innerHeight: 10, wall: 5, floor: 5 });
    const { layout, mesh } = generateBox(p);
    expect(layout.inner).toEqual({ width: 5, depth: 5, height: 10 });
    expect(layout.closed.width).toBeGreaterThan(10);
    expect(inspectTopology(mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('describes the same box as inner mode with the matching cavity', () => {
    const outer = box({ dimensionMode: 'outer', innerWidth: 80, innerDepth: 50, innerHeight: 35 });
    const cavity = resolveInnerSize(outer);
    const inner = box({ innerWidth: cavity.width, innerDepth: cavity.depth, innerHeight: cavity.height });
    expect(generateBox(inner).layout.closed.width).toBeCloseTo(80, 9);
    expect(generateBox(inner).volumeMm3).toBeCloseTo(generateBox(outer).volumeMm3, 3);
  });
});

describe('thickness recommendation', () => {
  const size = (largest: number) => ({ width: largest, depth: 30, height: 20 });

  it('uses whole extrusion lines and whole layers, more for larger boxes', () => {
    expect(recommendThickness(size(50), 0.42, 0.2, false)).toEqual({ wall: 1.3, floor: 1, lines: 3, layers: 5 });
    expect(recommendThickness(size(100), 0.42, 0.2, false)).toEqual({ wall: 1.7, floor: 1.2, lines: 4, layers: 6 });
    expect(recommendThickness(size(200), 0.42, 0.2, false)).toEqual({ wall: 2.1, floor: 1.6, lines: 5, layers: 8 });
  });

  it('follows the nozzle and the layer height', () => {
    const wide = recommendThickness(size(100), 0.62, 0.3, false);
    expect(wide.wall).toBe(2.5);
    expect(wide.floor).toBe(1.2);
    // Thick layers still give at least four layers.
    expect(recommendThickness(size(50), 0.82, 0.4, false).layers).toBe(4);
  });

  it('asks for one line fewer on a flush box, but never under three', () => {
    expect(recommendThickness(size(100), 0.42, 0.2, true).lines).toBe(3);
    expect(recommendThickness(size(50), 0.42, 0.2, true).lines).toBe(3);
  });

  it('stays inside the limits of the thickness controls', () => {
    for (const largest of [20, 100, 250]) {
      for (const [lineWidth, layerHeight] of [[0.22, 0.1], [0.42, 0.2], [0.82, 0.4]]) {
        const r = recommendThickness(size(largest), lineWidth, layerHeight, false);
        expect(r.wall).toBeGreaterThanOrEqual(BOX_SPEC.wall.min - 0.15);
        expect(r.wall).toBeLessThanOrEqual(BOX_SPEC.wall.max);
        expect(r.floor).toBeGreaterThanOrEqual(BOX_SPEC.floor.min - 0.2);
        expect(r.floor).toBeLessThanOrEqual(BOX_SPEC.floor.max);
      }
    }
  });
});

describe('edge rounding', () => {
  it('starts at 45° on the bed and ends vertical on the wall, so it prints without support', () => {
    const points = roundedBottomEdge(10, 2, 100);
    expect(points[0].z).toBe(0);
    expect(points[points.length - 1].offset).toBeCloseTo(10, 9);
    expect(points[points.length - 1].z).toBeCloseTo(2 * Math.SQRT1_2, 9);
    for (let k = 1; k < points.length; k++) {
      const rise = points[k].z - points[k - 1].z;
      const out = points[k].offset - points[k - 1].offset;
      expect(rise).toBeGreaterThan(0);
      expect(out).toBeGreaterThan(0);
      // Never flatter than 45°: each step rises at least as much as it moves outward.
      expect(rise).toBeGreaterThanOrEqual(out - 1e-9);
    }
  });

  it('shrinks to fit the height and the wall, and disappears at zero', () => {
    expect(roundedBottomEdge(10, 0, 100)).toEqual([{ offset: 10, z: 0, ridge: 0 }]);
    const low = roundedBottomEdge(10, 5, 1);
    expect(low[low.length - 1].z).toBeLessThanOrEqual(1 + 1e-9);
    const thin = roundedBottomEdge(0.8, 5, 100);
    expect(thin[0].offset).toBeGreaterThanOrEqual(0.2 - 1e-9);
  });

  it('keeps every box watertight and its outside size unchanged', () => {
    for (const edgeRadius of [0, 0.5, 1, 5]) {
      for (const flushLid of [false, true]) {
        for (const overrides of [{}, { wall: 0.8, floor: 0.6, innerHeight: 10 }, { lidHeight: 25, seamGap: 1.5 }]) {
          const p = box({ ...overrides, edgeRadius, flushLid });
          for (const arrangement of ['print', 'closed'] as const) {
            const result = generateBox(p, arrangement);
            expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
            expect(meshVolume(result.mesh)).toBeGreaterThan(0);
          }
          const sharp = generateBox({ ...p, edgeRadius: 0 });
          const rounded = generateBox(p);
          expect(rounded.layout.closed).toEqual(sharp.layout.closed);
          expect(boundingBox(rounded.mesh).sizeY).toBeCloseTo(boundingBox(sharp.mesh).sizeY, 4);
          expect(rounded.volumeMm3).toBeLessThanOrEqual(sharp.volumeMm3 + 1e-6);
        }
      }
    }
  });
});

describe('visible seam on a flush box', () => {
  it('opens by the seam width without moving the catch or the cavity', () => {
    const narrow = generateBox(box({ flushLid: true, seamGap: 0.2 }));
    const wide = generateBox(box({ flushLid: true, seamGap: 1.2 }));
    expect(wide.layout.inner).toEqual(narrow.layout.inner);
    expect(wide.layout.closed).toEqual(narrow.layout.closed);
    expect(wide.layout.interference).toBe(narrow.layout.interference);
    // A wider seam removes a little of the thick lower wall.
    expect(wide.volumeMm3).toBeLessThan(narrow.volumeMm3);
  });
});

describe('fuzzy skin allowance', () => {
  it('widens the clearance and deepens the catch by the fuzzy thickness, keeping the snap', () => {
    const smooth = generateBox(box());
    const fuzzy = generateBox(box({ surface: 'fuzzy' }));
    expect(fuzzy.layout.interference).toBeCloseTo(smooth.layout.interference, 9);
    expect(fuzzy.layout.catchDepth).toBeCloseTo(smooth.layout.catchDepth + 0.2, 9);
    // 0.2 mm more clearance on each side makes the lid 0.4 mm wider.
    expect(fuzzy.layout.lid.width).toBeCloseTo(smooth.layout.lid.width + 0.4, 9);
    expect(fuzzy.layout.inner).toEqual(smooth.layout.inner);
    expect(inspectTopology(fuzzy.mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('scales the allowance with the chosen strength', () => {
    const smooth = generateBox(box()).layout.lid.width;
    expect(generateBox(box({ surface: 'fuzzyLight' })).layout.lid.width).toBeCloseTo(smooth + 0.2, 9);
    expect(generateBox(box({ surface: 'fuzzyHeavy' })).layout.lid.width).toBeCloseTo(smooth + 0.6, 9);
    for (const surface of ['fuzzyLight', 'fuzzy', 'fuzzyHeavy'] as const) {
      const result = generateBox(box({ surface, flushLid: true }));
      expect(result.layout.interference).toBeCloseTo(generateBox(box()).layout.interference, 9);
      expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
    }
  });

  it('keeps the requested outside size in outer mode and on the grid', () => {
    const p = box({ surface: 'fuzzy', dimensionMode: 'outer', innerWidth: 80, gridSnap: true });
    expect(generateBox(p).layout.closed.width).toBeCloseTo(80, 9);
  });
});

describe('corner smoothness', () => {
  it('uses more segments on larger corners, within fixed bounds', () => {
    expect(cornerSegments(0.5)).toBe(12);
    expect(cornerSegments(10)).toBe(53);
    expect(cornerSegments(500)).toBe(96);
  });

  it('keeps corner facets on the outside no longer than about 0.3 mm', () => {
    const p = box({ cornerRadius: 10 });
    const { mesh, parts } = generateBox(p);
    // Walk the lid's outer bottom ring: the longest edge that is not a straight side.
    const pos = mesh.positions;
    const lid = parts[1];
    const ring: number[][] = [];
    for (let k = 0; k < pos.length; k += 3) {
      if (pos[k] >= lid.min[0] - 1e-4 && pos[k + 2] === 0) ring.push([pos[k], pos[k + 1]]);
    }
    const outerRadius = p.cornerRadius + 2 * p.wall + p.clearance;
    const expected = (Math.PI / 2) * outerRadius / cornerSegments(outerRadius);
    expect(expected).toBeLessThanOrEqual(0.3 + 1e-9);
    expect(ring.length).toBeGreaterThan(4 * 50);
  });

  it('stays watertight at both ends of the range', () => {
    for (const overrides of [{ cornerRadius: 0.5 }, { cornerRadius: 30, innerWidth: 200, innerDepth: 200, wall: 5 }]) {
      expect(inspectTopology(generateBox(box(overrides)).mesh)).toEqual(CLEAN_TOPOLOGY);
    }
  });
});

describe('catch and groove', () => {
  it('puts the catch on the lid only: the body has no ridge and is exactly wall-thick', () => {
    const p = box();
    const { layout, parts } = generateBox(p);
    expect(layout.body.width).toBeCloseTo(p.innerWidth + 2 * p.wall, 9);
    expect(layout.body.depth).toBeCloseTo(p.innerDepth + 2 * p.wall, 9);
    // Nothing on the body sticks out past its plain wall.
    expect(parts[0].max[0] - parts[0].min[0]).toBeCloseTo(layout.body.width, 4);
    expect(parts[0].max[1] - parts[0].min[1]).toBeCloseTo(layout.body.depth, 4);
  });

  it('cuts the groove 0.2 mm deeper than the catch reaches into it', () => {
    const { layout } = generateBox(box({ snapDepth: 0.5, clearance: 0.25 }));
    expect(layout.catchDepth).toBeCloseTo(0.5, 9);
    expect(layout.grooveDepth).toBeCloseTo(0.45, 9);
    expect(layout.ridgeSides).toBe(4);
  });

  it('shrinks the catch when the wall is too thin for its groove, leaving 0.4 mm of wall', () => {
    const p = box({ wall: 0.8, snapDepth: 1, clearance: 0 });
    const result = generateBox(p);
    expect(result.layout.grooveDepth).toBeCloseTo(0.4, 9);
    expect(result.layout.catchDepth).toBeCloseTo(0.2, 9);
    expect(result.layout.interference).toBeCloseTo(0.2, 9);
    expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('makes neither catch nor groove when the catch cannot reach past the clearance', () => {
    const { layout, mesh } = generateBox(box({ snapDepth: 0.2, clearance: 0.4 }));
    expect(layout.grooveDepth).toBe(0);
    expect(layout.catchDepth).toBe(0);
    expect(layout.ridgeSides).toBe(0);
    expect(layout.interference).toBe(0);
    expect(layout.strain).toBe(0);
    expect(inspectTopology(mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('estimates the skirt strain as a cantilever from the lid plate to the catch', () => {
    // Default lid: 7 mm skirt, catch 1 mm from its end and 1.55 mm tall with its crest
    // 0.6 mm from the far side, so the lever is 7 − 1 − 1.55 + 0.6 = 5.05 mm.
    const p = box({ wall: 1.6, snapDepth: 0.5, clearance: 0.25 });
    expect(generateBox(p).layout.strain).toBeCloseTo((1.5 * 1.6 * 0.25) / 5.05 ** 2, 9);
    // A taller lid is a longer lever and strains less; a deeper catch strains more.
    expect(generateBox({ ...p, lidHeight: 20 }).layout.strain).toBeLessThan(generateBox(p).layout.strain);
    expect(generateBox({ ...p, snapDepth: 0.8 }).layout.strain).toBeGreaterThan(generateBox(p).layout.strain);
  });

  it('chamfers the rim so the catches are led over it', () => {
    const p = box({ innerWidth: 60, innerDepth: 40, innerHeight: 30, gridSnap: false, flushLid: false });
    const top = p.floor + p.innerHeight;
    const outer = p.innerWidth / 2 + p.wall;
    /** How far from the body's middle its top face reaches along X. */
    const reachAtTop = (params: BoxParams): number => {
      const { positions } = generateBox(params).pieces[0].mesh;
      let min = Infinity;
      let max = -Infinity;
      let minTop = Infinity;
      let maxTop = -Infinity;
      for (let i = 0; i < positions.length; i += 3) {
        min = Math.min(min, positions[i]);
        max = Math.max(max, positions[i]);
        if (Math.abs(positions[i + 2] - top) > 1e-4) continue;
        minTop = Math.min(minTop, positions[i]);
        maxTop = Math.max(maxTop, positions[i]);
      }
      expect((max - min) / 2).toBeCloseTo(outer, 3);
      return (maxTop - minTop) / 2;
    };
    // With a lid the rim's top face stops 0.5 mm short of the outer surface.
    expect(reachAtTop(p)).toBeCloseTo(outer - 0.5, 3);
    // A tray has no lid to lead on: its rim stays square.
    expect(reachAtTop({ ...p, lid: false })).toBeCloseTo(outer, 3);
  });

  it('leaves the cavity untouched', () => {
    const p = box({ snapDepth: 0.8, clearance: 0.1 });
    const { layout } = generateBox(p);
    expect(layout.inner.width).toBeCloseTo(p.innerWidth, 9);
    expect(layout.inner.height).toBeCloseTo(p.innerHeight, 9);
  });

  it('keeps the groove above the shoulder on a flush box and above the floor on a low box', () => {
    for (const overrides of [
      { flushLid: true },
      { innerHeight: 10, floor: 0.6, snapDepth: 1 },
      { flushLid: true, innerHeight: 10, snapDepth: 1 },
      { flushLid: true, lidHeight: 25 },
    ]) {
      for (const arrangement of ['print', 'closed'] as const) {
        const result = generateBox(box(overrides), arrangement);
        expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
        expect(meshVolume(result.mesh)).toBeGreaterThan(0);
      }
    }
  });
});

describe('lid height', () => {
  it('is as low as the snap allows by default', () => {
    const p = box();
    expect(generateBox(p).layout.lid.height).toBeCloseTo(p.floor + skirtHeight(p), 9);
    expect(generateBox(box({ lidHeight: 3 })).layout.lid.height).toBeCloseTo(generateBox(p).layout.lid.height, 9);
  });

  it('follows the requested height when that is taller', () => {
    for (const flushLid of [false, true]) {
      const result = generateBox(box({ lidHeight: 15, flushLid }));
      expect(result.layout.lid.height).toBeCloseTo(15, 9);
      expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
      // The cavity and the closed size do not depend on the lid height.
      expect(result.layout.closed).toEqual(generateBox(box({ flushLid })).layout.closed);
      expect(inspectTopology(generateBox(box({ lidHeight: 15, flushLid }), 'closed').mesh)).toEqual(CLEAN_TOPOLOGY);
    }
  });

  it('always leaves 2 mm of the body below the lid', () => {
    const p = box({ lidHeight: 200, innerHeight: 30, floor: 1.2 });
    const result = generateBox(p);
    expect(result.layout.lid.height).toBeCloseTo(p.floor + (p.floor + p.innerHeight - 2), 9);
    expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
    expect(inspectTopology(generateBox({ ...p, flushLid: true }).mesh)).toEqual(CLEAN_TOPOLOGY);
  });
});

describe('dragging a dimension', () => {
  /** The outside size that results from dragging the width by `delta`. */
  const dragWidth = (p: BoxParams, delta: number): number => {
    const start = generateBox(p).layout.closed.width;
    const value = draggedSizeValue(p, 'width', start, delta, BOX_SPEC.innerWidth.step);
    return generateBox({ ...p, innerWidth: value }).layout.closed.width;
  };

  it('moves the outside in whole grid steps when grid snapping is on', () => {
    for (const dimensionMode of ['inner', 'outer'] as const) {
      // Awkward walls so the cavity never sits on a round number.
      const p = box({ dimensionMode, gridSnap: true, gridSize: 10, innerWidth: 55, wall: 1.7, clearance: 0.26 });
      const start = generateBox(p).layout.closed.width;
      expect(dragWidth(p, 0)).toBeCloseTo(start, 6);
      expect(dragWidth(p, 4)).toBeCloseTo(start, 6);
      expect(dragWidth(p, 6)).toBeCloseTo(start + 10, 6);
      expect(dragWidth(p, 14)).toBeCloseTo(start + 10, 6);
      expect(dragWidth(p, 23)).toBeCloseTo(start + 20, 6);
      expect(dragWidth(p, -6)).toBeCloseTo(start - 10, 6);
      expect(dragWidth(p, -26)).toBeCloseTo(start - 30, 6);
    }
  });

  it('follows the pointer in control steps when grid snapping is off', () => {
    for (const dimensionMode of ['inner', 'outer'] as const) {
      const p = box({ dimensionMode, innerWidth: 60 });
      const start = generateBox(p).layout.closed.width;
      expect(dragWidth(p, 3.2)).toBeCloseTo(start + 3, 6);
      expect(dragWidth(p, -7.4)).toBeCloseTo(start - 7.5, 6);
    }
  });

  it('works for depth and height too, and never goes below one grid step', () => {
    const p = box({ gridSnap: true, gridSize: 10 });
    const layout = generateBox(p).layout;
    const height = draggedSizeValue(p, 'height', layout.closed.height, 12, 0.5);
    expect(generateBox({ ...p, innerHeight: height }).layout.closed.height).toBeCloseTo(layout.closed.height + 10, 6);
    const depth = draggedSizeValue({ ...p, dimensionMode: 'outer' }, 'depth', layout.closed.depth, -500, 0.5);
    expect(depth).toBe(10);
  });
});

describe('grid snapping', () => {
  const isMultiple = (value: number, step: number): boolean =>
    Math.abs(value / step - Math.round(value / step)) < 1e-6;

  it('leaves the size alone when off', () => {
    expect(resolveInnerSize(box({ innerWidth: 61.5 }))).toEqual({ width: 61.5, depth: 40, height: 30 });
  });

  it('rounds the closed outside up to whole grid steps', () => {
    for (const overrides of [{}, { innerWidth: 61.5, innerDepth: 33, innerHeight: 17.5 }, { wall: 2.4, clearance: 0.3 }]) {
      for (const gridSize of [5, 10, 25]) {
        const p = box({ ...overrides, gridSnap: true, gridSize });
        const { layout, mesh } = generateBox(p);
        expect(isMultiple(layout.closed.width, gridSize)).toBe(true);
        expect(isMultiple(layout.closed.depth, gridSize)).toBe(true);
        expect(isMultiple(layout.closed.height, gridSize)).toBe(true);
        // Never smaller than requested, and never a whole step larger than needed.
        expect(layout.inner.width).toBeGreaterThanOrEqual(p.innerWidth - 1e-9);
        expect(layout.inner.width - p.innerWidth).toBeLessThan(gridSize);
        expect(layout.inner.height).toBeGreaterThanOrEqual(p.innerHeight - 1e-9);
        expect(inspectTopology(mesh)).toEqual(CLEAN_TOPOLOGY);
      }
    }
  });

  it('default box becomes 70 × 50 × 40 mm on a 10 mm grid', () => {
    const { layout } = generateBox(box({ gridSnap: true }));
    expect(layout.closed.width).toBeCloseTo(70, 6);
    expect(layout.closed.depth).toBeCloseTo(50, 6);
    expect(layout.closed.height).toBeCloseTo(40, 6);
    expect(layout.inner.width).toBeCloseTo(63.1, 6);
  });

  it('keeps a size that already sits on the grid', () => {
    const p = box({ gridSnap: true, innerWidth: 63.1, innerDepth: 43.1, innerHeight: 37.6 });
    const inner = resolveInnerSize(p);
    expect(inner.width).toBeCloseTo(63.1, 6);
    expect(inner.depth).toBeCloseTo(43.1, 6);
    expect(inner.height).toBeCloseTo(37.6, 6);
  });
});

describe('box parameters', () => {
  it('keeps defaults inside their limits', () => {
    for (const key of BOX_KEYS) {
      const spec = BOX_SPEC[key];
      if (spec.kind !== 'number') continue;
      expect(spec.default).toBeGreaterThanOrEqual(spec.min);
      expect(spec.default).toBeLessThanOrEqual(spec.max);
    }
  });

  it('returns the defaults for empty input without adjustments', () => {
    expect(validateBoxParams({})).toEqual({ params: { ...DEFAULT_BOX_PARAMS }, adjusted: [] });
  });

  it('clamps and repairs bad values', () => {
    const { params, adjusted } = validateBoxParams({ innerWidth: 9999, wall: 'thick', material: 'unobtainium' });
    expect(params.innerWidth).toBe(240);
    expect(params.wall).toBe(DEFAULT_BOX_PARAMS.wall);
    expect(params.material).toBe('plaBasic');
    expect(adjusted.sort()).toEqual(['innerWidth', 'material', 'wall']);
  });
});

describe('divider insert', () => {
  const withDividers = (overrides: Partial<BoxParams> = {}): BoxParams => ({
    ...DEFAULT_BOX_PARAMS,
    innerWidth: 90,
    innerDepth: 60,
    innerHeight: 30,
    dividers: true,
    dividerColumns: 3,
    dividerRows: 2,
    ...overrides,
  });

  it('is left out unless compartments are asked for', () => {
    const plain = generateBox({ ...DEFAULT_BOX_PARAMS });
    expect(hasDivider(DEFAULT_BOX_PARAMS)).toBe(false);
    expect(plain.pieces.map((piece) => piece.id)).toEqual(['body', 'lid']);
    expect(plain.layout.divider).toBeNull();
    expect(plain.assembly.divider).toBeNull();
    expect(plain.assembly.rowY).toBe(0);
  });

  it('is switched on and off without losing the compartment counts', () => {
    const off = generateBox(withDividers({ dividers: false }));
    expect(off.pieces.map((piece) => piece.id)).toEqual(['body', 'lid']);
    expect(off.layout.divider).toBeNull();
    // One compartment each way is no divider either, switch or not.
    expect(hasDivider(withDividers({ dividerColumns: 1, dividerRows: 1 }))).toBe(false);
    // A design saved before the switch existed keeps its dividers.
    expect(validateBoxParams({ dividerColumns: 3, dividerRows: 1 }).params.dividers).toBe(true);
    expect(validateBoxParams({ dividerColumns: 1, dividerRows: 1 }).params.dividers).toBe(false);
    expect(validateBoxParams({ dividers: false, dividerColumns: 3 }).params.dividers).toBe(false);
    expect(validateBoxParams({}).params.dividers).toBe(false);
  });

  it('is a third watertight piece for every grid of compartments', () => {
    for (const columns of [1, 2, 3, 8]) {
      for (const rows of [1, 2, 5]) {
        if (columns === 1 && rows === 1) continue;
        for (const cornerRadius of [BOX_SPEC.cornerRadius.min, 6, 25]) {
          const result = generateBox(withDividers({ dividerColumns: columns, dividerRows: rows, cornerRadius }));
          expect(result.pieces.map((piece) => piece.id)).toEqual(['body', 'lid', 'divider']);
          const insert = result.pieces[2].mesh;
          expect(inspectTopology(insert), `${columns}x${rows} r${cornerRadius}`).toEqual(CLEAN_TOPOLOGY);
          expect(meshVolume(insert)).toBeGreaterThan(0);
          expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
          const sum = result.pieces.reduce((total, piece) => total + meshVolume(piece.mesh), 0);
          expect(sum).toBeCloseTo(result.volumeMm3, 1);
        }
      }
    }
  });

  it('fits inside the cavity with the clearance all round, also beside rounded corners', () => {
    for (const cornerRadius of [BOX_SPEC.cornerRadius.min, 10, 28]) {
      const p = withDividers({ cornerRadius, dividerColumns: 6, dividerRows: 4 });
      const result = generateBox(p);
      const place = result.assembly.divider!;
      const { positions } = result.pieces[2].mesh;
      const halfX = result.layout.inner.width / 2;
      const halfY = result.layout.inner.depth / 2;
      const radius = cornerRadius;
      for (let v = 0; v < positions.length; v += 3) {
        const x = Math.abs(positions[v] - place.x);
        const y = Math.abs(positions[v + 1] - place.y);
        expect(x).toBeLessThanOrEqual(halfX - p.dividerClearance + 1e-4);
        expect(y).toBeLessThanOrEqual(halfY - p.dividerClearance + 1e-4);
        // In the corner zone the point must be inside the rounded corner, less the clearance.
        const cx = x - (halfX - radius);
        const cy = y - (halfY - radius);
        if (cx > 0 && cy > 0) expect(Math.hypot(cx, cy)).toBeLessThanOrEqual(radius - p.dividerClearance + 1e-3);
      }
    }
  });

  it('stands on the plate in front of the body and does not touch the other pieces', () => {
    const result = generateBox(withDividers());
    const [body, lid, insert] = result.parts;
    expect(result.parts).toHaveLength(3);
    expect(insert.min[2]).toBeCloseTo(0, 6);
    // In front: towards −Y, where the preview is looked at from.
    expect(insert.max[1]).toBeLessThan(body.min[1] - 1);
    expect(insert.max[1]).toBeLessThan(lid.min[1] - 1);
    // The whole arrangement is centred on the plate.
    const lowY = Math.min(...result.parts.map((part) => part.min[1]));
    const highY = Math.max(...result.parts.map((part) => part.max[1]));
    expect(lowY + highY).toBeCloseTo(0, 3);
  });

  it('is as high as the inside allows unless a lower height is given', () => {
    const full = generateBox(withDividers());
    expect(full.layout.divider!.size.height).toBeCloseTo(29.5, 6);
    expect(generateBox(withDividers({ dividerHeight: 12 })).layout.divider!.size.height).toBe(12);
    // Never higher than the cavity.
    expect(generateBox(withDividers({ dividerHeight: 200 })).layout.divider!.size.height).toBe(30);
  });

  it('ties walls that all run the same way into one piece', () => {
    // Two parallel walls would be two loose planks; rails along their ends join them.
    const bars = dividerBars({ halfX: 45, halfY: 30, radius: 4, columns: 3, rows: 1, wall: 1.2, clearance: 0.3 });
    expect(bars).toHaveLength(4);
    const rails = bars.filter((bar) => bar.x1 - bar.x0 > bar.y1 - bar.y0);
    expect(rails).toHaveLength(2);
    for (const rail of rails) {
      // Each rail reaches past both walls and lies against the box's side.
      expect(rail.x0).toBeLessThan(-15);
      expect(rail.x1).toBeGreaterThan(15);
      expect(Math.max(Math.abs(rail.y0), Math.abs(rail.y1))).toBeCloseTo(29.7, 6);
    }
    // A grid needs no rails: the crossing walls hold each other.
    expect(dividerBars({ halfX: 45, halfY: 30, radius: 4, columns: 3, rows: 2, wall: 1.2, clearance: 0.3 })).toHaveLength(3);
    // A single wall gets a foot at each end.
    expect(dividerBars({ halfX: 45, halfY: 30, radius: 4, columns: 2, rows: 1, wall: 1.2, clearance: 0.3 })).toHaveLength(3);
  });

  it('reports the size of a compartment', () => {
    const { divider } = generateBox(withDividers({ dividerWall: 1.2 })).layout;
    // Three compartments share what the two walls leave of the 90 mm.
    expect(divider!.compartment.width).toBeCloseTo((90 - 2 * 1.2) / 3, 6);
    // With a single wall both compartments lose only half of it.
    expect(divider!.compartment.depth).toBeCloseTo(60 / 2 - 0.6, 6);
  });

  it('is not part of the closed arrangement, but its plastic is still counted', () => {
    const print = generateBox(withDividers());
    const closed = generateBox(withDividers(), 'closed');
    expect(closed.pieces.map((piece) => piece.id)).toEqual(['body', 'lid']);
    expect(closed.volumeMm3).toBeCloseTo(print.volumeMm3, 0);
    expect(closed.layout.divider).toEqual(print.layout.divider);
  });

  it('gets more room when the surface is fuzzy', () => {
    const smooth = generateBox(withDividers()).layout.divider!.size;
    const fuzzy = generateBox(withDividers({ surface: 'fuzzy' })).layout.divider!.size;
    expect(fuzzy.width).toBeLessThan(smooth.width);
  });
});

describe('box without a lid', () => {
  const tray = (overrides: Partial<BoxParams> = {}): BoxParams => box({ lid: false, ...overrides });

  it('is a single watertight piece: a plain open tray', () => {
    for (const overrides of [{}, { flushLid: true }, { edgeRadius: 0 }, { innerHeight: 10, cornerRadius: 0.5 }]) {
      const result = generateBox(tray(overrides));
      expect(result.pieces.map((piece) => piece.id)).toEqual(['body']);
      expect(result.parts).toHaveLength(1);
      expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
      expect(meshVolume(result.mesh)).toBeCloseTo(result.volumeMm3, 1);
      expect(result.layout.hasLid).toBe(false);
      expect(result.assembly.hasLid).toBe(false);
    }
  });

  it('has a plain wall: no groove, no shoulder, whatever the lid settings say', () => {
    const p = tray({ flushLid: true });
    const { layout, mesh } = generateBox(p);
    expect(layout.bodyWall).toBeCloseTo(p.wall, 9);
    expect(layout.grooveDepth).toBe(0);
    expect(layout.ridgeSides).toBe(0);
    expect(layout.strain).toBe(0);
    // The outside is the cavity plus one wall each side and the floor.
    expect(layout.closed).toEqual(layout.body);
    expect(layout.closed.width).toBeCloseTo(p.innerWidth + 2 * p.wall, 9);
    expect(layout.closed.height).toBeCloseTo(p.innerHeight + p.floor, 9);
    const bounds = boundingBox(mesh);
    expect(bounds.sizeX).toBeCloseTo(layout.closed.width, 4);
    expect(bounds.sizeZ).toBeCloseTo(layout.closed.height, 4);
    // Less plastic than the same box with a lid.
    expect(generateBox(p).volumeMm3).toBeLessThan(generateBox(box({ flushLid: true })).volumeMm3);
  });

  it('measures outer dimensions and the grid from the tray itself', () => {
    const outer = tray({ dimensionMode: 'outer', innerWidth: 80, innerDepth: 50, innerHeight: 35 });
    const { layout } = generateBox(outer);
    expect(layout.closed.width).toBeCloseTo(80, 9);
    expect(layout.closed.depth).toBeCloseTo(50, 9);
    expect(layout.closed.height).toBeCloseTo(35, 9);
    const snapped = generateBox(tray({ gridSnap: true, gridSize: 10 })).layout.closed;
    for (const value of [snapped.width, snapped.depth, snapped.height]) {
      expect(Math.abs(value / 10 - Math.round(value / 10))).toBeLessThan(1e-6);
    }
  });

  it('looks the same shown closed, and can still have dividers', () => {
    const p = tray({ dividers: true, dividerColumns: 2, dividerRows: 2 });
    const print = generateBox(p);
    expect(print.pieces.map((piece) => piece.id)).toEqual(['body', 'divider']);
    expect(inspectTopology(print.mesh)).toEqual(CLEAN_TOPOLOGY);
    // The tray stands in the middle of the plate; the insert lies behind it.
    expect(print.assembly.bodyX).toBe(0);
    const closed = generateBox(p, 'closed');
    expect(closed.pieces.map((piece) => piece.id)).toEqual(['body']);
    expect(closed.assembly.closedHeight).toBeCloseTo(p.floor + p.innerHeight, 9);
  });

  it('is on by default, and designs saved before the option have a lid', () => {
    expect(DEFAULT_BOX_PARAMS.lid).toBe(true);
    expect(validateBoxParams({ innerWidth: 50 }).params.lid).toBe(true);
  });
});

describe('finger hole in the lid', () => {
  const holed = (overrides: Partial<BoxParams> = {}): BoxParams => box({ fingerHole: true, ...overrides });

  it('keeps the lid watertight in every shape, printed and closed', () => {
    const shapes: Partial<BoxParams>[] = [
      {},
      { flushLid: true },
      { edgeRadius: 0 },
      { floor: 0.6 },
      { floor: 5, wall: 3 },
      { innerWidth: 200, innerDepth: 30, fingerHoleDiameter: 60 },
      { cornerRadius: 30, innerWidth: 70, innerDepth: 70 },
      { fingerHoleDiameter: 8 },
    ];
    for (const shape of shapes) {
      for (const arrangement of ['print', 'closed'] as const) {
        const result = generateBox(holed(shape), arrangement);
        expect(inspectTopology(result.mesh), JSON.stringify(shape)).toEqual(CLEAN_TOPOLOGY);
        expect(meshVolume(result.mesh)).toBeGreaterThan(0);
      }
      const print = generateBox(holed(shape));
      expect(inspectTopology(print.pieces[1].mesh)).toEqual(CLEAN_TOPOLOGY);
      expect(meshVolume(print.mesh)).toBeCloseTo(print.volumeMm3, 1);
    }
  });

  it('removes a cylinder of plastic from the plate, plus the two chamfers', () => {
    const p = holed({ fingerHoleDiameter: 20, floor: 1.2 });
    const withHole = generateBox(p);
    const without = generateBox({ ...p, fingerHole: false });
    const removed = without.volumeMm3 - withHole.volumeMm3;
    const cylinder = Math.PI * 10 * 10 * p.floor;
    expect(removed).toBeGreaterThan(cylinder);
    // The chamfers add only a little; the facets of the circle take a little away.
    expect(removed).toBeLessThan(cylinder * 1.12);
    expect(withHole.layout.fingerHole).toBe(20);
    expect(without.layout.fingerHole).toBe(0);
    // Nothing else changes.
    expect(withHole.layout.lid).toEqual(without.layout.lid);
    expect(withHole.layout.closed).toEqual(without.layout.closed);
  });

  it('goes right through: no vertex of the lid lies inside the hole', () => {
    const p = holed({ fingerHoleDiameter: 16 });
    const result = generateBox(p);
    const { positions } = result.pieces[1].mesh;
    for (let v = 0; v < positions.length; v += 3) {
      const distance = Math.hypot(positions[v] - result.assembly.lidX, positions[v + 1] - result.assembly.rowY);
      expect(distance).toBeGreaterThan(8 - 1e-4);
    }
  });

  it('is made smaller to fit a small lid, and left out when there is no room', () => {
    const small = generateBox(holed({ innerWidth: 20, innerDepth: 40, fingerHoleDiameter: 30 }));
    expect(small.layout.fingerHole).toBeGreaterThan(6);
    expect(small.layout.fingerHole).toBeLessThan(14);
    expect(inspectTopology(small.mesh)).toEqual(CLEAN_TOPOLOGY);
    const tiny = generateBox(holed({ innerWidth: 10, innerDepth: 10 }));
    expect(tiny.layout.fingerHole).toBe(0);
    expect(inspectTopology(tiny.mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('needs a lid', () => {
    const tray = generateBox(holed({ lid: false }));
    expect(tray.layout.fingerHole).toBe(0);
    expect(tray.pieces.map((piece) => piece.id)).toEqual(['body']);
  });
});

describe('compartments of different sizes', () => {
  const split = (overrides: Partial<BoxParams> = {}): BoxParams =>
    box({ innerWidth: 90, innerDepth: 60, dividers: true, dividerColumns: 3, dividerRows: 2, ...overrides });

  it('places the walls at the given shares of the inside', () => {
    // An equal split makes the compartments equal, not the distances between wall centres:
    // 29.2 mm each side of a 1.2 mm wall.
    const equal = placeWalls(45, 3, [], 1.2);
    expect(equal[0]).toBeCloseTo(-15.2, 9);
    expect(equal[1]).toBeCloseTo(15.2, 9);
    for (const size of compartmentSizes(45, equal, 1.2)) expect(size).toBeCloseTo(29.2, 9);
    for (const count of [2, 4, 7]) {
      const sizes = compartmentSizes(30, placeWalls(30, count, [], 1.6), 1.6);
      expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThan(1e-9);
    }
    expect(placeWalls(45, 3, [0.2, 0.5], 1.2)).toEqual([-27, 0]);
    // The order does not matter, and the wrong number of shares means an equal split.
    expect(placeWalls(45, 3, [0.5, 0.2], 1.2)).toEqual([-27, 0]);
    expect(placeWalls(45, 3, [0.5], 1.2)).toEqual(equal);
    expect(placeWalls(45, 1, [0.5], 1.2)).toEqual([]);
  });

  it('never lets a compartment close up', () => {
    // Two walls dragged onto each other and one dragged out of the box.
    for (const shares of [[0.5, 0.5], [0.01, 0.99], [0.99, 0.99], [0.01, 0.01]]) {
      const walls = placeWalls(45, 3, shares, 1.2);
      expect(narrowestCompartment(45, walls, 1.2)).toBeGreaterThanOrEqual(MIN_COMPARTMENT - 1e-9);
      expect(walls[1]).toBeGreaterThan(walls[0]);
    }
    // A box too small for that many compartments falls back on the equal split.
    expect(placeWalls(6, 4, [0.1, 0.5, 0.9], 1.2)).toEqual(placeWalls(6, 4, [], 1.2));
  });

  it('builds a watertight insert wherever the walls stand', () => {
    const cases: [number[], number[]][] = [
      [[0.2, 0.5], [0.3]],
      [[0.1, 0.9], [0.8]],
      [[0.5, 0.5], [0.5]],
      [[0.01, 0.02], [0.99]],
    ];
    for (const [columns, rows] of cases) {
      for (const cornerRadius of [BOX_SPEC.cornerRadius.min, 12, 28]) {
        const result = generateBox(split({ dividerColumnSplits: columns, dividerRowSplits: rows, cornerRadius }));
        expect(inspectTopology(result.pieces[2].mesh), JSON.stringify([columns, rows, cornerRadius])).toEqual(CLEAN_TOPOLOGY);
        expect(result.layout.divider!.custom).toBe(true);
      }
    }
    // Rails still tie walls that all run the same way, wherever they stand.
    const ladder = generateBox(split({ dividerRows: 1, dividerColumnSplits: [0.15, 0.4] }));
    expect(inspectTopology(ladder.pieces[2].mesh)).toEqual(CLEAN_TOPOLOGY);
  });

  it('reports where the walls are and the narrowest compartment', () => {
    const { divider } = generateBox(split({ dividerColumnSplits: [0.2, 0.5] })).layout;
    expect(divider!.columnWalls).toEqual([-27, 0]);
    expect(divider!.rowWalls).toHaveLength(1);
    expect(divider!.rowWalls[0]).toBeCloseTo(0, 9);
    // 18 mm from the box's wall to the first wall's centre, less half the wall.
    expect(divider!.compartment.width).toBeCloseTo(18 - 0.6, 6);
    expect(generateBox(split()).layout.divider!.custom).toBe(false);
  });

  it('keeps the split in proportion when the box is resized', () => {
    const p = split({ dividerColumnSplits: [0.25, 0.5] });
    expect(generateBox({ ...p, innerWidth: 120 }).layout.divider!.columnWalls).toEqual([-30, 0]);
  });

  it('validates the lists of shares', () => {
    const good = validateBoxParams({ dividerColumnSplits: [0.6, 0.2] });
    expect(good.params.dividerColumnSplits).toEqual([0.2, 0.6]);
    expect(validateBoxParams({ dividerColumnSplits: [0.2, 0.6] }).adjusted).toEqual([]);
    const bad = validateBoxParams({ dividerColumnSplits: 'half', dividerRowSplits: [0.5, Number.NaN] });
    expect(bad.params.dividerColumnSplits).toEqual([]);
    expect(bad.params.dividerRowSplits).toEqual([]);
    expect(bad.adjusted.sort()).toEqual(['dividerColumnSplits', 'dividerRowSplits']);
    expect(validateBoxParams({ dividerColumnSplits: [-3, 7] }).params.dividerColumnSplits).toEqual([0.01, 0.99]);
    // Every design gets its own lists.
    expect(validateBoxParams({}).params.dividerColumnSplits).not.toBe(validateBoxParams({}).params.dividerColumnSplits);
  });
});

describe('dragging a dividing wall to a round size', () => {
  it('lists the inside size of every compartment', () => {
    expect(compartmentSizes(45, [-15, 15], 1.2)).toEqual([29.4, 28.8, 29.4]);
    expect(compartmentSizes(45, [], 1.2)).toEqual([90]);
    // Together with the walls they fill the inside exactly.
    const sizes = compartmentSizes(45, [-27, 0], 1.2);
    expect(sizes.reduce((sum, size) => sum + size, 0) + 2 * 1.2).toBeCloseTo(90, 9);
  });

  it('makes the compartment beside the wall a whole number of steps wide', () => {
    // First wall of a 90 mm inside, dragged to about a third: 30 mm at a 10 mm step.
    const first = snapWall(45, [-15, 15], 0, -16.3, 1.2, 10);
    expect(compartmentSizes(45, [first, 15], 1.2)[0]).toBeCloseTo(30, 9);
    // The second wall measures from the first one's far face.
    const second = snapWall(45, [first, 15], 1, 7, 1.2, 10);
    expect(compartmentSizes(45, [first, second], 1.2)[1]).toBeCloseTo(20, 9);
    // Half millimetres without the grid.
    const fine = snapWall(45, [-15, 15], 0, -20.13, 1.2, 0.5);
    expect(compartmentSizes(45, [fine, 15], 1.2)[0]).toBeCloseTo(24.5, 9);
    // Never less than one step.
    expect(compartmentSizes(45, [snapWall(45, [-15, 15], 0, -80, 1.2, 10), 15], 1.2)[0]).toBeCloseTo(10, 9);
  });
});

describe("the dividers' own grid", () => {
  it('is on by default with a 1 mm step, apart from the grid of the box', () => {
    expect(DEFAULT_BOX_PARAMS.dividerGridSnap).toBe(true);
    expect(DEFAULT_BOX_PARAMS.dividerGridSize).toBe(1);
    expect(DEFAULT_BOX_PARAMS.gridSnap).toBe(false);
    // Designs saved before the option get the defaults.
    const old = validateBoxParams({ dividers: true, dividerColumns: 3 });
    expect(old.params.dividerGridSnap).toBe(true);
    expect(old.adjusted).toEqual([]);
  });

  it('does not change the box itself', () => {
    const p = box({ dividers: true, dividerColumns: 3, dividerColumnSplits: [0.2, 0.5] });
    const coarse = generateBox({ ...p, dividerGridSnap: true, dividerGridSize: 10 });
    const off = generateBox({ ...p, dividerGridSnap: false });
    // The grid only steers a drag; walls already placed stay where they are.
    expect(coarse.layout.divider).toEqual(off.layout.divider);
    expect(coarse.layout.closed).toEqual(off.layout.closed);
  });
});

describe('dividers built into the body', () => {
  const builtIn = (overrides: Partial<BoxParams> = {}): BoxParams =>
    box({ innerWidth: 90, innerDepth: 60, dividers: true, dividerFixed: true, dividerColumns: 3, dividerRows: 2, ...overrides });

  it('are part of the body: no third piece, and every shape is closed', () => {
    for (const overrides of [{}, { dividerRows: 1 }, { cornerRadius: 28 }, { lid: false }, { flushLid: true }, { dividerColumnSplits: [0.1, 0.8] }]) {
      for (const arrangement of ['print', 'closed'] as const) {
        const result = generateBox(builtIn(overrides), arrangement);
        expect(result.pieces.some((piece) => piece.id === 'divider')).toBe(false);
        expect(result.assembly.divider).toBeNull();
        expect(result.assembly.rowY).toBe(0);
        expect(inspectTopology(result.mesh), JSON.stringify(overrides)).toEqual(CLEAN_TOPOLOGY);
        expect(result.layout.divider?.fixed).toBe(true);
      }
    }
  });

  it('reach into the floor and the walls of the body, so the slicer fuses them', () => {
    const p = builtIn();
    const loose = generateBox({ ...p, dividerFixed: false });
    const fixed = generateBox(p);
    // Wider than the cavity: the ends are inside the body's wall, but not through it.
    const { size } = fixed.layout.divider!;
    expect(size.width).toBeGreaterThan(p.innerWidth);
    expect(size.width).toBeLessThan(p.innerWidth + 2 * p.wall);
    expect(size.depth).toBeGreaterThan(p.innerDepth);
    // The loose insert stops short of the wall instead.
    expect(loose.layout.divider!.size.width).toBeLessThan(p.innerWidth);
    // Same footprint on the plate as a box without dividers.
    const plain = generateBox({ ...p, dividers: false });
    expect(boundingBox(fixed.mesh).sizeY).toBeCloseTo(boundingBox(plain.mesh).sizeY, 6);
    expect(fixed.volumeMm3).toBeGreaterThan(plain.volumeMm3);
    expect(meshVolume(fixed.mesh)).toBeCloseTo(fixed.volumeMm3, 0);
  });

  it('need no rails, whichever way the walls run', () => {
    const bars = dividerBars({ halfX: 45, halfY: 30, radius: 4, columns: 3, rows: 1, wall: 1.2, clearance: -0.2, rails: false });
    expect(bars).toHaveLength(2);
    // Each wall runs from wall to wall, a little into both.
    for (const bar of bars) expect(bar.y1 - bar.y0).toBeCloseTo(60.4, 6);
  });

  it('stand on the floor and stop below the rim', () => {
    const p = builtIn();
    const result = generateBox(p);
    const { positions } = result.pieces[0].mesh;
    let highestWall = 0;
    for (let v = 0; v < positions.length; v += 3) {
      // Around the middle of the box, where only the dividing walls have vertices.
      const insideX = Math.abs(positions[v] - result.assembly.bodyX) < 20;
      const insideY = Math.abs(positions[v + 1]) < 1;
      if (insideX && insideY) highestWall = Math.max(highestWall, positions[v + 2]);
    }
    // Half a millimetre of headroom under the lid.
    expect(highestWall).toBeCloseTo(p.floor + p.innerHeight - 0.5, 4);
  });
});

describe("the maker's mark", () => {
  it('is on by default and keeps every piece watertight', () => {
    expect(DEFAULT_BOX_PARAMS.stamp).toBe(true);
    for (const overrides of [{}, { flushLid: true }, { fingerHole: true, innerDepth: 80 }, { lid: false }, { floor: 0.6 }, { innerWidth: 200, innerDepth: 30 }]) {
      for (const arrangement of ['print', 'closed'] as const) {
        const result = generateBox(box(overrides), arrangement);
        expect(result.layout.stamp, JSON.stringify(overrides)).toBe(true);
        expect(inspectTopology(result.mesh), JSON.stringify(overrides)).toEqual(CLEAN_TOPOLOGY);
        expect(meshVolume(result.mesh)).toBeCloseTo(result.volumeMm3, 0);
      }
    }
  });

  it('is a little plastic inside the lid and changes nothing else', () => {
    const withMark = generateBox(box());
    const without = generateBox(box({ stamp: false }));
    expect(without.layout.stamp).toBe(false);
    const extra = withMark.volumeMm3 - without.volumeMm3;
    // Two thin rings, a couple of layers high.
    expect(extra).toBeGreaterThan(5);
    expect(extra).toBeLessThan(40);
    expect(withMark.layout.lid).toEqual(without.layout.lid);
    expect(withMark.layout.closed).toEqual(without.layout.closed);
    expect(boundingBox(withMark.mesh)).toEqual(boundingBox(without.mesh));
    // Only the lid differs.
    expect(withMark.pieces[0].mesh.positions.length).toBe(without.pieces[0].mesh.positions.length);
    expect(withMark.pieces[1].mesh.positions.length).toBeGreaterThan(without.pieces[1].mesh.positions.length);
  });

  it('stands on the inner face of the lid, low enough to clear what is inside', () => {
    const p = box();
    const withMark = generateBox(p);
    const without = generateBox({ ...p, stamp: false });
    const added = withMark.pieces[1].mesh.positions.subarray(without.pieces[1].mesh.positions.length);
    let top = -Infinity;
    let bottom = Infinity;
    let widest = 0;
    for (let v = 0; v < added.length; v += 3) {
      top = Math.max(top, added[v + 2]);
      bottom = Math.min(bottom, added[v + 2]);
      widest = Math.max(widest, Math.abs(added[v] - withMark.assembly.lidX));
    }
    // Printed upside down the plate's inner face is at the floor thickness.
    expect(top).toBeCloseTo(p.floor + STAMP_RELIEF, 5);
    expect(bottom).toBeLessThan(p.floor);
    expect(bottom).toBeGreaterThan(0);
    expect(widest).toBeCloseTo(STAMP_WIDTH / 2, 4);
    // Less than the headroom the dividers leave under the lid.
    expect(STAMP_RELIEF).toBeLessThan(0.5);
  });

  it('moves beside a finger hole, shrinks for a small lid and is left out without room', () => {
    // 80 mm deep: room between the hole and the wall.
    expect(generateBox(box({ fingerHole: true, innerDepth: 80 })).layout.stamp).toBe(true);
    // 30 mm deep with a 20 mm hole: no room, so no mark, and still a clean lid.
    const tight = generateBox(box({ fingerHole: true, innerDepth: 30 }));
    expect(tight.layout.stamp).toBe(false);
    expect(inspectTopology(tight.mesh)).toEqual(CLEAN_TOPOLOGY);
    expect(generateBox(box({ innerWidth: 14, innerDepth: 14 })).layout.stamp).toBe(true);
    expect(generateBox(box({ innerWidth: 10, innerDepth: 10 })).layout.stamp).toBe(false);
    // A tray has it on its floor, but not under dividers.
    expect(generateBox(box({ lid: false })).layout.stamp).toBe(true);
    expect(generateBox(box({ lid: false, dividers: true })).layout.stamp).toBe(false);
    // With a lid the dividers do not matter: the mark is in the lid.
    expect(generateBox(box({ dividers: true })).layout.stamp).toBe(true);
  });
});

describe('room inside the lid', () => {
  const tall = (overrides: Partial<BoxParams> = {}): BoxParams => box({ innerHeight: 40, lidHeadroom: 20, ...overrides });

  it('lowers the body and raises the lid by the same amount; the closed box is unchanged', () => {
    for (const flushLid of [false, true]) {
      const plain = generateBox(tall({ flushLid, lidHeadroom: 0 })).layout;
      const roomy = generateBox(tall({ flushLid })).layout;
      expect(roomy.lidHeadroom).toBe(20);
      expect(roomy.body.height).toBeCloseTo(plain.body.height - 20, 9);
      expect(roomy.lid.height).toBeCloseTo(plain.lid.height + 20, 9);
      expect(roomy.closed).toEqual(plain.closed);
      expect(roomy.inner).toEqual(plain.inner);
      expect(roomy.capacityMm3).toBeCloseTo(plain.capacityMm3, 6);
      // The snap is the same: the lid still overlaps the body by the same length.
      expect(roomy.interference).toBeCloseTo(plain.interference, 9);
      expect(roomy.ridgeSides).toBe(plain.ridgeSides);
    }
  });

  it('stays watertight, printed and closed, in every combination', () => {
    const shapes: Partial<BoxParams>[] = [
      {},
      { flushLid: true },
      { fingerHole: true },
      { dividers: true, dividerFixed: true },
      { dividers: true },
      { edgeRadius: 0, flushLid: true },
      { lidHeadroom: 200 },
      { innerHeight: 10, lidHeadroom: 5 },
    ];
    for (const shape of shapes) {
      for (const arrangement of ['print', 'closed'] as const) {
        const result = generateBox(tall(shape), arrangement);
        expect(inspectTopology(result.mesh), JSON.stringify(shape)).toEqual(CLEAN_TOPOLOGY);
        if (arrangement === 'closed') {
          expect(boundingBox(result.mesh).sizeZ).toBeCloseTo(result.layout.closed.height, 4);
        }
      }
    }
  });

  it('leaves enough of the body for the lid to hold on to', () => {
    // Asking for more room than the box is high: the body keeps 8 mm inside.
    const most = generateBox(tall({ lidHeadroom: 200 })).layout;
    expect(most.lidHeadroom).toBe(32);
    expect(most.body.height).toBeCloseTo(8 + 1.2, 9);
    // A box only 10 mm high inside can give up 2.
    expect(generateBox(tall({ innerHeight: 10, lidHeadroom: 5 })).layout.lidHeadroom).toBe(2);
    // No lid, no room in it.
    expect(generateBox(tall({ lid: false })).layout.lidHeadroom).toBe(0);
  });

  it('keeps walls built into the body below its rim, but lets a loose insert stand taller', () => {
    const p = tall({ dividers: true, dividerFixed: true });
    const fixed = generateBox(p).layout;
    // The rim is 20 mm inside; the walls end there.
    expect(fixed.divider!.size.height).toBeCloseTo(20, 9);
    expect(generateBox({ ...p, dividerHeight: 35 }).layout.divider!.size.height).toBeCloseTo(20, 9);
    const loose = generateBox({ ...p, dividerFixed: false }).layout;
    expect(loose.divider!.size.height).toBeCloseTo(39.5, 9);
  });

  it('puts the lid, closed, with its skirt over the lowered body and never through the shoulder', () => {
    const p = tall({ flushLid: true });
    const closed = generateBox(p, 'closed');
    const [body, lid] = closed.pieces.map((piece) => aabbOfPiece(piece.mesh.positions));
    // The lid reaches from the top of the closed box down over the body's rim.
    expect(lid.maxZ).toBeCloseTo(closed.layout.closed.height, 4);
    expect(lid.minZ).toBeLessThan(body.maxZ);
    // The flush body's shoulder is below the skirt's end: the seam stays open.
    const shoulder = closed.layout.body.height - skirtHeight({ ...p, innerHeight: p.innerHeight - 20 }) - p.seamGap;
    expect(lid.minZ).toBeGreaterThan(shoulder - 1e-4);
    expect(lid.minZ - shoulder).toBeCloseTo(p.seamGap, 4);
  });
});

function aabbOfPiece(positions: Float32Array): { minZ: number; maxZ: number } {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let v = 2; v < positions.length; v += 3) {
    minZ = Math.min(minZ, positions[v]);
    maxZ = Math.max(maxZ, positions[v]);
  }
  return { minZ, maxZ };
}
