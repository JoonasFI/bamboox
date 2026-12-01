// Parameters of the snap-fit box tool. All lengths are millimetres.

import { DEFAULT_FILAMENT_ID, filamentIds } from '../printer/filaments';
import type { Material } from '../printer/types';
import type { Quality, Surface } from '../printer/quality';
import { LID_TEXT_MAX, cleanText } from './text';

/** Whether the width, depth and height controls give the cavity or the closed outside. */
export type DimensionMode = 'inner' | 'outer';

export interface BoxParams {
  dimensionMode: DimensionMode;
  // Inside dimensions (the usable space)
  // Width, depth and height: the cavity in 'inner' mode, the closed outside in 'outer'
  // mode. The keys keep their names so saved designs still load.
  innerWidth: number;
  innerDepth: number;
  innerHeight: number;
  cornerRadius: number;
  // Grid: round the outside of the closed box up to whole grid steps
  gridSnap: boolean;
  gridSize: number;
  // Walls
  wall: number;
  floor: number;
  /** A small raised infinity sign inside the lid (or on the floor of a tray): the maker's mark. */
  stamp: boolean;
  /** Whether the box has a lid at all; without one it is an open tray. */
  lid: boolean;
  /** Lid flush with the body: the body's rim is recessed by the lid's skirt. */
  flushLid: boolean;
  /**
   * Room inside the lid: the body's rim is this much lower and the lid's skirt this
   * much longer, so the contents stand out of the open body. The closed box is the same size.
   */
  lidHeadroom: number;
  /** Text sunk into the top of the lid; empty for none. */
  lidText: string;
  /** A round hole in the middle of the lid, to pull it off with a finger. */
  fingerHole: boolean;
  /** Diameter of the finger hole. */
  fingerHoleDiameter: number;
  /** Rounding of the bottom edge of the body and the top edge of the lid; 0 leaves all edges sharp. */
  edgeRadius: number;
  /** Width of the visible seam between lid and body on a flush box. */
  seamGap: number;
  /** Wanted height of the lid (plate plus skirt). 0, or anything too low for the snap, means as low as possible. */
  lidHeight: number;
  // Snap fit
  clearance: number;
  snapDepth: number;
  // Dividers: a loose insert that splits the inside into compartments
  /** Whether the box has a divider insert at all. */
  dividers: boolean;
  /** Dividing walls built into the body instead of a loose insert. */
  dividerFixed: boolean;
  /** Compartments across the width; 1 means no dividing wall that way. */
  dividerColumns: number;
  /** Compartments across the depth. */
  dividerRows: number;
  /**
   * Where the dividing walls stand, as shares of the inside width (0–1), one per
   * wall. Used when there is one for every wall; otherwise the compartments are equal.
   */
  dividerColumnSplits: number[];
  /** The same across the depth. */
  dividerRowSplits: number[];
  /** Whether a dragged dividing wall makes the compartment beside it a whole number of grid steps. */
  dividerGridSnap: boolean;
  /** That grid's step; finer than the box's own grid, since compartments are small. */
  dividerGridSize: number;
  /** Thickness of the insert's walls. */
  dividerWall: number;
  /** Height of the insert; 0 means as high as the inside allows. */
  dividerHeight: number;
  /** Gap between the insert and the box's inner wall. */
  dividerClearance: number;
  // Printing
  material: Material;
  quality: Quality;
  surface: Surface;
  layerHeight: number;
  filamentDensity: number;
  filamentPrice: number;
}

export type BoxKey = keyof BoxParams;
export type BoxGroup = 'size' | 'walls' | 'snap' | 'dividers' | 'print';

export interface BoxNumberSpec {
  kind: 'number';
  group: BoxGroup;
  default: number;
  min: number;
  max: number;
  step: number;
}

export interface BoxBooleanSpec {
  kind: 'boolean';
  group: BoxGroup;
  default: boolean;
}

export interface BoxEnumSpec<T extends string> {
  kind: 'enum';
  group: BoxGroup;
  default: T;
  options: readonly T[];
}

/** A short list of numbers, e.g. the positions of the dividing walls. Not shown in the panel. */
export interface BoxListSpec {
  kind: 'numbers';
  group: BoxGroup;
  default: readonly number[];
  /** Range of each number. */
  min: number;
  max: number;
  maxLength: number;
}

/** A line of free text. */
export interface BoxTextSpec {
  kind: 'text';
  group: BoxGroup;
  default: string;
  maxLength: number;
}

export type BoxSpec = BoxNumberSpec | BoxBooleanSpec | BoxEnumSpec<string> | BoxListSpec | BoxTextSpec;

type SpecFor<T> = [T] extends [number[]]
  ? BoxListSpec
  : [T] extends [number]
  ? BoxNumberSpec
  : [T] extends [boolean]
    ? BoxBooleanSpec
    : [T] extends [string]
      ? BoxEnumSpec<T>
      : never;

/** Parameters that hold free text; every other string is one of a list of options. */
type TextKey = 'lidText';

const num = (group: BoxGroup, def: number, min: number, max: number, step: number): BoxNumberSpec => ({
  kind: 'number',
  group,
  default: def,
  min,
  max,
  step,
});

export const BOX_SPEC: { [K in BoxKey]: K extends TextKey ? BoxTextSpec : SpecFor<BoxParams[K]> } = {
  dimensionMode: { kind: 'enum', group: 'size', default: 'inner', options: ['inner', 'outer'] },
  innerWidth: num('size', 60, 10, 240, 0.5),
  innerDepth: num('size', 40, 10, 240, 0.5),
  innerHeight: num('size', 30, 10, 240, 0.5),
  cornerRadius: num('size', 3, 0.5, 120, 0.5),
  gridSnap: { kind: 'boolean', group: 'size', default: false },
  gridSize: num('size', 10, 5, 50, 5),

  wall: num('walls', 1.6, 0.8, 5, 0.1),
  floor: num('walls', 1.2, 0.6, 5, 0.1),
  stamp: { kind: 'boolean', group: 'walls', default: true },
  lid: { kind: 'boolean', group: 'walls', default: true },
  flushLid: { kind: 'boolean', group: 'walls', default: false },
  lidText: { kind: 'text', group: 'walls', default: '', maxLength: LID_TEXT_MAX },
  fingerHole: { kind: 'boolean', group: 'walls', default: false },
  fingerHoleDiameter: num('walls', 20, 8, 60, 1),
  lidHeight: num('walls', 0, 0, 200, 0.5),
  lidHeadroom: num('walls', 0, 0, 200, 0.5),
  edgeRadius: num('walls', 1, 0, 5, 0.1),
  seamGap: num('walls', 0.5, 0.1, 1.5, 0.1),

  clearance: num('snap', 0.25, 0, 0.6, 0.05),
  snapDepth: num('snap', 0.45, 0.2, 1, 0.05),

  dividers: { kind: 'boolean', group: 'dividers', default: false },
  dividerFixed: { kind: 'boolean', group: 'dividers', default: false },
  dividerColumns: num('dividers', 2, 1, 8, 1),
  dividerRows: num('dividers', 2, 1, 8, 1),
  dividerColumnSplits: { kind: 'numbers', group: 'dividers', default: [], min: 0.01, max: 0.99, maxLength: 7 },
  dividerRowSplits: { kind: 'numbers', group: 'dividers', default: [], min: 0.01, max: 0.99, maxLength: 7 },
  dividerGridSnap: { kind: 'boolean', group: 'dividers', default: true },
  dividerGridSize: num('dividers', 1, 0.5, 20, 0.5),
  dividerWall: num('dividers', 1.2, 0.8, 3, 0.1),
  dividerHeight: num('dividers', 0, 0, 240, 0.5),
  dividerClearance: num('dividers', 0.3, 0.1, 1, 0.05),

  material: {
    kind: 'enum',
    group: 'print',
    default: DEFAULT_FILAMENT_ID,
    // Every known filament is valid in a design, also one whose pack is switched
    // off; the panel offers only the enabled ones.
    get options(): readonly string[] {
      return filamentIds();
    },
  },
  quality: { kind: 'enum', group: 'print', default: 'standard', options: ['standard', 'fine'] },
  surface: { kind: 'enum', group: 'print', default: 'smooth', options: ['smooth', 'fuzzyLight', 'fuzzy', 'fuzzyHeavy'] },
  layerHeight: num('print', 0.2, 0.05, 0.6, 0.01),
  filamentDensity: num('print', 1.26, 0.8, 2, 0.01),
  filamentPrice: num('print', 15.99, 0, 200, 0.01),
};

export const BOX_KEYS = Object.keys(BOX_SPEC) as BoxKey[];

function buildDefaults(): BoxParams {
  const out: Record<string, unknown> = {};
  for (const key of BOX_KEYS) out[key] = BOX_SPEC[key].default;
  return out as unknown as BoxParams;
}

export const DEFAULT_BOX_PARAMS: Readonly<BoxParams> = Object.freeze(buildDefaults());

export interface BoxValidation {
  params: BoxParams;
  /** Keys whose value was replaced or clamped. */
  adjusted: BoxKey[];
}

/** Returns a complete, in-range parameter set. Never throws. */
export function validateBoxParams(input: Partial<Record<BoxKey, unknown>>): BoxValidation {
  const out: Record<string, unknown> = {};
  const adjusted: BoxKey[] = [];
  for (const key of BOX_KEYS) {
    const spec: BoxSpec = BOX_SPEC[key];
    const raw = input[key];
    if (spec.kind === 'numbers') {
      // Always a fresh array, so designs never share one.
      const ok =
        Array.isArray(raw) &&
        raw.length <= spec.maxLength &&
        raw.every((item) => typeof item === 'number' && Number.isFinite(item));
      const list = ok ? (raw as number[]).map((item) => Math.min(spec.max, Math.max(spec.min, item))) : [...spec.default];
      out[key] = list.sort((a, b) => a - b);
      if (raw !== undefined && (!ok || list.some((item, k) => item !== (raw as number[])[k]))) adjusted.push(key);
    } else if (raw === undefined) {
      out[key] = spec.default;
    } else if (spec.kind === 'number') {
      const ok = typeof raw === 'number' && Number.isFinite(raw);
      const value = ok ? Math.min(spec.max, Math.max(spec.min, raw)) : spec.default;
      out[key] = value;
      if (value !== raw) adjusted.push(key);
    } else if (spec.kind === 'boolean') {
      out[key] = typeof raw === 'boolean' ? raw : spec.default;
      if (typeof raw !== 'boolean') adjusted.push(key);
    } else if (spec.kind === 'text') {
      const value = typeof raw === 'string' ? cleanText(raw) : spec.default;
      out[key] = value;
      if (value !== raw) adjusted.push(key);
    } else if (typeof raw === 'string' && spec.options.includes(raw)) {
      out[key] = raw;
    } else {
      out[key] = spec.default;
      adjusted.push(key);
    }
  }
  // Designs saved before the switch existed had dividers whenever they asked for
  // more than one compartment.
  if (input.dividers === undefined && (input.dividerColumns !== undefined || input.dividerRows !== undefined)) {
    out.dividers = (out.dividerColumns as number) > 1 || (out.dividerRows as number) > 1;
  }
  return { params: out as unknown as BoxParams, adjusted };
}
