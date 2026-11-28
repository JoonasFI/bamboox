import { describe, expect, it } from 'vitest';
import {
  BOX_DEFAULTS_STORAGE_KEY,
  DEFAULTABLE_KEYS,
  changedDefaults,
  defaultsFrom,
  loadBoxDefaults,
  newBoxParams,
  saveBoxDefaults,
  type DefaultsStorage,
} from '../src/box/defaults';
import { DEFAULT_BOX_PARAMS } from '../src/box/params';

function fakeStorage(initial: Record<string, string> = {}): DefaultsStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
    removeItem: (key) => {
      delete data[key];
    },
  };
}

describe('box defaults', () => {
  it('never include the size or the lid height', () => {
    for (const key of ['innerWidth', 'innerDepth', 'innerHeight', 'lidHeight']) {
      expect(DEFAULTABLE_KEYS).not.toContain(key);
    }
    const defaults = defaultsFrom({ ...DEFAULT_BOX_PARAMS, innerWidth: 200, lidHeight: 30, wall: 2 });
    expect(defaults.innerWidth).toBeUndefined();
    expect(defaults.lidHeight).toBeUndefined();
    expect(defaults.wall).toBe(2);
  });

  it('start a new box from the built-in size with the owner\'s other values', () => {
    const current = { ...DEFAULT_BOX_PARAMS, innerWidth: 200, wall: 2, clearance: 0.3, flushLid: true };
    const fresh = newBoxParams(defaultsFrom(current));
    expect(fresh.innerWidth).toBe(DEFAULT_BOX_PARAMS.innerWidth);
    expect(fresh.wall).toBe(2);
    expect(fresh.clearance).toBe(0.3);
    expect(fresh.flushLid).toBe(true);
    expect(newBoxParams({})).toEqual(DEFAULT_BOX_PARAMS);
  });

  it('list only the values that differ from the built-in ones', () => {
    const defaults = defaultsFrom({ ...DEFAULT_BOX_PARAMS, wall: 2, surface: 'fuzzyLight' });
    expect(changedDefaults(defaults)).toEqual(['wall', 'surface']);
    expect(changedDefaults(defaultsFrom({ ...DEFAULT_BOX_PARAMS }))).toEqual([]);
  });

  it('round-trip through storage and clear the key when reset', () => {
    const storage = fakeStorage();
    const defaults = defaultsFrom({ ...DEFAULT_BOX_PARAMS, wall: 2, snapDepth: 0.6 });
    saveBoxDefaults(storage, defaults);
    expect(loadBoxDefaults(storage)).toEqual(defaults);
    saveBoxDefaults(storage, {});
    expect(storage.data[BOX_DEFAULTS_STORAGE_KEY]).toBeUndefined();
    expect(loadBoxDefaults(storage)).toEqual({});
  });

  it('repair bad stored values and ignore corrupt storage', () => {
    const stored = JSON.stringify({ wall: 99, material: 'unobtainium', innerWidth: 200, unknown: 1 });
    const defaults = loadBoxDefaults(fakeStorage({ [BOX_DEFAULTS_STORAGE_KEY]: stored }));
    expect(defaults).toEqual({ wall: 5, material: 'plaBasic' });
    expect(loadBoxDefaults(fakeStorage({ [BOX_DEFAULTS_STORAGE_KEY]: 'not json' }))).toEqual({});
    expect(loadBoxDefaults(fakeStorage({ [BOX_DEFAULTS_STORAGE_KEY]: '7' }))).toEqual({});
  });
});
