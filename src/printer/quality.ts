// Print quality and surface options that go into the Bambu Studio project.

import { nozzleDiameter } from './printers';
import type { Nozzle } from './types';

export type Quality = 'standard' | 'fine';
/** Smooth, or fuzzy skin in three strengths. `fuzzy` is the middle one. */
export type Surface = 'smooth' | 'fuzzyLight' | 'fuzzy' | 'fuzzyHeavy';

/** Outer wall speed for the fine quality, mm/s. Slower outer walls ring less and look more even. */
export const FINE_OUTER_WALL_SPEED = 80;

export interface FuzzySkin {
  /**
   * How far the slicer lets the outer wall wander outward, mm: the depth of the
   * texture. The box geometry widens its clearance by the same amount so the lid
   * still fits.
   */
  thickness: number;
  /** Average distance between the jitter points along the wall, mm: the grain size. */
  pointDistance: number;
  /** Relative strength of the grain shown in the preview, 0…1. */
  previewStrength: number;
}

/**
 * Fuzzy skin strengths. Thickness is what makes the surface rough: 0.1 mm gives a
 * fine matte texture, 0.3 mm (Bambu Studio's default) a coarse, sandy one.
 */
const FUZZY_LEVELS: Record<Exclude<Surface, 'smooth'>, FuzzySkin> = {
  fuzzyLight: { thickness: 0.1, pointDistance: 0.4, previewStrength: 0.3 },
  fuzzy: { thickness: 0.2, pointDistance: 0.6, previewStrength: 0.6 },
  fuzzyHeavy: { thickness: 0.3, pointDistance: 0.8, previewStrength: 1 },
};

/** Fuzzy skin settings for a surface choice, or null for a smooth surface. */
export function fuzzySkin(surface: Surface): FuzzySkin | null {
  return surface === 'smooth' ? null : FUZZY_LEVELS[surface];
}

/** Layer height for the fine quality: 30 % of the nozzle, which Bambu has a preset for on every nozzle. */
export function fineLayerHeight(nozzle: Nozzle): number {
  return Math.round(nozzleDiameter(nozzle) * 0.3 * 100) / 100;
}
