// Snap-fit box: a body and a lid that slips over the body's rim.
//
// Both parts are built the same way: a profile in (offset, z) is swept around a
// rounded rectangle. Every profile point becomes one ring of vertices, consecutive
// rings are joined by quads, and the first and last ring are closed with a fan.
// That always yields a watertight solid without any boolean operations.
//
// The snap follows a layout that is known to work on printed boxes: the lid's
// skirt carries a catch (a low ridge with 45° faces) near its free end, and the
// body's wall has a groove all the way round that the catch drops into. Pushing the
// lid on, the catch rides over the plain wall above the groove and bends the skirt
// outward by (catch depth − clearance); that is the click. Catches cover only the
// middle of each straight side, because corners are too stiff to flex. Everything
// slopes at 45°, so both parts print without supports. The lid is printed upside
// down (top face on the bed).

import { aabbOf, type Aabb } from '../geometry/analysis';
import type { IndexRange, MeshData } from '../geometry/mesh';
import { fuzzySkin } from '../printer/quality';
import { barsArea, barsSize, dividerBars, extrudeBars, narrowestCompartment, placeWalls } from './divider';
import type { BoxParams } from './params';
import { engravedFace, type EngraveShape } from './engrave';
import { infinityStamp, stampHalfSize, stampScale } from './stamp';
import { CAP_HEIGHT, outlineText, placeText, textReach, textSize } from './text';

/** Fewest and most segments per corner arc. */
const MIN_CORNER_SEGMENTS = 12;
const MAX_CORNER_SEGMENTS = 96;
/** Longest straight facet allowed on a corner, mm. Short enough to print as a smooth curve. */
const MAX_CORNER_FACET = 0.3;

/** Segments for a quarter circle of the given radius. */
export function cornerSegments(radius: number): number {
  const wanted = Math.ceil(((Math.PI / 2) * radius) / MAX_CORNER_FACET);
  return Math.min(MAX_CORNER_SEGMENTS, Math.max(MIN_CORNER_SEGMENTS, wanted));
}
/** Extra vertices along each straight side, used to shape the snap ridge. */
const SIDE_POINTS = 4;

/** Height of the flat crest of the catch. */
const RIDGE_FLAT = 0.2;
/** Distance from the skirt's free end to the catch. */
const SKIRT_MARGIN = 1;
/**
 * Shortest skirt. The catch sits near the skirt's end, so the skirt is the lever
 * that bends; a short one would be too stiff to snap.
 */
const MIN_SKIRT = 7;
/** Largest chamfer on the edges that meet at the seam. */
const MAX_SEAM_CHAMFER = 0.4;
/** Skirt thickness left at its chamfered end. */
const MIN_SKIRT_END = 0.6;
/** Segments in a rounded bottom edge. */
const EDGE_SEGMENTS = 6;
/** Gap between body and lid on the build plate. */
const PART_GAP = 6;
/** How much deeper the groove is than the catch reaches into it. */
const GROOVE_EXTRA_DEPTH = 0.2;
/** Room in the groove below the catch (towards the skirt's free end). */
const GROOVE_MARGIN = 0.2;
/**
 * Room in the groove above the catch, where the catch's holding face meets the
 * groove's. None: the lid can then lift only by the clearance between the two 45°
 * faces before they bear on each other, and a real print, whose surfaces come out
 * a little fat, closes most of that. The faces then hold the lid down on the rim
 * and centre it, so it does not rattle. (A test print with 0.2 mm here had about
 * 0.1 mm of play both ways.)
 */
const GROOVE_HOLD_MARGIN = 0;
/**
 * The catch's leading face, the one that meets the body's rim when the lid is
 * pushed on, rises this many times its depth: about 30° from the wall instead of
 * 45°, so the lid goes on with less force than it takes to pull it off. The face
 * points up when the lid is printed, so the gentler angle needs no support.
 */
const CATCH_LEAD_SLOPE = 1.7;
/**
 * Chamfer on the outer edge of the body's rim, which leads the catches over it:
 * how far into the wall it goes, how many times that it is tall, and the flat
 * rim it must leave for the lid to rest on.
 */
const RIM_CHAMFER = 0.5;
const RIM_CHAMFER_SLOPE = 1.7;
const MIN_RIM_FLAT = 0.8;
/** Wall left behind the groove at its deepest point. */
const MIN_GROOVE_WALL = 0.4;
/** Smallest useful reach of the catch past the clearance. */
const MIN_CATCH_REACH = 0.02;
/** Share of each straight side, at either end, that carries no catch. */
const CATCH_END_SHARE = 0.3;
/** Height of the body that always stays visible below the lid's skirt. */
const MIN_BODY_BELOW_LID = 2;
/** Sides shorter than this get no ridge. */
const MIN_RIDGE_LENGTH = 4;
/** Smallest corner radius, mm, whose arc can carry a catch when no straight side can. */
const MIN_ARC_CATCH_RADIUS = 15;

export interface BoxSize {
  width: number;
  depth: number;
  height: number;
}

/**
 * Clearance and catch depth as built. Fuzzy skin lets the slicer push the outer
 * wall outward by up to its thickness, including on the neck under the lid, so
 * both grow by that much: the fit and the snap stay as designed.
 */
export function effectiveSnap(p: BoxParams): { clearance: number; snapDepth: number } {
  const extra = fuzzySkin(p.surface)?.thickness ?? 0;
  return { clearance: p.clearance + extra, snapDepth: p.snapDepth + extra };
}

/** How much larger the closed box is than its cavity, per axis. */
export function boxOverhead(p: BoxParams): BoxSize {
  // Without a lid the outside is just the body: one wall each side and the floor.
  if (!p.lid) return { width: 2 * p.wall, depth: 2 * p.wall, height: p.floor };
  const side = 2 * (2 * p.wall + effectiveSnap(p).clearance);
  return { width: side, depth: side, height: 2 * p.floor };
}

/** Smallest cavity that can be built; the height leaves room for the lid's skirt. */
const MIN_INNER: BoxSize = { width: 5, depth: 5, height: 10 };

/**
 * The cavity size actually built.
 *
 * - In 'inner' mode the three size parameters are the cavity; in 'outer' mode they
 *   are the outside of the closed box and the cavity is what the walls leave.
 * - With grid snapping on, the outside is rounded up to a whole number of grid
 *   steps, so boxes of different sizes line up next to and on top of each other.
 * - The cavity never goes below a buildable minimum, so a small outside size with
 *   thick walls yields a box larger than asked instead of a broken one.
 */
export function resolveInnerSize(p: BoxParams): BoxSize {
  const extra = boxOverhead(p);
  const resolve = (value: number, over: number, min: number): number => {
    // Plain inner dimensions pass straight through, without rounding noise.
    if (p.dimensionMode !== 'outer' && !p.gridSnap) return Math.max(min, value);
    let outer = p.dimensionMode === 'outer' ? value : value + over;
    if (p.gridSnap) outer = Math.ceil(outer / p.gridSize - 1e-9) * p.gridSize;
    return Math.max(min, outer - over);
  };
  return {
    width: resolve(p.innerWidth, extra.width, MIN_INNER.width),
    depth: resolve(p.innerDepth, extra.depth, MIN_INNER.depth),
    height: resolve(p.innerHeight, extra.height, MIN_INNER.height),
  };
}

/**
 * The size parameter for one axis after the user drags that dimension in the
 * preview. The drag acts on the outside of the closed box, starting at
 * `startOuter` and moving by `deltaMm`.
 *
 * With grid snapping on, the outside follows the pointer in whole grid steps;
 * otherwise the value is rounded to the control's `step`.
 */
export function draggedSizeValue(
  p: BoxParams,
  axis: keyof BoxSize,
  startOuter: number,
  deltaMm: number,
  step: number,
): number {
  let outer = startOuter + deltaMm;
  if (p.gridSnap) outer = Math.max(p.gridSize, Math.round(outer / p.gridSize) * p.gridSize);
  if (p.dimensionMode === 'outer') return p.gridSnap ? outer : Math.round(outer / step) * step;
  const inner = outer - boxOverhead(p)[axis];
  // resolveInnerSize rounds the outside up to the grid, so in grid mode the cavity
  // value is rounded down to the step: it then resolves to exactly the intended step.
  return p.gridSnap ? Math.floor(inner / step + 1e-9) * step : Math.round(inner / step) * step;
}

export interface BoxLayout {
  /** Cavity size as built (after grid snapping). */
  inner: BoxSize;
  /** Volume of the cavity in mm³: what the closed box can hold. */
  capacityMm3: number;
  /** The divider insert, or null when the box has none. */
  divider: DividerLayout | null;
  /** False for an open tray; `lid` is then all zeros and `closed` is the body's size. */
  hasLid: boolean;
  /** Diameter of the finger hole as built, 0 without one (it is made smaller to fit a small lid). */
  fingerHole: number;
  /** Room inside the lid as built: how far the contents can stand above the body's rim. */
  lidHeadroom: number;
  /** Whether the maker's mark was made; it is left out where there is no free, flat place for it. */
  stamp: boolean;
  /** Whether the lid's text was made: false without a text, or when it does not fit. */
  lidText: boolean;
  /** Height of the text's capital letters, mm; 0 without text. */
  lidTextCap: number;
  /** Outside size of the body, ridges included. */
  body: { width: number; depth: number; height: number };
  /** Outside size of the lid. */
  lid: { width: number; depth: number; height: number };
  /** Outside size of the closed box. */
  closed: { width: number; depth: number; height: number };
  /** Thickness of the body's wall below the lid (thicker on a flush box). */
  bodyWall: number;
  /** Depth of the groove in the body's wall (0 when there is no catch to seat). */
  grooveDepth: number;
  /** Depth of the catch as built; less than requested when the wall is too thin for the groove. */
  catchDepth: number;
  /** How far the catch reaches past the clearance: the skirt bends this much to snap on. */
  interference: number;
  /** Peak bending strain in the skirt while snapping on, as a fraction (0.02 = 2 %). */
  strain: number;
  /** Number of sides (0–4) long enough to carry a catch. */
  ridgeSides: number;
  /** Lid position on the plate relative to the body's centre, along X. */
  lidOffsetX: number;
}

/** `print`: body and lid side by side as printed. `closed`: lid on the body, for viewing only. */
export type BoxArrangement = 'print' | 'closed';

/**
 * How the two pieces relate, for showing the box closed: the lid is turned over
 * about its own centre and set down on the body.
 */
export interface BoxAssembly {
  /** X of each piece's centre in this arrangement. */
  bodyX: number;
  lidX: number;
  /** Y of the body's and the lid's centre; not 0 when the divider insert lies behind them. */
  rowY: number;
  /** False for an open tray: there is no lid piece. */
  hasLid: boolean;
  /** Height of the closed box: where the lid's top face ends up. */
  closedHeight: number;
  /** Where the divider insert lies on the plate and how far it drops into the body; null without one. */
  divider: { x: number; y: number; floor: number } | null;
}

export interface BoxPiece {
  id: 'body' | 'lid' | 'divider';
  mesh: MeshData;
}

/** The divider insert as built. */
export interface DividerLayout {
  columns: number;
  rows: number;
  /** Outer size of the insert. */
  size: BoxSize;
  /** Height of the walls' top above the plate in the print layout. */
  top: number;
  /** Inside size of one compartment (the smallest, if they differ). */
  compartment: { width: number; depth: number };
  /** Centres of the walls across the width and the depth, measured from the middle of the box. */
  columnWalls: number[];
  rowWalls: number[];
  /** Whether the walls stand where the user put them rather than at equal distances. */
  custom: boolean;
  /** Whether the walls are part of the body instead of a loose insert. */
  fixed: boolean;
}

/** Whether the parameters ask for a divider insert at all. */
export function hasDivider(p: BoxParams): boolean {
  return p.dividers && (Math.round(p.dividerColumns) > 1 || Math.round(p.dividerRows) > 1);
}

/** Largest chamfer on the edges of the finger hole, mm. */
const MAX_HOLE_CHAMFER = 0.6;
/** Plate left between the finger hole and the lid's inner wall, mm. */
const HOLE_MARGIN = 3;
/** Smallest finger hole that is still made, as a radius in mm. */
const MIN_HOLE_RADIUS = 3;

/**
 * How far walls built into the body reach into its floor and walls, mm. The two
 * shapes overlap by this much, so the slicer joins them into one solid.
 */
const FIXED_OVERLAP = 0.2;

/** Two closed shells as one mesh. They may overlap in space; they share no vertices. */
function joinBuffers(a: PartBuffers, b: PartBuffers): PartBuffers {
  const positions = new Float32Array(a.positions.length + b.positions.length);
  positions.set(a.positions, 0);
  positions.set(b.positions, a.positions.length);
  const indices = new Uint32Array(a.indices.length + b.indices.length);
  indices.set(a.indices, 0);
  const offset = a.positions.length / 3;
  for (let k = 0; k < b.indices.length; k++) indices[a.indices.length + k] = b.indices[k] + offset;
  const shaded = a.shaded ?? (b.shaded ? { start: b.shaded.start + a.indices.length, count: b.shaded.count } : undefined);
  return { positions, indices, volume: a.volume + b.volume, shaded };
}

/** Least inside height the body keeps when the lid has room of its own, mm. */
const MIN_RIM_INNER = 8;

/** Flat face kept free around the maker's mark, mm. */
const STAMP_MARGIN = 3;

/** The lid's text keeps this far inside the cavity's outline, and this far from the finger hole, mm. */
const TEXT_MARGIN = 1.5;
/** How deep the text is sunk into the lid, mm: two layers. */
const TEXT_DEPTH = 0.4;
/** A shallower text than this is not worth making. */
const MIN_TEXT_DEPTH = 0.2;
/** The text is sized to the lid: at most this share of its width, and capitals this share of its depth. */
const TEXT_WIDTH_SHARE = 0.85;
const TEXT_CAP_SHARE = 0.28;
/** Smallest em the text is made at, mm; below it the strokes are thinner than a printed line. */
const MIN_TEXT_EM = 5;

/** Whether a point is inside a rounded rectangle centred on the origin. */
function insideRounded(x: number, y: number, halfX: number, halfY: number, radius: number): boolean {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  if (ax > halfX || ay > halfY) return false;
  const dx = ax - (halfX - radius);
  const dy = ay - (halfY - radius);
  return dx <= 0 || dy <= 0 || dx * dx + dy * dy <= radius * radius;
}

/** Lowest divider that is still made, mm. */
const MIN_DIVIDER_HEIGHT = 2;
/** How far below the rim a full-height insert ends, so the lid never rests on it. */
const DIVIDER_HEADROOM = 0.5;

export interface BoxResult {
  mesh: MeshData;
  /** Bounding box of each separate piece shown (two when printed, one when closed). */
  parts: Aabb[];
  /** The body, the lid and the divider insert (if any) as separate meshes, positioned as in `mesh`. */
  pieces: BoxPiece[];
  /** What the preview needs to put the lid on the body. */
  assembly: BoxAssembly;
  layout: BoxLayout;
  /** Volume of plastic in mm³ (all parts). */
  volumeMm3: number;
}

/** One ring of the sweep: outline offset, height and ridge protrusion. */
export interface ProfilePoint {
  /** Offset outward from the cavity outline. */
  offset: number;
  z: number;
  /** Protrusion applied to ridge vertices (positive = outward). */
  ridge: number;
}

interface Outline {
  halfX: number;
  halfY: number;
  /** Corner radius of the cavity outline. */
  radius: number;
  /** Segments per corner arc, the same for every ring so they join one to one. */
  cornerSegments: number;
  /** Ridge layout on the X-parallel and Y-parallel sides. */
  sideX: SideLayout;
  sideY: SideLayout;
  /**
   * How much of the ridge each vertex of a corner arc carries, or null when the
   * corners carry none (the usual case: the catches are on the straight sides).
   */
  arcWeights: number[] | null;
}

/** Positions along a straight side and how much of the ridge each one carries. */
interface SideLayout {
  positions: number[];
  weights: number[];
  hasRidge: boolean;
}

function sideLayout(length: number, ridgeDepth: number): SideLayout {
  // The catch covers the middle 40 % of the side and ramps down over a short run.
  const ramp = Math.max(1, ridgeDepth * 2);
  const start = length * CATCH_END_SHARE;
  const end = length * (1 - CATCH_END_SHARE);
  if (end - start < MIN_RIDGE_LENGTH || start - ramp < 0.5) {
    const positions = Array.from({ length: SIDE_POINTS }, (_, k) => (length * (k + 1)) / (SIDE_POINTS + 1));
    return { positions, weights: new Array<number>(SIDE_POINTS).fill(0), hasRidge: false };
  }
  return { positions: [start - ramp, start, end, end + ramp], weights: [0, 1, 1, 0], hasRidge: true };
}

/**
 * Ridge weights along a corner arc, for a box so round that it has no straight
 * sides to carry the catches: one catch on the middle 40 % of each quarter, with
 * the same ramps as on a side. A tight corner is too stiff to flex, so this is
 * only for a large radius, where the skirt bends between the catches much as a
 * straight side does.
 */
function arcLayout(radius: number, segments: number, ridgeDepth: number): number[] | null {
  if (radius < MIN_ARC_CATCH_RADIUS) return null;
  const length = (Math.PI / 2) * radius;
  const ramp = Math.max(1, ridgeDepth * 2);
  const start = length * CATCH_END_SHARE;
  const end = length * (1 - CATCH_END_SHARE);
  return Array.from({ length: segments + 1 }, (_, s) => {
    const at = (s / segments) * length;
    return Math.max(0, Math.min(1, (at - (start - ramp)) / ramp, (end + ramp - at) / ramp));
  });
}

/** Vertices in one ring of the sweep. */
function ringSize(outline: Outline): number {
  return 4 * (outline.cornerSegments + 1 + SIDE_POINTS);
}

/** Writes one ring (counter-clockwise seen from above) into `positions`. */
function writeRing(positions: Float32Array, base: number, outline: Outline, point: ProfilePoint, shiftX: number): void {
  const { halfX, halfY, radius } = outline;
  const r = radius + point.offset;
  // Corner centres in counter-clockwise order starting at (+x, +y).
  const cx = [halfX - radius, -(halfX - radius), -(halfX - radius), halfX - radius];
  const cy = [halfY - radius, halfY - radius, -(halfY - radius), -(halfY - radius)];
  let o = base * 3;
  for (let corner = 0; corner < 4; corner++) {
    const start = (corner * Math.PI) / 2;
    for (let s = 0; s <= outline.cornerSegments; s++) {
      const a = start + (s / outline.cornerSegments) * (Math.PI / 2);
      const out = outline.arcWeights ? r + point.ridge * outline.arcWeights[s] : r;
      positions[o++] = cx[corner] + out * Math.cos(a) + shiftX;
      positions[o++] = cy[corner] + out * Math.sin(a);
      positions[o++] = point.z;
    }
    // The straight side leaving this corner; its outward normal is the arc's end direction.
    const end = start + Math.PI / 2;
    const nx = Math.cos(end);
    const ny = Math.sin(end);
    const dx = -ny;
    const dy = nx;
    const layout = corner % 2 === 0 ? outline.sideX : outline.sideY;
    for (let k = 0; k < SIDE_POINTS; k++) {
      const out = r + point.ridge * layout.weights[k];
      positions[o++] = cx[corner] + nx * out + dx * layout.positions[k] + shiftX;
      positions[o++] = cy[corner] + ny * out + dy * layout.positions[k];
      positions[o++] = point.z;
    }
  }
}

function signedVolume(positions: Float32Array, indices: Uint32Array, from: number, to: number): number {
  let sum = 0;
  for (let t = from; t < to; t += 3) {
    const a = indices[t] * 3;
    const b = indices[t + 1] * 3;
    const c = indices[t + 2] * 3;
    sum +=
      positions[a] * (positions[b + 1] * positions[c + 2] - positions[b + 2] * positions[c + 1]) +
      positions[a + 1] * (positions[b + 2] * positions[c] - positions[b] * positions[c + 2]) +
      positions[a + 2] * (positions[b] * positions[c + 1] - positions[b + 1] * positions[c]);
  }
  return sum / 6;
}

interface PartBuffers {
  positions: Float32Array;
  indices: Uint32Array;
  volume: number;
  /** The run of indices the preview draws darker, if the part has one. */
  shaded?: IndexRange;
}

/** Shapes sunk into the first face of a swept part (the lid's text). */
interface Engraving {
  /** Where the shapes are, in the part's own coordinates (before it is moved into place). */
  shapes: EngraveShape[];
  /** How deep they go, mm. */
  depth: number;
}

/** The outline at an offset as a plain loop: the corner arcs only, so no three points are in line. */
function cornerLoop(outline: Outline, offset: number, shiftX: number, shiftY: number): number[] {
  const { halfX, halfY, radius } = outline;
  const r = radius + offset;
  const cx = [halfX - radius, -(halfX - radius), -(halfX - radius), halfX - radius];
  const cy = [halfY - radius, halfY - radius, -(halfY - radius), -(halfY - radius)];
  const loop: number[] = [];
  for (let corner = 0; corner < 4; corner++) {
    for (let s = 0; s <= outline.cornerSegments; s++) {
      const a = ((corner + s / outline.cornerSegments) * Math.PI) / 2;
      loop.push(cx[corner] + r * Math.cos(a) + shiftX, cy[corner] + r * Math.sin(a) + shiftY);
    }
  }
  return loop;
}

/** A round hole through the plate that closes a swept part, chamfered on both faces. */
interface PlateHole {
  radius: number;
  chamfer: number;
}

/** Rings of the hole, from the first face to the last: wide, narrow, narrow, wide. */
const HOLE_RINGS = 4;
/** Longest facet of the hole's circle, mm, and the limits of its segment count. */
const HOLE_FACET = 0.5;
const MIN_HOLE_SEGMENTS = 48;
const MAX_HOLE_SEGMENTS = 200;

/**
 * Sweeps a profile around the outline. The profile must start and end on rings
 * that can be closed with a flat fan (the outside bottom and the inside floor).
 * With `hole`, the plate between those two faces gets a round hole in its middle:
 * each face becomes a band from its ring to the hole, and the hole's wall joins them.
 * With `engraving`, shapes are sunk into the first face. If that cannot be done
 * cleanly the part is made without them, and `engraved` says which it was.
 */
function sweepPart(
  outline: Outline,
  profile: ProfilePoint[],
  shiftX: number,
  shiftY = 0,
  hole: PlateHole | null = null,
  engraving: Engraving | null = null,
): PartBuffers & { engraved: boolean } {
  const ringCount = profile.length;
  const RING_SIZE = ringSize(outline);
  // The hole is a circle of its own, finer than the ring: the ring has few points
  // along the straight sides, which would show as flats on the hole.
  const holeSize = hole
    ? Math.min(MAX_HOLE_SEGMENTS, Math.max(MIN_HOLE_SEGMENTS, Math.ceil((2 * Math.PI * hole.radius) / HOLE_FACET)))
    : 0;
  // An engraved first face has no centre: it is built separately, below.
  const extra = hole ? HOLE_RINGS * holeSize : engraving ? 1 : 2;
  const vertexCount = ringCount * RING_SIZE + extra;
  const positions = new Float32Array(vertexCount * 3);
  profile.forEach((point, k) => writeRing(positions, k * RING_SIZE, outline, point, shiftX));
  const firstCenter = ringCount * RING_SIZE;
  const lastCenter = engraving ? firstCenter : firstCenter + 1;
  const holeBase = ringCount * RING_SIZE;
  // Direction of each vertex of the first ring seen from the centre, always increasing.
  const ringAngles = new Float64Array(RING_SIZE + 1);
  if (hole) {
    for (let i = 0; i < RING_SIZE; i++) {
      let angle = Math.atan2(positions[i * 3 + 1], positions[i * 3] - shiftX);
      while (i > 0 && angle < ringAngles[i - 1]) angle += 2 * Math.PI;
      ringAngles[i] = angle;
    }
    ringAngles[RING_SIZE] = ringAngles[0] + 2 * Math.PI;
    const z0 = profile[0].z;
    const z1 = profile[ringCount - 1].z;
    const step = Math.sign(z1 - z0) * hole.chamfer;
    const rings: [number, number][] = [
      [hole.radius + hole.chamfer, z0],
      [hole.radius, z0 + step],
      [hole.radius, z1 - step],
      [hole.radius + hole.chamfer, z1],
    ];
    rings.forEach(([radius, z], k) => {
      for (let j = 0; j < holeSize; j++) {
        // The circle starts in the direction of the ring's first vertex.
        const angle = ringAngles[0] + (j / holeSize) * 2 * Math.PI;
        const o = (holeBase + k * holeSize + j) * 3;
        positions[o] = shiftX + radius * Math.cos(angle);
        positions[o + 1] = radius * Math.sin(angle);
        positions[o + 2] = z;
      }
    });
  } else {
    if (!engraving) {
      positions[firstCenter * 3] = shiftX;
      positions[firstCenter * 3 + 2] = profile[0].z;
    }
    positions[lastCenter * 3] = shiftX;
    positions[lastCenter * 3 + 2] = profile[ringCount - 1].z;
  }
  if (shiftY !== 0) {
    for (let v = 1; v < positions.length; v += 3) positions[v] += shiftY;
  }

  // Faces closed here: both, or only the last one when the first is engraved.
  const faces = engraving ? 1 : 2;
  const closing = hole
    ? faces * (RING_SIZE + holeSize) * 3 + (HOLE_RINGS - 1) * holeSize * 6
    : faces * RING_SIZE * 3;
  const indices = new Uint32Array((ringCount - 1) * RING_SIZE * 6 + closing);
  let o = 0;
  for (let k = 0; k < ringCount - 1; k++) {
    const r0 = k * RING_SIZE;
    const r1 = r0 + RING_SIZE;
    for (let i = 0; i < RING_SIZE; i++) {
      const i1 = (i + 1) % RING_SIZE;
      indices[o++] = r0 + i; indices[o++] = r0 + i1; indices[o++] = r1 + i1;
      indices[o++] = r0 + i; indices[o++] = r1 + i1; indices[o++] = r1 + i;
    }
  }
  const lastRing = (ringCount - 1) * RING_SIZE;
  if (!hole) {
    for (let i = 0; i < RING_SIZE; i++) {
      const i1 = (i + 1) % RING_SIZE;
      if (!engraving) {
        indices[o++] = firstCenter; indices[o++] = i1; indices[o++] = i;
      }
      indices[o++] = lastCenter; indices[o++] = lastRing + i; indices[o++] = lastRing + i1;
    }
  } else {
    // Each face is a band between its ring and the hole. The two loops have different
    // numbers of vertices, so the band is stitched by walking round both at once and
    // always advancing the one whose next vertex comes first.
    const topHole = holeBase + (HOLE_RINGS - 1) * holeSize;
    let i = 0;
    let j = 0;
    while (i < RING_SIZE || j < holeSize) {
      const nextRing = ringAngles[i + 1];
      const nextHole = ringAngles[0] + ((j + 1) / holeSize) * 2 * Math.PI;
      const ri = i % RING_SIZE;
      const hj = j % holeSize;
      if (j >= holeSize || (i < RING_SIZE && nextRing <= nextHole)) {
        const ri1 = (i + 1) % RING_SIZE;
        // The same triangles as the fans, with the centre replaced by a hole vertex.
        if (!engraving) {
          indices[o++] = holeBase + hj; indices[o++] = ri1; indices[o++] = ri;
        }
        indices[o++] = topHole + hj; indices[o++] = lastRing + ri; indices[o++] = lastRing + ri1;
        i++;
      } else {
        const hj1 = (j + 1) % holeSize;
        if (!engraving) {
          indices[o++] = holeBase + hj1; indices[o++] = ri; indices[o++] = holeBase + hj;
        }
        indices[o++] = topHole + hj; indices[o++] = lastRing + ri; indices[o++] = topHole + hj1;
        j++;
      }
    }
    // The wall of the hole, ring to ring.
    for (let k = 0; k < HOLE_RINGS - 1; k++) {
      for (let h = 0; h < holeSize; h++) {
        const a = holeBase + k * holeSize + h;
        const b = holeBase + k * holeSize + ((h + 1) % holeSize);
        const a2 = a + holeSize;
        const b2 = b + holeSize;
        indices[o++] = b; indices[o++] = a; indices[o++] = a2;
        indices[o++] = b; indices[o++] = a2; indices[o++] = b2;
      }
    }
  }

  if (engraving) {
    const z0 = profile[0].z;
    const step = Math.sign(profile[ringCount - 1].z - z0) * engraving.depth;
    // The inner loop lies between the ring and the cavity's outline, which the
    // shapes and the hole stay well inside.
    const ringOffset = profile[0].offset;
    const face = engravedFace({
      positions,
      ringBase: 0,
      ringSize: RING_SIZE,
      hole: hole ? { base: holeBase, size: holeSize } : null,
      centre: [shiftX, shiftY],
      inner: cornerLoop(outline, ringOffset > 1.5 ? ringOffset - 1 : ringOffset / 2, shiftX, shiftY),
      shapes: engraving.shapes.map((shape) => ({
        loops: shape.loops.map((loop) => loop.map((value, k) => value + (k % 2 === 0 ? shiftX : shiftY))),
      })),
      z: z0,
      step,
      vertexBase: vertexCount,
    });
    if (!face) return sweepPart(outline, profile, shiftX, shiftY, hole, null);
    const allPositions = new Float32Array(positions.length + face.positions.length);
    allPositions.set(positions);
    allPositions.set(face.positions, positions.length);
    const allIndices = new Uint32Array(indices.length + face.indices.length);
    allIndices.set(indices);
    allIndices.set(face.indices, indices.length);
    return {
      ...orientOutward(allPositions, allIndices),
      shaded: { start: indices.length + face.sunkStart, count: face.indices.length - face.sunkStart },
      engraved: true,
    };
  }
  return { ...orientOutward(positions, indices), engraved: false };
}

/**
 * The winding the sweep produces is right when the profile runs up the outside and
 * down the inside. Checks instead of assuming, and flips if a profile runs the other way.
 */
function orientOutward(positions: Float32Array, indices: Uint32Array): PartBuffers {
  let volume = signedVolume(positions, indices, 0, indices.length);
  if (volume < 0) {
    for (let t = 0; t < indices.length; t += 3) {
      const tmp = indices[t + 1];
      indices[t + 1] = indices[t + 2];
      indices[t + 2] = tmp;
    }
    volume = -volume;
  }
  return { positions, indices, volume };
}

/**
 * Profile points for an edge that rests on the bed, rounded so that it prints
 * cleanly: a quarter-round would start as a flat overhang, so the arc starts at
 * 45° and sweeps up to vertical. It looks rounded and needs no support.
 *
 * The first point is on the bed (z = 0), inset from `offset`; the last is on the
 * wall at full `offset`. The radius shrinks to fit below `maxHeight` and to leave
 * material at the corner. A radius near zero gives a plain sharp edge.
 */
export function roundedBottomEdge(offset: number, radius: number, maxHeight: number): ProfilePoint[] {
  const sin45 = Math.SQRT1_2;
  const r = Math.min(radius, Math.max(0, maxHeight) / sin45, Math.max(0, offset - 0.2) / (1 - sin45));
  if (!(r > 0.05)) return [{ offset, z: 0, ridge: 0 }];
  const points: ProfilePoint[] = [];
  for (let k = 0; k <= EDGE_SEGMENTS; k++) {
    // Angle of the surface point seen from the arc's centre: −45° at the bed, 0° at the wall.
    const phi = (-Math.PI / 4) * (1 - k / EDGE_SEGMENTS);
    // The first point lies exactly on the bed.
    const z = k === 0 ? 0 : r * (Math.sin(phi) + sin45);
    points.push({ offset: offset - r * (1 - Math.cos(phi)), z, ridge: 0 });
  }
  return points;
}

/** Height of the catch: two 45° slopes and a flat crest. */
function ridgeHeight(depth: number): number {
  return (1 + CATCH_LEAD_SLOPE) * depth + RIDGE_FLAT;
}

/** Length of the lid's skirt below the underside of its top plate. */
export function skirtHeight(p: BoxParams): number {
  // Leave some of the body standing below the lid, unless the box is too low for that.
  const most = Math.max(MIN_SKIRT, p.floor + p.innerHeight - MIN_BODY_BELOW_LID);
  return Math.min(most, Math.max(MIN_SKIRT, p.lidHeight - p.floor));
}

export function generateBox(input: BoxParams, arrangement: BoxArrangement = 'print'): BoxResult {
  const inner = resolveInnerSize(input);
  // From here on the resolved cavity size is the box's size.
  // The fuzzy skin allowance is folded into the clearance and the catch as well.
  const p: BoxParams = {
    ...input,
    ...effectiveSnap(input),
    innerWidth: inner.width,
    innerDepth: inner.depth,
    innerHeight: inner.height,
  };
  const halfX = p.innerWidth / 2;
  const halfY = p.innerDepth / 2;
  const radius = Math.min(p.cornerRadius, Math.min(halfX, halfY) - 0.5);
  const b = p.snapDepth;
  // Sized for the outermost surface, where the facets are longest.
  const segments = cornerSegments(radius + 2 * p.wall + p.clearance);
  const sideX = sideLayout(p.innerWidth - 2 * radius, b);
  const sideY = sideLayout(p.innerDepth - 2 * radius, b);
  // A round box has no straight sides for the catches: they go on the corners.
  const arcWeights = sideX.hasRidge || sideY.hasRidge ? null : arcLayout(radius, segments, b);
  const outline: Outline = { halfX, halfY, radius, cornerSegments: segments, sideX, sideY, arcWeights };
  const ridgeSides = arcWeights ? 4 : (sideX.hasRidge ? 2 : 0) + (sideY.hasRidge ? 2 : 0);

  // Body, standing on its floor.
  const t = p.wall;
  // Room inside the lid lowers the body's rim; the closed box stays the same size.
  // Enough of the body is left for the lid to hold on to.
  const headroom = p.lid ? Math.max(0, Math.min(p.lidHeadroom, p.innerHeight - MIN_RIM_INNER)) : 0;
  /** Where the underside of the lid's plate is when the box is closed. */
  const closedTop = p.floor + p.innerHeight;
  /** The body's rim. */
  const bodyHeight = closedTop - headroom;
  /** How far the lid's skirt reaches down over the body. */
  const skirt = skirtHeight({ ...p, innerHeight: p.innerHeight - headroom });
  /** The whole skirt, from the lid's plate to its free end. */
  const lidSkirt = skirt + headroom;

  // The groove may only go so deep into the wall, and the catch must fit inside it.
  const grooveLimit = Math.max(0, t - MIN_GROOVE_WALL);
  const catchDepth = Math.max(0, Math.min(b, grooveLimit - GROOVE_EXTRA_DEPTH + p.clearance));
  const reach = catchDepth - p.clearance;
  // Below a few hundredths the catch is not worth making (and guards against rounding noise).
  const withLid = p.lid;
  // A tray without a lid is a plain open box: no groove and no shoulder for a lid.
  const flush = p.flushLid && withLid;
  const hasCatch = withLid && ridgeSides > 0 && reach > MIN_CATCH_REACH;
  const grooveDepth = hasCatch ? Math.min(grooveLimit, reach + GROOVE_EXTRA_DEPTH) : 0;

  // Closed, the skirt's free end is `skirt` below the rim and the catch sits just above it.
  const catchBottom = bodyHeight - skirt + SKIRT_MARGIN;
  const catchTop = catchBottom + ridgeHeight(catchDepth);
  const grooveBottom = catchBottom - GROOVE_MARGIN;
  const grooveTop = catchTop + GROOVE_HOLD_MARGIN;

  // Flush box: below the lid the wall is as thick as neck + clearance + skirt, so the
  // lid's outside continues the body's outside. The neck above the shoulder is the
  // same as the whole wall of a plain box.
  const flushOffset = 2 * t + p.clearance;
  const shoulder = bodyHeight - skirt - p.seamGap;
  // The two edges that meet at the seam get a small 45° chamfer, so the seam reads
  // as a deliberate V-groove. With edge rounding off, all edges stay sharp.
  const chamfer = p.edgeRadius > 0 ? Math.max(0, Math.min(MAX_SEAM_CHAMFER, p.edgeRadius, t - MIN_SKIRT_END)) : 0;
  const bodyOffset = flush ? flushOffset : t;
  // The rounded bottom edge must end below whatever comes next up the wall.
  const nextUp = flush ? shoulder - chamfer : withLid ? grooveBottom : bodyHeight;
  const bodyEdgeLimit = nextUp - 0.3;
  const bodyBase: ProfilePoint[] = roundedBottomEdge(bodyOffset, p.edgeRadius, bodyEdgeLimit);
  if (flush) {
    if (chamfer > 0.05) {
      bodyBase.push({ offset: flushOffset, z: shoulder - chamfer, ridge: 0 });
      bodyBase.push({ offset: flushOffset - chamfer, z: shoulder, ridge: 0 });
    } else {
      bodyBase.push({ offset: flushOffset, z: shoulder, ridge: 0 });
    }
    bodyBase.push({ offset: t, z: shoulder, ridge: 0 });
  }
  // The groove runs all the way round, so it is a change of offset, not a ridge.
  const groove: ProfilePoint[] = hasCatch
    ? [
        { offset: t, z: grooveBottom, ridge: 0 },
        { offset: t - grooveDepth, z: grooveBottom + grooveDepth, ridge: 0 },
        { offset: t - grooveDepth, z: grooveTop - grooveDepth, ridge: 0 },
        { offset: t, z: grooveTop, ridge: 0 },
      ]
    : [];
  // The rim's outer edge is chamfered where a lid snaps on, so the catches are led
  // over it instead of meeting a square corner. It stays clear of the groove.
  const rimChamfer = hasCatch
    ? Math.max(0, Math.min(RIM_CHAMFER, t - MIN_RIM_FLAT, (bodyHeight - grooveTop - 0.3) / RIM_CHAMFER_SLOPE))
    : 0;
  const rim: ProfilePoint[] =
    rimChamfer > 0.05
      ? [
          { offset: t, z: bodyHeight - rimChamfer * RIM_CHAMFER_SLOPE, ridge: 0 },
          { offset: t - rimChamfer, z: bodyHeight, ridge: 0 },
        ]
      : [{ offset: t, z: bodyHeight, ridge: 0 }];
  const bodyProfile: ProfilePoint[] = [
    ...bodyBase,
    ...groove,
    ...rim,
    { offset: 0, z: bodyHeight, ridge: 0 },
    { offset: 0, z: p.floor, ridge: 0 },
  ];

  // Lid, upside down: its top plate lies on the bed and the skirt points up.
  const skirtInner = t + p.clearance;
  const outer = skirtInner + t;
  const top = p.floor;
  // In print orientation the catch is SKIRT_MARGIN below the skirt's free (upper) end.
  const lidCatchEnd = top + lidSkirt - SKIRT_MARGIN;
  const lidCatchStart = lidCatchEnd - ridgeHeight(catchDepth);
  const catchRings: ProfilePoint[] = hasCatch
    ? [
        { offset: skirtInner, z: lidCatchEnd, ridge: 0 },
        { offset: skirtInner, z: lidCatchEnd - CATCH_LEAD_SLOPE * catchDepth, ridge: -catchDepth },
        { offset: skirtInner, z: lidCatchStart + catchDepth, ridge: -catchDepth },
        { offset: skirtInner, z: lidCatchStart, ridge: 0 },
      ]
    : [];
  const skirtEnd: ProfilePoint[] =
    chamfer > 0.05
      ? [
          { offset: outer, z: top + lidSkirt - chamfer, ridge: 0 },
          { offset: outer - chamfer, z: top + lidSkirt, ridge: 0 },
        ]
      : [{ offset: outer, z: top + lidSkirt, ridge: 0 }];
  const lidProfile: ProfilePoint[] = [
    // The lid's top edge lies on the bed when printing, so it gets the same rounding.
    ...roundedBottomEdge(outer, p.edgeRadius, top + lidSkirt - chamfer - 0.3),
    ...skirtEnd,
    { offset: skirtInner, z: top + lidSkirt, ridge: 0 },
    ...catchRings,
    { offset: skirtInner, z: top, ridge: 0 },
  ];

  // The skirt bends like a cantilever from the lid plate to the catch.
  // The lever ends at the middle of the catch's crest.
  const lever = lidSkirt - SKIRT_MARGIN - ridgeHeight(catchDepth) + catchDepth + RIDGE_FLAT / 2;
  const strain = hasCatch ? (1.5 * t * reach) / (lever * lever) : 0;

  const plainOffset = bodyOffset;
  const bodyHalfWidth = halfX + plainOffset;
  const lidHalfWidth = halfX + outer;
  const span = bodyHalfWidth + PART_GAP + lidHalfWidth;
  // "Closed" also covers the tray: its one piece stands in the middle either way.
  const closed = arrangement === 'closed';

  // The divider insert: a third piece, printed in front of the body (towards −Y,
  // where the preview is looked at from) so the plate is used in both directions and
  // the insert's handles are never hidden behind the box. Shown closed, it sits inside the body and is left out.
  // A fuzzy surface thickens the insert's walls too, so it gets that much more room.
  const insertClearance = p.dividerClearance + (fuzzySkin(p.surface)?.thickness ?? 0);
  const columns = Math.round(p.dividerColumns);
  const rows = Math.round(p.dividerRows);
  const columnWalls = placeWalls(halfX, columns, p.dividerColumnSplits, p.dividerWall);
  const rowWalls = placeWalls(halfY, rows, p.dividerRowSplits, p.dividerWall);
  // Built into the body, the walls reach a little into the box's own wall and floor
  // instead of stopping short of them, and need no rails.
  const fixed = p.dividerFixed && hasDivider(p);
  const bars = hasDivider(p)
    ? dividerBars({
        halfX,
        halfY,
        radius,
        columns,
        rows,
        columnWalls,
        rowWalls,
        wall: p.dividerWall,
        clearance: fixed ? -FIXED_OVERLAP : insertClearance,
        rails: !fixed,
      })
    : [];
  const insert = barsSize(bars);
  // Walls built into the body cannot stand higher than its rim; a loose insert can.
  const wallRoom = fixed ? Math.min(p.innerHeight - headroom, p.innerHeight - DIVIDER_HEADROOM) : p.innerHeight - DIVIDER_HEADROOM;
  const fullHeight = Math.max(MIN_DIVIDER_HEIGHT, wallRoom);
  const highest = fixed ? p.innerHeight - headroom : p.innerHeight;
  const insertHeight = p.dividerHeight > 0 ? Math.max(MIN_DIVIDER_HEIGHT, Math.min(p.dividerHeight, highest)) : fullHeight;
  const withInsert = bars.length > 0;
  /** A separate piece on the plate, as opposed to walls built into the body. */
  const loose = withInsert && !fixed;

  // Centre the arrangement on the origin: the pair along X, and along Y the row of
  // body and lid together with the insert in front of it.
  const rowHalfDepth = halfY + (withLid ? Math.max(plainOffset, outer) : plainOffset);
  const insertOffsetY = rowHalfDepth + PART_GAP + insert.depth / 2;
  const rowY = closed || !loose ? 0 : (insertOffsetY + insert.depth / 2 - rowHalfDepth) / 2;
  const bodyShift = closed || !withLid ? 0 : -(span + lidHalfWidth - bodyHalfWidth) / 2;
  const lidShift = closed ? 0 : bodyShift + span;
  // Closed: turn the lid over so its top plate rests on the body's rim.
  const placedLid = closed ? lidProfile.map((pt) => ({ ...pt, z: closedTop + top - pt.z })) : lidProfile;

  const shell = sweepPart(outline, bodyProfile, bodyShift, rowY);
  // Built-in walls are a second closed shape inside the body, overlapping its floor
  // and walls slightly. The two share no vertices, so the mesh stays watertight, and
  // the slicer fuses overlapping shapes of one object into one solid.
  const builtIn = fixed
    ? extrudeBars(bars, p.floor - FIXED_OVERLAP, p.floor + insertHeight, bodyShift, rowY)
    : null;
  let body = builtIn ? joinBuffers(shell, builtIn) : shell;
  // The finger hole goes through the lid's plate, in its middle. It must leave a
  // rim of plate around it and be worth making at all.
  const holeChamfer = Math.min(MAX_HOLE_CHAMFER, top * 0.35);
  const holeRoom = Math.min(halfX, halfY) - HOLE_MARGIN - holeChamfer;
  const holeRadius = Math.min(p.fingerHoleDiameter / 2, holeRoom);
  const lidHole: PlateHole | null =
    p.fingerHole && holeRadius >= MIN_HOLE_RADIUS ? { radius: holeRadius, chamfer: holeChamfer } : null;

  // The lid's text: sunk into its top face, which lies on the bed when printing.
  // Sized to the lid, and in front of the finger hole if there is one.
  const textOutline = withLid ? outlineText(p.lidText) : null;
  const textDepth = Math.min(TEXT_DEPTH, top / 2 - 0.05);
  let textAt: { em: number; y: number } | null = null;
  if (textOutline && textDepth >= MIN_TEXT_DEPTH) {
    const roomX = halfX - TEXT_MARGIN;
    const roomY = halfY - TEXT_MARGIN;
    const roomRadius = Math.max(0, radius - TEXT_MARGIN);
    const high = lidHole ? -(lidHole.radius + lidHole.chamfer + TEXT_MARGIN) : roomY;
    const y = (high - roomY) / 2;
    const unit = textSize(textOutline, 1);
    // The text is centred on the middle of its capitals, not of its ink: a tail
    // below the line (J, g, a comma) must not lift the whole word.
    const reach = textReach(textOutline, 1);
    let em = Math.min(
      (TEXT_WIDTH_SHARE * 2 * roomX) / unit.width,
      (TEXT_CAP_SHARE * 2 * halfY) / CAP_HEIGHT,
      (high + roomY) / 2 / Math.max(reach.up, reach.down, 1e-6),
    );
    // Shrink until the text's corners clear the lid's rounded corners.
    const fits = (size: number): boolean => {
      const w = (unit.width * size) / 2;
      return [-1, 1].every((sx) =>
        [reach.up * size, -reach.down * size].every((dy) => insideRounded(sx * w, y + dy, roomX, roomY, roomRadius)),
      );
    };
    for (let k = 0; k < 80 && em >= MIN_TEXT_EM && !fits(em); k++) em *= 0.96;
    if (em >= MIN_TEXT_EM && fits(em)) textAt = { em, y };
  }
  // Seen from below, as the face on the bed is, the text is mirrored; with the lid
  // turned over onto the box it reads right.
  const engraving =
    textOutline && textAt
      ? { shapes: placeText(textOutline, textAt.em, 0, textAt.y, !closed), depth: textDepth }
      : null;
  const lidShell = withLid ? sweepPart(outline, placedLid, lidShift, rowY, lidHole, engraving) : null;

  // The maker's mark: inside the lid, where it shows when the box is opened and is
  // in nobody's way. Beside the finger hole if there is one. A tray without a lid
  // has it on its floor, unless dividers stand there.
  const stampRoomX = halfX - STAMP_MARGIN;
  let stampAt: { y: number; scale: number } | null = null;
  if (p.stamp && (withLid || !hasDivider(p))) {
    if (lidHole && withLid) {
      // Between the hole and the lid's wall, on the side away from the viewer.
      const free = (halfY - STAMP_MARGIN - (lidHole.radius + lidHole.chamfer + STAMP_MARGIN / 2)) / 2;
      const scale = stampScale(stampRoomX, free);
      if (scale > 0) stampAt = { y: halfY - STAMP_MARGIN - stampHalfSize(scale).y, scale };
    } else {
      const scale = stampScale(stampRoomX, halfY - STAMP_MARGIN);
      if (scale > 0) stampAt = { y: 0, scale };
    }
  }
  let lid: PartBuffers | null = lidShell;
  if (stampAt && lidShell) {
    // On the plate's inner face: at `top` and rising when printed upside down, and
    // the mirror of that when the lid is on the box.
    const face = closed ? closedTop : top;
    for (const part of infinityStamp(lidShift, rowY + stampAt.y, face, closed ? -1 : 1, stampAt.scale)) {
      lid = joinBuffers(lid as PartBuffers, part);
    }
  } else if (stampAt) {
    for (const part of infinityStamp(bodyShift, rowY, p.floor, 1, stampAt.scale)) body = joinBuffers(body, part);
  }
  const insertX = bodyShift;
  const insertY = rowY - insertOffsetY;
  const divider = loose && !closed ? extrudeBars(bars, 0, insertHeight, insertX, insertY) : null;

  const buffers = [body, lid, divider].filter((part) => part !== null);
  const positions = new Float32Array(buffers.reduce((sum, part) => sum + part.positions.length, 0));
  const indices = new Uint32Array(buffers.reduce((sum, part) => sum + part.indices.length, 0));
  let vertexBase = 0;
  let indexBase = 0;
  let shaded: IndexRange | undefined;
  for (const part of buffers) {
    const run = (part as PartBuffers).shaded;
    if (run) shaded = { start: run.start + indexBase, count: run.count };
    positions.set(part.positions, vertexBase * 3);
    for (let k = 0; k < part.indices.length; k++) indices[indexBase + k] = part.indices[k] + vertexBase;
    vertexBase += part.positions.length / 3;
    indexBase += part.indices.length;
  }

  const dividerLayout: DividerLayout | null = withInsert
    ? {
        columns,
        rows,
        size: { width: insert.width, depth: insert.depth, height: insertHeight },
        top: fixed ? p.floor + insertHeight : insertHeight,
        compartment: {
          width: narrowestCompartment(halfX, columnWalls, p.dividerWall),
          depth: narrowestCompartment(halfY, rowWalls, p.dividerWall),
        },
        columnWalls,
        rowWalls,
        custom:
          (columns > 1 && p.dividerColumnSplits.length === columns - 1) ||
          (rows > 1 && p.dividerRowSplits.length === rows - 1),
        fixed,
      }
    : null;
  const bodySize = { width: p.innerWidth + 2 * plainOffset, depth: p.innerDepth + 2 * plainOffset, height: bodyHeight };
  const pieces: BoxPiece[] = [{ id: 'body', mesh: { positions: body.positions, indices: body.indices } }];
  if (lid) pieces.push({ id: 'lid', mesh: { positions: lid.positions, indices: lid.indices, shaded: lid.shaded } });
  if (divider) pieces.push({ id: 'divider', mesh: { positions: divider.positions, indices: divider.indices } });

  return {
    parts: closed ? [aabbOf(positions)] : buffers.map((part) => aabbOf(part.positions)),
    mesh: { positions, indices, shaded },
    pieces,
    assembly: {
      bodyX: bodyShift,
      lidX: lidShift,
      rowY,
      hasLid: withLid,
      closedHeight: withLid ? closedTop + top : bodyHeight,
      divider: divider ? { x: insertX, y: insertY, floor: p.floor } : null,
    },
    layout: {
      inner,
      // A rounded rectangle is the full rectangle minus what the four corners cut off.
      capacityMm3: (inner.width * inner.depth - (4 - Math.PI) * radius * radius) * inner.height,
      hasLid: withLid,
      fingerHole: withLid && lidHole ? 2 * lidHole.radius : 0,
      lidHeadroom: headroom,
      stamp: stampAt !== null,
      lidText: lidShell?.engraved ?? false,
      lidTextCap: lidShell?.engraved && textAt ? textAt.em * CAP_HEIGHT : 0,
      body: bodySize,
      lid: withLid ? { width: p.innerWidth + 2 * outer, depth: p.innerDepth + 2 * outer, height: top + lidSkirt } : { width: 0, depth: 0, height: 0 },
      closed: withLid
        ? { width: p.innerWidth + 2 * outer, depth: p.innerDepth + 2 * outer, height: closedTop + top }
        : bodySize,
      bodyWall: plainOffset,
      grooveDepth,
      catchDepth: hasCatch ? catchDepth : 0,
      interference: hasCatch ? reach : 0,
      strain,
      ridgeSides: hasCatch ? ridgeSides : 0,
      lidOffsetX: span,
      divider: dividerLayout,
    },
    // The insert is the same plastic whether or not this arrangement shows it.
    // Built-in walls are already in the body's volume.
    volumeMm3: body.volume + (lid?.volume ?? 0) + (loose ? barsArea(bars) * insertHeight : 0),
  };
}
