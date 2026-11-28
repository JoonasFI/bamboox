import { describe, expect, it } from 'vitest';
import { COALESCE_MS, History } from '../src/app/history';
import { DEFAULT_BOX_PARAMS } from '../src/box/params';
import { boxFileBase, parseBoxDesign, serializeDesign } from '../src/export/design';
import { copyDesigns } from '../src/library/library';
import { cleanName, fileSlug, libraryId, uniqueName } from '../src/library/names';
import type { LibraryStore } from '../src/library/store';
import { shortcutLabel } from '../src/ui/menuBar';

describe('undo history', () => {
  it('steps back and forward through separate edits', () => {
    const history = new History({ v: 1 });
    history.record({ v: 2 }, 1000);
    history.record({ v: 3 }, 3000);
    expect(history.undo()).toEqual({ v: 2 });
    expect(history.undo()).toEqual({ v: 1 });
    expect(history.undo()).toBeNull();
    expect(history.redo()).toEqual({ v: 2 });
    expect(history.redo()).toEqual({ v: 3 });
    expect(history.redo()).toBeNull();
  });

  it('treats quick successive changes, such as a slider drag, as one step', () => {
    const history = new History({ v: 0 });
    for (let k = 1; k <= 20; k++) history.record({ v: k }, 1000 + k * 16);
    expect(history.undo()).toEqual({ v: 0 });
    expect(history.canUndo).toBe(false);
    expect(history.redo()).toEqual({ v: 20 });
  });

  it('keeps a long, slow drag together as long as each change follows the last quickly', () => {
    const history = new History({ v: 0 });
    let now = 0;
    for (let k = 1; k <= 10; k++) history.record({ v: k }, (now += COALESCE_MS - 1));
    history.record({ v: 99 }, now + COALESCE_MS + 1);
    expect(history.undo()).toEqual({ v: 10 });
    expect(history.undo()).toEqual({ v: 0 });
  });

  it('ignores a state equal to the present one and drops redo after a new change', () => {
    const history = new History({ v: 1 });
    history.record({ v: 1 }, 1000);
    expect(history.canUndo).toBe(false);
    history.record({ v: 2 }, 2000);
    history.undo();
    // Right after an undo, even an immediate change is a step of its own.
    history.record({ v: 5 }, 2001);
    expect(history.canRedo).toBe(false);
    expect(history.undo()).toEqual({ v: 1 });
  });

  it('starts over on reset', () => {
    const history = new History({ v: 1 });
    history.record({ v: 2 }, 1000);
    history.reset({ v: 7 });
    expect(history.canUndo).toBe(false);
    history.record({ v: 8 }, 5000);
    expect(history.undo()).toEqual({ v: 7 });
  });
});

describe('library names', () => {
  it('tidies what the user types', () => {
    expect(cleanName('  Ruuvi   rasia \n')).toBe('Ruuvi rasia');
    expect(cleanName('x'.repeat(200))).toHaveLength(60);
  });

  it('makes file names that every file system accepts, keeping ä and ö', () => {
    expect(fileSlug('Mökin ruuvit / M4: pitkät?')).toBe('Mökin_ruuvit__M4_pitkät');
    expect(fileSlug('..piilo')).toBe('piilo');
    expect(libraryId('Rasia 2')).toBe('Rasia_2.json');
  });

  it('numbers a name that is already taken, ignoring case', () => {
    expect(uniqueName('Rasia', [])).toBe('Rasia');
    expect(uniqueName('Rasia', ['rasia.json'])).toBe('Rasia 2');
    expect(uniqueName('Rasia', ['Rasia.json', 'Rasia_2.json'])).toBe('Rasia 3');
  });
});

describe('design name', () => {
  it('is saved with the design and read back', () => {
    const text = serializeDesign(DEFAULT_BOX_PARAMS, '  Ruuvirasia ');
    expect(parseBoxDesign(text)?.name).toBe('Ruuvirasia');
    // Files saved before designs had names still load.
    expect(parseBoxDesign(serializeDesign(DEFAULT_BOX_PARAMS))?.name).toBe('');
    expect(JSON.parse(serializeDesign(DEFAULT_BOX_PARAMS))).not.toHaveProperty('name');
  });

  it('names the exported files, falling back to the inner size', () => {
    expect(boxFileBase(DEFAULT_BOX_PARAMS, 'Ruuvi rasia')).toBe('Ruuvi_rasia');
    expect(boxFileBase(DEFAULT_BOX_PARAMS)).toMatch(/^box_\d+x\d+x\d+$/);
  });
});

describe('shortcuts with shift', () => {
  it('are written the way the platform writes them', () => {
    expect(shortcutLabel('shift+z', true)).toBe('⇧⌘Z');
    expect(shortcutLabel('shift+z', false)).toBe('Ctrl+Shift+Z');
  });
});

describe('moving the library', () => {
  const memoryStore = (files: Record<string, string>): LibraryStore => ({
    kind: 'browser',
    label: '',
    list: () => Promise.resolve(Object.entries(files).map(([id, text]) => ({ id, text, modified: 0 }))),
    write: (id, text) => {
      files[id] = text;
      return Promise.resolve();
    },
    remove: (id) => {
      delete files[id];
      return Promise.resolve();
    },
  });

  it('copies the boxes along and never overwrites one in the new place', async () => {
    const target: Record<string, string> = { 'rasia.json': 'kept' };
    const copied = await copyDesigns(memoryStore({ 'Rasia.json': 'new', 'Purkki.json': 'p' }), memoryStore(target));
    expect(copied).toBe(1);
    expect(target).toEqual({ 'rasia.json': 'kept', 'Purkki.json': 'p' });
    expect(await copyDesigns(null, memoryStore(target))).toBe(0);
  });
});
