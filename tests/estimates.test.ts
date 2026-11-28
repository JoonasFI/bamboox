import { describe, expect, it } from 'vitest';
import { generateBox } from '../src/box/geometry';
import { DEFAULT_BOX_PARAMS, type BoxParams } from '../src/box/params';
import { aabbOf, boundingBox, fitsBuildVolume, meshVolume } from '../src/geometry/analysis';
import type { MeshData } from '../src/geometry/mesh';
import { estimateSolidPrintTime, type SpeedSettings } from '../src/geometry/printTime';

/** An axis-aligned cuboid from the origin, wound counter-clockwise seen from outside. */
function cuboid(x: number, y: number, z: number): MeshData {
  const positions = new Float32Array([0, 0, 0, x, 0, 0, x, y, 0, 0, y, 0, 0, 0, z, x, 0, z, x, y, z, 0, y, z]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ]);
  return { positions, indices };
}

describe('mesh measurements', () => {
  it('measures the volume and bounding box of a cuboid', () => {
    const mesh = cuboid(10, 20, 30);
    expect(meshVolume(mesh)).toBeCloseTo(6000, 6);
    expect(boundingBox(mesh)).toEqual({ sizeX: 10, sizeY: 20, sizeZ: 30 });
    expect(aabbOf(mesh.positions)).toEqual({ min: [0, 0, 0], max: [10, 20, 30] });
  });

  it('gives a negative volume when the triangles face inwards', () => {
    const mesh = cuboid(10, 20, 30);
    const flipped = mesh.indices.slice();
    for (let t = 0; t < flipped.length; t += 3) [flipped[t + 1], flipped[t + 2]] = [flipped[t + 2], flipped[t + 1]];
    expect(meshVolume({ positions: mesh.positions, indices: flipped })).toBeCloseTo(-6000, 6);
  });
});

describe('build volume', () => {
  const p2s = { width: 256, depth: 256, height: 256 };

  it('accepts a model that exactly fills the volume', () => {
    expect(fitsBuildVolume(boundingBox(cuboid(256, 256, 256)), p2s)).toBe(true);
    // Float32 rounding must not push an exact fit over the limit.
    expect(fitsBuildVolume({ sizeX: 256.0005, sizeY: 256, sizeZ: 256 }, p2s)).toBe(true);
  });

  it('rejects a model that is too wide, too deep or too tall', () => {
    expect(fitsBuildVolume(boundingBox(cuboid(257, 100, 100)), p2s)).toBe(false);
    expect(fitsBuildVolume(boundingBox(cuboid(100, 257, 100)), p2s)).toBe(false);
    expect(fitsBuildVolume(boundingBox(cuboid(100, 100, 257)), p2s)).toBe(false);
  });

  it('judges the box in its print layout, body and lid side by side', () => {
    const box = (overrides: Partial<BoxParams>): BoxParams => ({ ...DEFAULT_BOX_PARAMS, ...overrides });
    expect(fitsBuildVolume(boundingBox(generateBox(box({})).mesh), p2s)).toBe(true);
    // Each part alone fits, but not both next to each other.
    const wide = generateBox(box({ innerWidth: 150 }));
    expect(wide.layout.body.width).toBeLessThan(256);
    expect(fitsBuildVolume(boundingBox(wide.mesh), p2s)).toBe(false);
  });
});

describe('print time estimate', () => {
  const base: SpeedSettings = {
    lineWidth: 0.5,
    layerHeight: 0.2,
    maxFlow: 1000,
    wallSpeed: 100,
    minLayerTime: 0,
    prepareTime: 0,
  };
  const volume = 6000;
  const height = 30;
  /** Path length when the whole volume is extruded as a 0.5 × 0.2 mm line. */
  const path = volume / (0.5 * 0.2);
  /** Seconds of printing behind an estimate, without the fixed parts and the motion allowance. */
  const printing = (seconds: number, prepareTime = 0): number => (seconds - 55 - prepareTime) / 1.15;

  it('extrudes the volume at 60 % of the wall speed', () => {
    expect(printing(estimateSolidPrintTime(volume, height, base))).toBeCloseTo(path / 60, 6);
  });

  it('is limited by volumetric flow', () => {
    // 2 mm³/s through a 0.5 × 0.2 mm line allows only 20 mm/s.
    const t = estimateSolidPrintTime(volume, height, { ...base, maxFlow: 2 });
    expect(printing(t)).toBeCloseTo(path / (20 * 0.6), 6);
  });

  it('never prints a layer faster than the minimum layer time', () => {
    const t = estimateSolidPrintTime(volume, height, { ...base, minLayerTime: 60 });
    expect(printing(t)).toBeCloseTo((height / 0.2) * 60, 6);
    // A minimum the layers already exceed changes nothing.
    expect(estimateSolidPrintTime(volume, height, { ...base, minLayerTime: 1 })).toBe(
      estimateSolidPrintTime(volume, height, base),
    );
  });

  it('a slower outer wall stretches only its share of the path', () => {
    // Outer wall at half speed: 35 % of the path takes twice as long.
    const t = estimateSolidPrintTime(volume, height, { ...base, outerWallSpeed: base.wallSpeed / 2 });
    expect(printing(t)).toBeCloseTo((path / 60) * 1.35, 6);
    // An outer wall speed above the wall speed changes nothing.
    expect(estimateSolidPrintTime(volume, height, { ...base, outerWallSpeed: 9999 })).toBe(
      estimateSolidPrintTime(volume, height, base),
    );
  });

  it('adds the preparation time and the start and end moves', () => {
    expect(estimateSolidPrintTime(0, 0, base)).toBe(55);
    const t = estimateSolidPrintTime(volume, height, { ...base, prepareTime: 370 });
    expect(printing(t, 370)).toBeCloseTo(path / 60, 6);
  });

  it('treats a negative volume as empty and grows with volume', () => {
    expect(estimateSolidPrintTime(-5, 0, base)).toBe(55);
    expect(estimateSolidPrintTime(2 * volume, height, base)).toBeGreaterThan(estimateSolidPrintTime(volume, height, base));
  });
});
