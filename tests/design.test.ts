import { describe, expect, it } from 'vitest';
import { DEFAULT_BOX_PARAMS, type BoxParams } from '../src/box/params';
import { boxFileBase, parseBoxDesign, readDesign, serializeDesign } from '../src/export/design';
import { decodeShare, encodeShare } from '../src/export/share';

const box = (overrides: Partial<BoxParams> = {}): BoxParams => ({ ...DEFAULT_BOX_PARAMS, ...overrides });
const file = (doc: object): string => JSON.stringify(doc);

describe('design file', () => {
  it('round-trips a box design exactly', () => {
    const p = box({ innerWidth: 80, snapDepth: 0.5, material: 'petgMatte', flushLid: true, gridSnap: true });
    const text = serializeDesign(p);
    expect(readDesign(text)?.tool).toBe('box');
    expect(parseBoxDesign(text)).toEqual({ params: p, adjusted: [], name: '' });
  });

  it('rejects text that is not a design from this app', () => {
    for (const text of ['', 'not json', 'null', '[1, 2]', file({ app: 'other', tool: 'box', params: {} })]) {
      expect(readDesign(text)).toBeNull();
      expect(parseBoxDesign(text)).toBeNull();
    }
    expect(parseBoxDesign(file({ app: 'vase-generator', tool: 'box' }))).toBeNull();
    expect(parseBoxDesign(file({ app: 'vase-generator', tool: 'box', params: null }))).toBeNull();
  });

  it('rejects designs of other tools, such as a vase from before the split', () => {
    const params = { height: 150, radius0: 40 };
    expect(parseBoxDesign(file({ app: 'vase-generator', version: 1, tool: 'vase', params }))).toBeNull();
    // The oldest vase files have no tool at all.
    expect(parseBoxDesign(file({ app: 'vase-generator', version: 1, params }))).toBeNull();
    expect(readDesign(file({ app: 'vase-generator', version: 1, params }))).toBeNull();
    expect(readDesign(file({ app: 'vase-generator', tool: 'lamp', params }))).toBeNull();
  });

  it('fills in missing keys, ignores unknown ones and repairs bad values', () => {
    const text = file({
      app: 'vase-generator',
      version: 99,
      tool: 'box',
      params: { innerWidth: 100, fromTheFuture: true, wall: 'thick', innerHeight: 5000 },
    });
    const parsed = parseBoxDesign(text);
    expect(parsed?.params).toEqual(box({ innerWidth: 100, innerHeight: 240 }));
    expect(parsed?.adjusted.sort()).toEqual(['innerHeight', 'wall']);
  });

  it('names the file after the inside size', () => {
    expect(boxFileBase(box())).toBe('box_60x40x30');
    expect(boxFileBase(box({ innerWidth: 80.5, innerDepth: 12, innerHeight: 100 }))).toBe('box_81x12x100');
    // With grid snapping the name carries the grown cavity, as the info panel shows it.
    const grown = boxFileBase(box({ gridSnap: true }));
    expect(grown).toMatch(/^box_\d+x\d+x\d+$/);
    expect(grown).not.toBe('box_60x40x30');
  });
});

describe('share link', () => {
  it('round-trips a design through the address fragment', () => {
    const p = box({ innerWidth: 82.5, flushLid: true, material: 'petgMatte', dividers: true, dividerColumnSplits: [0.25, 0.5], dividerColumns: 3 });
    const fragment = encodeShare(p, 'Mökin ruuvit');
    expect(fragment).toMatch(/^box=[A-Za-z0-9_-]+$/);
    expect(decodeShare(`#${fragment}`)).toEqual({ params: p, adjusted: [], name: 'Mökin ruuvit' });
    expect(decodeShare(fragment)?.params).toEqual(p);
  });

  it('carries only what differs from the defaults', () => {
    expect(encodeShare(box()).length).toBeLessThan(20);
    expect(decodeShare(encodeShare(box()))).toEqual({ params: box(), adjusted: [], name: '' });
    expect(encodeShare(box({ innerWidth: 80 })).length).toBeLessThan(60);
  });

  it('ignores anything that is not a shared design and repairs bad values', () => {
    for (const text of ['', '#', '#section', 'box=', 'box=%%%', 'box=bm90IGpzb24', `box=${'A'.repeat(5000)}`]) {
      expect(decodeShare(text), text).toBeNull();
    }
    // Hand-made link with values out of range: validated like a file.
    const payload = btoa(JSON.stringify({ p: { innerWidth: 99999, material: 'unobtainium', evil: '<script>' } }));
    const repaired = decodeShare(`box=${payload.replace(/=+$/, '')}`);
    expect(repaired?.params.innerWidth).toBe(240);
    expect(repaired?.params.material).toBe('plaBasic');
    expect(repaired?.adjusted.sort()).toEqual(['innerWidth', 'material']);
    expect(JSON.stringify(repaired)).not.toContain('script');
  });
});
