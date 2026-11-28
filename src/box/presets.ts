// Ready-made boxes for common things. Each is a starting point: it opens as a new,
// unsaved box that can be changed like any other.

import type { BoxParams } from './params';

/**
 * The look every ready-made box shares: generously rounded corners, a softened
 * edge and a lid that sits flush with the body.
 */
export const PRESET_STYLE: Partial<BoxParams> = {
  dimensionMode: 'inner',
  gridSnap: false,
  cornerRadius: 6,
  edgeRadius: 1.5,
  wall: 1.6,
  floor: 1.2,
  lid: true,
  flushLid: true,
  fingerHole: false,
  lidHeight: 0,
  lidHeadroom: 0,
  dividers: false,
  dividerFixed: false,
  dividerColumnSplits: [],
  dividerRowSplits: [],
  dividerHeight: 0,
};

export type PresetId =
  | 'cards'
  | 'businessCards'
  | 'businessCards90'
  | 'aa'
  | 'aaa'
  | 'sdCards'
  | 'microSd'
  | 'pillWeek'
  | 'bits'
  | 'picks'
  | 'dice'
  | 'cottonPads'
  | 'cottonSwabs'
  | 'tackle'
  | 'switchGames'
  | 'pencils'
  | 'organizer'
  | 'grid1x1'
  | 'grid2x1'
  | 'grid2x2'
  | 'spool';

/**
 * The thing a box is made for, seen from above: a rectangle with its corners rounded
 * by `corner` mm (0 for sharp corners, half the width for something round).
 */
export interface Contents {
  width: number;
  depth: number;
  corner: number;
  /** The box holds one of these in every compartment rather than one in all. */
  perCompartment?: boolean;
}

export interface Preset {
  id: PresetId;
  /** What differs from the shared style: the size, mostly. */
  params: Partial<BoxParams>;
  /**
   * What must fit inside. The cavity's rounded corners take room away from the
   * corners of whatever is in it, so a box that is merely a little longer and wider
   * than its contents can still be too tight; a test checks every preset against this.
   */
  holds?: Contents;
}

/**
 * Whether a rounded rectangle of the given size fits inside a rounded rectangle
 * cavity when both are centred: the sides must clear, and the corner of the contents
 * must stay inside the corner arc of the cavity.
 */
export function fitsRounded(
  cavity: { width: number; depth: number; radius: number },
  contents: Contents,
): boolean {
  if (contents.width > cavity.width || contents.depth > cavity.depth) return false;
  // From the centre of the cavity's corner arc to the centre of the contents' corner arc.
  const dx = contents.width / 2 - contents.corner - (cavity.width / 2 - cavity.radius);
  const dy = contents.depth / 2 - contents.corner - (cavity.depth / 2 - cavity.radius);
  // Not reaching past the arc's centre on one axis: only the straight side matters.
  if (dx <= 0 || dy <= 0) return true;
  return Math.hypot(dx, dy) + contents.corner <= cavity.radius + 1e-9;
}

/** Inside size from the thing's own size plus a little room, mm. */
const inner = (width: number, depth: number, height: number): Partial<BoxParams> => ({
  innerWidth: width,
  innerDepth: depth,
  innerHeight: height,
});

/**
 * A grid of built-in compartments, each `cellWidth` × `cellDepth` mm inside, in a box
 * `height` mm high inside. The walls between them are `wallHeight` mm high; 0 makes
 * them as high as the inside allows.
 */
function compartments(
  columns: number,
  rows: number,
  cellWidth: number,
  cellDepth: number,
  height: number,
  wallHeight = 0,
): Partial<BoxParams> {
  const wall = 1.2;
  return {
    ...inner(columns * cellWidth + (columns - 1) * wall, rows * cellDepth + (rows - 1) * wall, height),
    dividers: true,
    dividerFixed: true,
    dividerColumns: columns,
    dividerRows: rows,
    dividerWall: wall,
    dividerHeight: wallHeight,
    cornerRadius: 3,
  };
}

/** Square compartments for things that stand upright; the walls are low enough to grip the tops. */
const cells = (columns: number, rows: number, cell: number, height: number): Partial<BoxParams> =>
  compartments(columns, rows, cell, cell, height, Math.round(height * 0.6));

/**
 * A tray the size of a Gridfinity bin: 42 mm per unit less half a millimetre of
 * play, six height units tall. It has the outside size only, not the stepped foot
 * that locks a real bin into a baseplate.
 */
const gridTray = (unitsX: number, unitsY: number): Partial<BoxParams> => ({
  dimensionMode: 'outer',
  innerWidth: unitsX * 42 - 0.5,
  innerDepth: unitsY * 42 - 0.5,
  innerHeight: 42,
  lid: false,
  wall: 1.2,
  // The bins' outer corner radius is 3.75 mm; this is the cavity's.
  cornerRadius: 2.5,
  edgeRadius: 0.8,
});

export const PRESETS: readonly Preset[] = [
  // A deck of poker-size cards (63.5 × 88.9 mm, corners rounded 3 mm, about 18 mm thick), unsleeved.
  { id: 'cards', params: inner(66, 92, 20), holds: { width: 63.5, depth: 88.9, corner: 3 } },
  // Business cards with sharp corners, room for about fifty, in the two common sizes:
  // 85 × 55 mm (Europe) and 90 × 50 mm (Finland and the Nordic countries). Three
  // millimetres of room on every side, so the rounded corners are well clear of the
  // cards' corners and a finger gets in beside the stack.
  { id: 'businessCards', params: inner(91, 61, 20), holds: { width: 85, depth: 55, corner: 0 } },
  { id: 'businessCards90', params: inner(96, 56, 20), holds: { width: 90, depth: 50, corner: 0 } },
  // Eight AA cells (14.5 mm across, 50.5 mm long), standing in their own compartments.
  { id: 'aa', params: cells(4, 2, 15.5, 52), holds: { width: 14.5, depth: 14.5, corner: 7.25, perCompartment: true } },
  // Eight AAA cells (10.5 mm across, 44.5 mm long).
  { id: 'aaa', params: cells(4, 2, 11.5, 46), holds: { width: 10.5, depth: 10.5, corner: 5.25, perCompartment: true } },
  // SD cards, 32 × 24 × 2.1 mm, standing on their long edge; five side by side.
  { id: 'sdCards', params: { ...inner(34, 15, 26), cornerRadius: 3 }, holds: { width: 32, depth: 10.5, corner: 0 } },
  // microSD cards, 15 × 11 × 1 mm, lying in a small stack.
  { id: 'microSd', params: { ...inner(17, 13, 10), cornerRadius: 2 }, holds: { width: 15, depth: 11, corner: 0 } },
  // Nintendo Switch game cards, 31 × 21 × 3.3 mm, lying in a stack of ten.
  { id: 'switchGames', params: { ...inner(33, 23, 35), cornerRadius: 3 }, holds: { width: 31, depth: 21, corner: 0 } },
  // A dozen coloured pencils, 7.5 mm across and up to 180 mm long, in two layers of six.
  { id: 'pencils', params: inner(184, 50, 18), holds: { width: 180, depth: 45, corner: 0 } },
  // Small parts: eight compartments.
  {
    id: 'organizer',
    params: { ...inner(120, 80, 25), dividers: true, dividerFixed: true, dividerColumns: 4, dividerRows: 2, dividerHeight: 0 },
  },
  // A week of pills: seven compartments in a row, one per day.
  { id: 'pillWeek', params: compartments(7, 1, 20, 30, 20) },
  // Eighteen screwdriver bits standing on their shanks. The shank is the standard
  // 1/4" hex: 6.35 mm across the flats and 7.33 mm across the corners, whatever the
  // tip, so a square compartment of 7.6 mm takes any bit in any direction. The body
  // is low, 12 mm inside, so the bits stand out of it and can be picked by their
  // tips; the lid is tall and covers them. Closed, there is room for a 25 mm bit.
  {
    id: 'bits',
    params: { ...compartments(6, 3, 7.6, 7.6, 27, 0), lidHeadroom: 15 },
    // The hexagon lies inside a circle of its corner-to-corner size.
    holds: { width: 7.33, depth: 7.33, corner: 3.665, perCompartment: true },
  },
  // Guitar picks, about 26 × 31 mm and round all over, in a stack.
  { id: 'picks', params: inner(28, 33, 12), holds: { width: 26, depth: 31, corner: 8 } },
  // Six 16 mm dice, three by two.
  { id: 'dice', params: inner(52, 36, 18), holds: { width: 48, depth: 32, corner: 0 } },
  // Cotton pads, 65 mm across, in a stack: a round box, made by rounding the corners
  // all the way. With no straight sides, the lid's catches sit on the curve.
  { id: 'cottonPads', params: { ...inner(68, 68, 60), cornerRadius: 34 }, holds: { width: 65, depth: 65, corner: 32.5 } },
  // Cotton swabs, up to 85 mm long, lying in a narrow box.
  { id: 'cottonSwabs', params: inner(89, 32, 30), holds: { width: 85, depth: 24, corner: 2 } },
  // Lures and hooks: a low box of fifteen compartments.
  { id: 'tackle', params: compartments(5, 3, 28, 28, 18) },
  { id: 'grid1x1', params: gridTray(1, 1) },
  { id: 'grid2x1', params: gridTray(2, 1) },
  { id: 'grid2x2', params: gridTray(2, 2) },
  // A 1 kg filament spool: 200 mm across, 67 mm wide. Body and lid do not fit one
  // 256 mm plate side by side; they are printed one after the other.
  { id: 'spool', params: { ...inner(204, 204, 70), cornerRadius: 30 }, holds: { width: 200, depth: 200, corner: 100 } },
];

/** The parameters of a ready-made box, on top of the user's own starting values. */
export function presetParams(preset: Preset, base: BoxParams): BoxParams {
  return { ...base, ...PRESET_STYLE, ...preset.params };
}
