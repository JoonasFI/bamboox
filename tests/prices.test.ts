import { describe, expect, it } from 'vitest';
import { PRINTER_DATA } from '../src/printer/printerData';

const MATERIALS = PRINTER_DATA.materials;
import {
  MAX_PRICE,
  PRICES_STORAGE_KEY,
  loadPrices,
  priceOf,
  savePrices,
  withPrice,
  type PriceStorage,
} from '../src/printer/prices';

function fakeStorage(initial: Record<string, string> = {}): PriceStorage & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('filament prices', () => {
  it('uses the list price until the owner sets one', () => {
    expect(priceOf('plaBasic', {})).toBe(MATERIALS.plaBasic.pricePerKg);
    expect(priceOf('plaBasic', { plaBasic: 19.9 })).toBe(19.9);
    expect(priceOf('plaWood', { plaBasic: 19.9 })).toBe(MATERIALS.plaWood.pricePerKg);
  });

  it('rounds a new price to cents and leaves the input untouched', () => {
    const before = { plaBasic: 19.9 };
    const after = withPrice(before, 'petgMatte', 17.456);
    expect(after).toEqual({ plaBasic: 19.9, petgMatte: 17.46 });
    expect(before).toEqual({ plaBasic: 19.9 });
  });

  it('removes the override for an empty, invalid or list-price value', () => {
    const prices = { plaBasic: 19.9, plaCF: 28 };
    expect(withPrice(prices, 'plaBasic', null)).toEqual({ plaCF: 28 });
    expect(withPrice(prices, 'plaBasic', Number.NaN)).toEqual({ plaCF: 28 });
    expect(withPrice(prices, 'plaBasic', -1)).toEqual({ plaCF: 28 });
    expect(withPrice(prices, 'plaBasic', MAX_PRICE + 1)).toEqual({ plaCF: 28 });
    expect(withPrice(prices, 'plaBasic', MATERIALS.plaBasic.pricePerKg)).toEqual({ plaCF: 28 });
  });

  it('accepts a price of zero', () => {
    expect(withPrice({}, 'plaPure', 0)).toEqual({ plaPure: 0 });
    expect(priceOf('plaPure', { plaPure: 0 })).toBe(0);
  });

  it('round-trips through storage', () => {
    const storage = fakeStorage();
    savePrices(storage, { plaBasic: 19.9, petgMatte: 17.5 });
    expect(loadPrices(storage)).toEqual({ plaBasic: 19.9, petgMatte: 17.5 });
  });

  it('ignores corrupt storage, unknown filaments and bad values', () => {
    expect(loadPrices(fakeStorage())).toEqual({});
    expect(loadPrices(fakeStorage({ [PRICES_STORAGE_KEY]: 'not json' }))).toEqual({});
    expect(loadPrices(fakeStorage({ [PRICES_STORAGE_KEY]: '[1,2]' }))).toEqual({});
    const mixed = JSON.stringify({ plaBasic: 19.9, unknown: 5, plaCF: 'cheap', plaWood: -3, plaPure: 9999 });
    expect(loadPrices(fakeStorage({ [PRICES_STORAGE_KEY]: mixed }))).toEqual({ plaBasic: 19.9 });
  });

  it('does not throw when storage refuses to save', () => {
    const storage: PriceStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(() => savePrices(storage, { plaBasic: 1 })).not.toThrow();
  });
});
