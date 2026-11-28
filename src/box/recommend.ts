// Recommended wall and floor thickness for a box.
//
// The rule of thumb for FDM: side walls should be a whole number of extrusion lines
// (so they print as perimeters only, with no thin gap or infill), and the floor and
// lid a whole number of layers. Larger boxes get more of both. The lid's skirt is as
// thick as the wall and has to flex for the snap, so the wall is kept moderate.

import type { BoxSize } from './geometry';

export interface ThicknessRecommendation {
  /** Side wall, mm. */
  wall: number;
  /** Floor and lid plate, mm. */
  floor: number;
  /** Number of extrusion lines in the wall and layers in the floor. */
  lines: number;
  layers: number;
}

/** Rounds to 0.1 mm, the step of the thickness controls. */
const tenth = (value: number): number => Math.round(value * 10) / 10;

/**
 * @param closed outside size of the closed box
 * @param flushLid on a flush box the body wall is two walls plus the clearance, so one line fewer is enough
 */
export function recommendThickness(
  closed: BoxSize,
  lineWidth: number,
  layerHeight: number,
  flushLid: boolean,
): ThicknessRecommendation {
  const largest = Math.max(closed.width, closed.depth, closed.height);
  let lines = largest < 60 ? 3 : largest <= 150 ? 4 : 5;
  if (flushLid) lines = Math.max(3, lines - 1);
  const floorTarget = largest < 60 ? 1.0 : largest <= 150 ? 1.2 : 1.6;
  // At least four layers, whatever the layer height.
  const layers = Math.max(4, Math.round(floorTarget / layerHeight));
  return { wall: tenth(lines * lineWidth), floor: tenth(layers * layerHeight), lines, layers };
}
