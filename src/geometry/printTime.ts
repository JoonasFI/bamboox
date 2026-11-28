// Rough print time estimate. Accelerations and travel are covered by a flat factor.
// The slicer's figure is authoritative.

/** Allowance for acceleration and travel on top of the ideal path time. */
const MOTION_OVERHEAD = 1.15;
/** Only part of the path runs at wall speed. */
const SPEED_FACTOR = 0.6;
/** Rough share of the path that is outer wall, the only part a slower outer wall affects. */
const OUTER_WALL_SHARE = 0.35;
/** Purge line, flushing and end-of-print moves, s. */
const START_END_TIME = 55;

export interface SpeedSettings {
  lineWidth: number;
  layerHeight: number;
  /** Maximum volumetric flow, mm³/s. */
  maxFlow: number;
  /** mm/s */
  wallSpeed: number;
  /** Outer wall speed in mm/s when it is set lower than `wallSpeed`; omit to use `wallSpeed`. */
  outerWallSpeed?: number;
  /** Cooling: minimum time per layer, s. */
  minLayerTime: number;
  /** Fixed time before printing starts (heating, calibration), s. */
  prepareTime: number;
}

/** Speed after capping by volumetric flow. */
function cappedSpeed(speed: number, s: SpeedSettings): number {
  return Math.min(speed, s.maxFlow / (s.lineWidth * s.layerHeight));
}

/**
 * Print time in seconds for a body printed solid, from its plastic volume and height.
 * It assumes the whole volume is extruded at a fixed share of the wall speed, and
 * that no layer is faster than the minimum layer time.
 */
export function estimateSolidPrintTime(volumeMm3: number, height: number, s: SpeedSettings): number {
  const path = Math.max(0, volumeMm3) / (s.lineWidth * s.layerHeight);
  const layers = Math.round(height / s.layerHeight);
  const speed = cappedSpeed(s.wallSpeed, s);
  // A slower outer wall stretches only the outer wall's share of the path.
  const outer = Math.min(speed, s.outerWallSpeed ?? speed);
  const slowdown = 1 + OUTER_WALL_SHARE * (speed / outer - 1);
  const printing = Math.max((path / (speed * SPEED_FACTOR)) * slowdown, layers * s.minLayerTime);
  return printing * MOTION_OVERHEAD + s.prepareTime + START_END_TIME;
}
