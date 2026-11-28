import { describe, expect, it } from 'vitest';
import { generateBox, resolveInnerSize } from '../src/box/geometry';
import { DEFAULT_BOX_PARAMS, validateBoxParams } from '../src/box/params';
import { PRESETS, PRESET_STYLE, fitsRounded, presetParams } from '../src/box/presets';
import { packBlocks } from '../src/export/plate';
import * as en from '../src/ui/lang/en';
import * as fi from '../src/ui/lang/fi';
import { CLEAN_TOPOLOGY, inspectTopology } from './helpers';

describe('ready-made boxes', () => {
  it('are valid as they are, build watertight and have a name in every language', () => {
    const ids = PRESETS.map((preset) => preset.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(Object.keys(fi.PRESET_NAMES).sort()).toEqual([...ids].sort());
    expect(Object.keys(en.PRESET_NAMES).sort()).toEqual([...ids].sort());
    for (const preset of PRESETS) {
      const params = presetParams(preset, { ...DEFAULT_BOX_PARAMS });
      // Nothing out of range: validation changes nothing.
      expect(validateBoxParams(params).adjusted, preset.id).toEqual([]);
      for (const arrangement of ['print', 'closed'] as const) {
        expect(inspectTopology(generateBox(params, arrangement).mesh), preset.id).toEqual(CLEAN_TOPOLOGY);
      }
    }
  });

  it('knows when rounded corners take the room of the contents', () => {
    // Sharp corners in a cavity rounded by 6 mm need about 1.8 mm of room a side.
    expect(fitsRounded({ width: 87, depth: 57, radius: 6 }, { width: 85, depth: 55, corner: 0 })).toBe(false);
    expect(fitsRounded({ width: 89, depth: 59, radius: 6 }, { width: 85, depth: 55, corner: 0 })).toBe(true);
    // Rounded contents need less; a round thing in a square needs none.
    expect(fitsRounded({ width: 66, depth: 92, radius: 6 }, { width: 63.5, depth: 88.9, corner: 3 })).toBe(true);
    expect(fitsRounded({ width: 14.5, depth: 14.5, radius: 3 }, { width: 14.5, depth: 14.5, corner: 7.25 })).toBe(true);
    // Too long or too wide never fits, and square corners take nothing.
    expect(fitsRounded({ width: 80, depth: 60, radius: 0 }, { width: 85, depth: 55, corner: 0 })).toBe(false);
    expect(fitsRounded({ width: 85, depth: 55, radius: 0 }, { width: 85, depth: 55, corner: 0 })).toBe(true);
  });

  it('are big enough for their contents after the rounded corners have taken their share', () => {
    const checked: string[] = [];
    for (const preset of PRESETS) {
      if (!preset.holds) continue;
      checked.push(preset.id);
      const params = presetParams(preset, { ...DEFAULT_BOX_PARAMS });
      const { layout } = generateBox(params);
      // A compartment in the box's corner has the cavity's rounding on one of its
      // corners; checking it as if all four were rounded is on the safe side.
      const room = preset.holds.perCompartment
        ? { width: layout.divider!.compartment.width, depth: layout.divider!.compartment.depth }
        : { width: layout.inner.width, depth: layout.inner.depth };
      expect(fitsRounded({ ...room, radius: params.cornerRadius }, preset.holds), preset.id).toBe(true);
    }
    // Every preset made for a particular thing is covered.
    expect(checked.length).toBeGreaterThanOrEqual(12);
  });

  it('share one look unless a preset has a reason to differ', () => {
    const cards = presetParams(PRESETS.find((preset) => preset.id === 'cards')!, { ...DEFAULT_BOX_PARAMS });
    expect(cards.cornerRadius).toBe(PRESET_STYLE.cornerRadius);
    expect(cards.edgeRadius).toBe(PRESET_STYLE.edgeRadius);
    expect(cards.flushLid).toBe(true);
    // The user's own filament and print settings are kept.
    const petg = presetParams(PRESETS[0], { ...DEFAULT_BOX_PARAMS, material: 'petgMatte', quality: 'fine' });
    expect(petg.material).toBe('petgMatte');
    expect(petg.quality).toBe('fine');
  });

  it('hold what they are named for', () => {
    const of = (id: string) => presetParams(PRESETS.find((preset) => preset.id === id)!, { ...DEFAULT_BOX_PARAMS });
    // A poker deck is 63.5 × 88.9 × about 18 mm.
    const cards = resolveInnerSize(of('cards'));
    expect(cards.width).toBeGreaterThan(63.5);
    expect(cards.depth).toBeGreaterThan(88.9);
    expect(cards.height).toBeGreaterThan(18);
    // An AA cell is 14.5 mm across and 50.5 mm long; AAA 10.5 and 44.5.
    for (const [id, across, long] of [['aa', 14.5, 50.5], ['aaa', 10.5, 44.5]] as const) {
      const { layout } = generateBox(of(id));
      expect(layout.divider?.fixed).toBe(true);
      expect(layout.divider!.columns * layout.divider!.rows).toBe(8);
      expect(layout.divider!.compartment.width).toBeGreaterThan(across + 0.3);
      expect(layout.divider!.compartment.depth).toBeGreaterThan(across + 0.3);
      expect(layout.inner.height).toBeGreaterThan(long);
      // The cells stand taller than the walls between them.
      expect(layout.divider!.size.height).toBeLessThan(long);
    }
    // A Switch game card is 31 × 21 × 3.3 mm; ten in a stack.
    const games = resolveInnerSize(of('switchGames'));
    expect(games.width).toBeGreaterThan(31);
    expect(games.depth).toBeGreaterThan(21);
    expect(games.height).toBeGreaterThan(33);
    // A 1/4" hex shank is 7.33 mm across its corners; eighteen bits stand in square
    // compartments just wide enough, in a box as high as a 25 mm bit.
    const bits = generateBox(of('bits')).layout;
    expect(bits.divider!.columns * bits.divider!.rows).toBe(18);
    for (const side of [bits.divider!.compartment.width, bits.divider!.compartment.depth]) {
      expect(side).toBeGreaterThan(7.33);
      // Snug: the bit must not lean over.
      expect(side).toBeLessThan(8);
    }
    expect(bits.inner.height).toBeGreaterThan(25);
    // The walls are low enough to grip the bits by their tips.
    expect(bits.divider!.size.height).toBeLessThan(15);
    // One compartment for each day of the week.
    const week = generateBox(of('pillWeek')).layout.divider!;
    expect(week.columns).toBe(7);
    expect(week.rows).toBe(1);
    expect(week.fixed).toBe(true);
    // A microSD card is 15 × 11 mm, a pick about 26 × 31 mm, a die 16 mm.
    const micro = resolveInnerSize(of('microSd'));
    expect(micro.width).toBeGreaterThan(15);
    expect(micro.depth).toBeGreaterThan(11);
    const picks = resolveInnerSize(of('picks'));
    expect(picks.width).toBeGreaterThan(26);
    expect(picks.depth).toBeGreaterThan(31);
    const dice = resolveInnerSize(of('dice'));
    expect(dice.width).toBeGreaterThan(3 * 16);
    expect(dice.depth).toBeGreaterThan(2 * 16);
    expect(dice.height).toBeGreaterThan(16);
    expect(generateBox(of('tackle')).layout.divider!.columns * 3).toBe(15);
    // A Gridfinity unit is 42 mm; bins are half a millimetre smaller.
    const grid = generateBox(of('grid2x1')).layout;
    expect(grid.closed.width).toBeCloseTo(83.5, 6);
    expect(grid.closed.depth).toBeCloseTo(41.5, 6);
    expect(grid.hasLid).toBe(false);
    // A 1 kg spool is 200 mm across and 67 mm wide.
    const spool = resolveInnerSize(of('spool'));
    expect(Math.min(spool.width, spool.depth)).toBeGreaterThan(200);
    expect(spool.height).toBeGreaterThan(67);
  });
});

describe('laying boxes out on the plate', () => {
  const plate = { width: 256, depth: 256 };

  it('sets blocks in rows without overlap, centred on the plate', () => {
    const blocks = [
      { width: 100, depth: 60 },
      { width: 100, depth: 80 },
      { width: 100, depth: 50 },
      { width: 40, depth: 40 },
    ];
    const layout = packBlocks(blocks, plate, 8);
    expect(layout.fits).toBe(true);
    // Two fit in a row of 256 mm (100 + 8 + 100); the third starts a new row.
    expect(layout.centres[0].y).toBe(layout.centres[1].y - 10);
    expect(layout.centres[2].y).toBeGreaterThan(layout.centres[1].y);
    const rect = (k: number) => ({
      x0: layout.centres[k].x - blocks[k].width / 2,
      x1: layout.centres[k].x + blocks[k].width / 2,
      y0: layout.centres[k].y - blocks[k].depth / 2,
      y1: layout.centres[k].y + blocks[k].depth / 2,
    });
    for (let a = 0; a < blocks.length; a++) {
      for (let b = a + 1; b < blocks.length; b++) {
        const A = rect(a);
        const B = rect(b);
        const apart = A.x1 + 7.99 <= B.x0 || B.x1 + 7.99 <= A.x0 || A.y1 + 7.99 <= B.y0 || B.y1 + 7.99 <= A.y0;
        expect(apart, `${a} and ${b}`).toBe(true);
      }
    }
    const xs = blocks.flatMap((_, k) => [rect(k).x0, rect(k).x1]);
    expect(Math.min(...xs) + Math.max(...xs)).toBeCloseTo(0, 6);
  });

  it('says when they do not all fit, and still overlaps nothing', () => {
    const many = Array.from({ length: 9 }, () => ({ width: 120, depth: 100 }));
    const layout = packBlocks(many, plate, 8);
    expect(layout.fits).toBe(false);
    expect(new Set(layout.centres.map((c) => `${c.x},${c.y}`)).size).toBe(9);
    // One block wider than the plate still gets a row of its own.
    expect(packBlocks([{ width: 300, depth: 50 }], plate, 8).fits).toBe(false);
    expect(packBlocks([], plate, 8)).toEqual({ centres: [], width: 0, depth: 0, fits: true });
  });
});
