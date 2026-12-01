import { describe, expect, it } from 'vitest';
import { FONT } from '../src/box/fontData';
import { generateBox } from '../src/box/geometry';
import { DEFAULT_BOX_PARAMS, validateBoxParams, type BoxParams } from '../src/box/params';
import { CAP_HEIGHT, LID_TEXT_MAX, cleanText, missingGlyphs, outlineText, placeText, textReach, textSize } from '../src/box/text';
import { decodeShare, encodeShare } from '../src/export/share';
import { meshVolume } from '../src/geometry/analysis';
import { CLEAN_TOPOLOGY, inspectTopology } from './helpers';

const box = (overrides: Partial<BoxParams> = {}): BoxParams => ({ ...DEFAULT_BOX_PARAMS, ...overrides });

/** Signed area of a flat x, y loop: positive when counter-clockwise. */
const area = (loop: number[]): number => {
  let sum = 0;
  for (let i = 0; i < loop.length; i += 2) {
    const j = (i + 2) % loop.length;
    sum += loop[i] * loop[j + 1] - loop[j] * loop[i + 1];
  }
  return sum / 2;
};

describe('typeface data', () => {
  it('covers Finnish and English text', () => {
    expect(FONT.name).toBe('Jost Medium');
    expect(missingGlyphs('Ruuvit 4 mm, Äiti & Öljy: 100 % – Å!')).toEqual([]);
    expect(missingGlyphs('a→b→a')).toEqual(['→']);
  });

  it('has an outer loop turning counter-clockwise and holes turning clockwise in every glyph', () => {
    for (const glyph of Object.values(FONT.glyphs)) {
      for (const [outer, ...holes] of glyph.s) {
        expect(area(outer)).toBeGreaterThan(0);
        for (const hole of holes) expect(area(hole)).toBeLessThan(0);
      }
    }
  });
});

describe('text layout', () => {
  it('sets letters side by side and kerns them', () => {
    const one = outlineText('A');
    const two = outlineText('AV');
    expect(one).not.toBeNull();
    expect(two).not.toBeNull();
    // An A and a V tuck under each other.
    const loose = FONT.glyphs.A.a + (FONT.glyphs.V.a - 0);
    expect((two?.maxX ?? 0) - (two?.minX ?? 0)).toBeLessThan(loose);
    expect(FONT.kerning.AV).toBeLessThan(0);
    expect(outlineText('   ')).toBeNull();
    expect(outlineText('→')).toBeNull();
  });

  it('places the text centred on its capitals, and mirrored without turning its loops inside out', () => {
    const outline = outlineText('Hb');
    if (!outline) throw new Error('no outline');
    const size = textSize(outline, 10);
    for (const mirrored of [false, true]) {
      const shapes = placeText(outline, 10, 5, -3, mirrored);
      const xs = shapes.flatMap((shape) => shape.loops.flatMap((loop) => loop.filter((_, k) => k % 2 === 0)));
      const ys = shapes.flatMap((shape) => shape.loops.flatMap((loop) => loop.filter((_, k) => k % 2 === 1)));
      expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(5, 9);
      // The H stands on the baseline and is exactly as tall as a capital: its middle is the anchor.
      const capYs = shapes[0].loops[0].filter((_, k) => k % 2 === 1);
      expect((Math.min(...capYs) + Math.max(...capYs)) / 2).toBeCloseTo(-3, 9);
      expect(Math.max(...ys)).toBeCloseTo(-3 + textReach(outline, 10).up, 9);
      expect(Math.min(...ys)).toBeCloseTo(-3 - textReach(outline, 10).down, 9);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(size.width, 9);
      for (const shape of shapes) {
        expect(area(shape.loops[0])).toBeGreaterThan(0);
        for (const hole of shape.loops.slice(1)) expect(area(hole)).toBeLessThan(0);
      }
    }
    // The capital H is on the left as read, and on the right when mirrored.
    const leftmost = (mirrored: boolean): number => Math.min(...placeText(outline, 10, 0, 0, mirrored)[0].loops[0].filter((_, k) => k % 2 === 0));
    expect(leftmost(false)).toBeLessThan(0);
    expect(leftmost(true)).toBeGreaterThan(-size.width / 2 + 1);
  });

  it('cleans what is typed', () => {
    expect(cleanText('Ruuvit\t4\nmm')).toBe('Ruuvit 4 mm');
    expect(cleanText('x'.repeat(100))).toHaveLength(LID_TEXT_MAX);
    expect(validateBoxParams({ lidText: 42 }).params.lidText).toBe('');
    expect(validateBoxParams({ lidText: 'Ääkköset' }).params.lidText).toBe('Ääkköset');
    expect(validateBoxParams({}).params.lidText).toBe('');
  });
});

describe('text on the lid', () => {
  const CASES: Record<string, Partial<BoxParams>> = {
    default: {},
    'letters that line up': { lidText: 'LEHTI ELLI' },
    'accents and signs': { lidText: 'Äiti & Öljy: 100 % – Å!', innerWidth: 120 },
    'one letter': { lidText: 'O' },
    'one dot': { lidText: '.' },
    long: { lidText: 'Ruuvit ja mutterit M3–M8, aluslevyt', innerWidth: 200, innerDepth: 60 },
    flush: { flushLid: true },
    'finger hole': { fingerHole: true, innerWidth: 80, innerDepth: 70 },
    round: { innerWidth: 68, innerDepth: 68, innerHeight: 60, cornerRadius: 34 },
    'round, flush, finger hole': { innerWidth: 90, innerDepth: 90, cornerRadius: 45, flushLid: true, fingerHole: true },
    'thin lid': { floor: 0.6, wall: 0.8 },
    'thick lid, sharp edges': { floor: 5, wall: 5, edgeRadius: 0 },
    huge: { innerWidth: 240, innerDepth: 240, cornerRadius: 30 },
    'tall and narrow': { innerWidth: 30, innerDepth: 120, lidText: 'Kynät' },
    'with dividers and no stamp': { dividers: true, stamp: false },
  };

  for (const [name, overrides] of Object.entries(CASES)) {
    it(`is watertight: ${name}`, () => {
      const p = box({ lidText: 'Ruuvit 4 mm', ...overrides });
      for (const arrangement of ['print', 'closed'] as const) {
        const result = generateBox(p, arrangement);
        expect(result.layout.lidText).toBe(true);
        expect(inspectTopology(result.mesh)).toEqual(CLEAN_TOPOLOGY);
        for (const piece of result.pieces) expect(inspectTopology(piece.mesh)).toEqual(CLEAN_TOPOLOGY);
        // Shown closed, a loose insert is inside the box and not in the mesh.
        if (arrangement === 'print') expect(meshVolume(result.mesh)).toBeCloseTo(result.volumeMm3, 0);
      }
    });
  }

  it('can sink every glyph of the typeface', () => {
    for (const char of Object.keys(FONT.glyphs)) {
      if (char === ' ') continue;
      const result = generateBox(box({ lidText: `${char}H${char}` }));
      expect(result.layout.lidText, char).toBe(true);
      expect(inspectTopology(result.mesh), char).toEqual(CLEAN_TOPOLOGY);
    }
  });

  it('takes away the plastic of the letters and nothing else', () => {
    const p = box({ lidText: 'HI', innerWidth: 80, innerDepth: 50 });
    const plain = generateBox(box({ ...p, lidText: '' }));
    const result = generateBox(p);
    expect(plain.layout.lidText).toBe(false);
    const outline = outlineText('HI');
    if (!outline) throw new Error('no outline');
    const em = result.layout.lidTextCap / CAP_HEIGHT;
    const ink = outline.shapes.reduce((sum, shape) => sum + shape.reduce((s, loop) => s + area(loop), 0), 0) * (em / 1000) ** 2;
    // 0.4 mm deep.
    expect(plain.volumeMm3 - result.volumeMm3).toBeCloseTo(ink * 0.4, 1);
    // The outside of the box is the same.
    expect(result.layout.closed).toEqual(plain.layout.closed);
    expect(result.parts).toEqual(plain.parts);
  });

  it('sizes the text to the lid', () => {
    const small = generateBox(box({ lidText: 'Ruuvit', innerWidth: 40, innerDepth: 30 })).layout.lidTextCap;
    const large = generateBox(box({ lidText: 'Ruuvit', innerWidth: 120, innerDepth: 90 })).layout.lidTextCap;
    expect(small).toBeGreaterThan(3);
    expect(large).toBeGreaterThan(2.5 * small);
    // Capitals are at most 28 % of the lid's depth.
    expect(large).toBeLessThanOrEqual(0.28 * 90 + 1e-9);
    // A long text is limited by the width instead.
    const long = generateBox(box({ lidText: 'Ruuvit ja mutterit', innerWidth: 120, innerDepth: 90 })).layout.lidTextCap;
    expect(long).toBeLessThan(large);
  });

  it('leaves the text out when it cannot be read, and on a box without a lid', () => {
    const cramped = generateBox(box({ lidText: 'Ruuvit ja mutterit M3–M8', innerWidth: 20, innerDepth: 20 }));
    expect(cramped.layout.lidText).toBe(false);
    expect(cramped.layout.lidTextCap).toBe(0);
    expect(inspectTopology(cramped.mesh)).toEqual(CLEAN_TOPOLOGY);
    const plain = generateBox(box({ innerWidth: 20, innerDepth: 20 }));
    expect(cramped.mesh.positions).toEqual(plain.mesh.positions);
    expect(generateBox(box({ lidText: 'Ruuvit', lid: false })).layout.lidText).toBe(false);
    expect(generateBox(box({ lidText: '→' })).layout.lidText).toBe(false);
  });

  it('keeps the text in front of the finger hole and inside the lid', () => {
    const p = box({ lidText: 'Ruuvit', fingerHole: true, innerWidth: 80, innerDepth: 70 });
    const result = generateBox(p, 'closed');
    const lid = result.pieces[1].mesh.positions;
    const top = result.layout.closed.height;
    let maxY = -Infinity;
    let minY = Infinity;
    let maxX = 0;
    let sunk = 0;
    for (let v = 0; v < lid.length; v += 3) {
      // The floors of the letters are the only vertices just below the top face.
      if (Math.abs(lid[v + 2] - (top - 0.4)) < 1e-4) {
        sunk++;
        maxY = Math.max(maxY, lid[v + 1]);
        minY = Math.min(minY, lid[v + 1]);
        maxX = Math.max(maxX, Math.abs(lid[v]));
      }
    }
    expect(sunk).toBeGreaterThan(20);
    expect(maxY).toBeLessThan(-result.layout.fingerHole / 2);
    expect(minY).toBeGreaterThan(-35);
    expect(maxX).toBeLessThan(40);
  });

  it('does not let a tail below the line lift the word', () => {
    // The J of Jost hangs below the baseline; the other capitals must stay where they are without it.
    const capitalsY = (text: string): [number, number] => {
      const p = box({ lidText: text, innerWidth: 100, innerDepth: 60 });
      const result = generateBox(p, 'closed');
      const lid = result.pieces[1].mesh.positions;
      const floor = result.layout.closed.height - 0.4;
      // Flat-topped letters only on the left (round ones overshoot the line): the J is at the far right.
      let min = Infinity;
      let max = -Infinity;
      for (let v = 0; v < lid.length; v += 3) {
        if (Math.abs(lid[v + 2] - floor) < 1e-4 && lid[v] < -15) {
          min = Math.min(min, lid[v + 1]);
          max = Math.max(max, lid[v + 1]);
        }
      }
      return [min, max];
    };
    const plain = capitalsY('HIIII');
    const tailed = capitalsY('HIIIJ');
    expect(plain[0] + plain[1]).toBeCloseTo(0, 3);
    expect(tailed[0] + tailed[1]).toBeCloseTo(0, 3);
  });

  it('centres a text of small letters on the height of a small letter', () => {
    const middle = (text: string): number | undefined => outlineText(text)?.middle;
    expect(middle('ruuvit')).toBe(FONT.xHeight / 2);
    expect(middle('ruuvit, mutterit & öljy')).toBe(FONT.xHeight / 2);
    expect(middle('Ruuvit')).toBe(FONT.capHeight / 2);
    expect(middle('ruuvit 4 mm')).toBe(FONT.capHeight / 2);
    expect(middle('ÄITI')).toBe(FONT.capHeight / 2);
    // Signs alone are set like capitals.
    expect(middle('& – !')).toBe(FONT.capHeight / 2);
    expect(FONT.xHeight).toBeGreaterThan(0.5 * FONT.capHeight);
    expect(FONT.xHeight).toBeLessThan(FONT.capHeight);

    // On the lid, the x is in the middle whether or not a g hangs beside it.
    const xMiddle = (text: string): number => {
      const result = generateBox(box({ lidText: text, innerWidth: 100, innerDepth: 60 }), 'closed');
      const lid = result.pieces[1].mesh.positions;
      const floor = result.layout.closed.height - 0.4;
      let min = Infinity;
      let max = -Infinity;
      for (let v = 0; v < lid.length; v += 3) {
        if (Math.abs(lid[v + 2] - floor) < 1e-4 && lid[v] < -15) {
          min = Math.min(min, lid[v + 1]);
          max = Math.max(max, lid[v + 1]);
        }
      }
      return (min + max) / 2;
    };
    expect(xMiddle('xvvvv')).toBeCloseTo(0, 3);
    expect(xMiddle('xvvvg')).toBeCloseTo(0, 3);
  });

  it('travels in a shared link', () => {
    const p = box({ lidText: 'Äiti & Öljy' });
    expect(decodeShare(encodeShare(p))?.params.lidText).toBe('Äiti & Öljy');
  });
});
