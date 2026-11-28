import * as en from '../src/ui/lang/en';
import * as fi from '../src/ui/lang/fi';
import { detectLanguage } from '../src/ui/language';
import { describe, expect, it } from 'vitest';
import { decimalsOf, formatNumber, parseNumber, snapNumber } from '../src/ui/controls';
import { shortcutLabel } from '../src/ui/menuBar';

describe('number control helpers', () => {
  it('derives the decimals from the step', () => {
    expect(decimalsOf(1)).toBe(0);
    expect(decimalsOf(0.5)).toBe(1);
    expect(decimalsOf(0.05)).toBe(2);
    expect(decimalsOf(0.01)).toBe(2);
  });

  it('formats with a decimal comma', () => {
    expect(formatNumber(1.3, 1)).toBe('1,3');
    expect(formatNumber(50, 1)).toBe('50,0');
    expect(formatNumber(0.25, 2)).toBe('0,25');
    expect(formatNumber(10, 0)).toBe('10');
  });

  it('parses a comma or a point, and rejects anything else', () => {
    expect(parseNumber('1,3')).toBe(1.3);
    expect(parseNumber('1.3')).toBe(1.3);
    expect(parseNumber(' 12 ')).toBe(12);
    expect(parseNumber('1 000,5')).toBe(1000.5);
    expect(parseNumber('')).toBeNull();
    expect(parseNumber('abc')).toBeNull();
    expect(parseNumber('1,2,3')).toBeNull();
  });

  it('clamps to the range and rounds to the step', () => {
    const options = { min: 0.8, max: 5, step: 0.1 };
    expect(snapNumber(1.34, options)).toBe(1.3);
    expect(snapNumber(1.36, options)).toBe(1.4);
    expect(snapNumber(99, options)).toBe(5);
    expect(snapNumber(-1, options)).toBe(0.8);
    expect(snapNumber(47.74, { min: 10, max: 240, step: 0.5 })).toBe(47.5);
  });
});

describe('menu shortcuts', () => {
  it('are written the way the platform writes them', () => {
    expect(shortcutLabel('s', true)).toBe('⌘S');
    expect(shortcutLabel('s', false)).toBe('Ctrl+S');
  });
});

describe('languages', () => {
  it('uses the saved choice, else Finnish only for a Finnish browser', () => {
    expect(detectLanguage('en', ['fi-FI'])).toBe('en');
    expect(detectLanguage('fi', ['en-US'])).toBe('fi');
    expect(detectLanguage(null, ['sv-SE', 'fi'])).toBe('fi');
    expect(detectLanguage(null, ['en-US'])).toBe('en');
    expect(detectLanguage('klingon', ['de'])).toBe('en');
    // Outside a browser.
    expect(detectLanguage(null, null)).toBe('fi');
  });

  it('have the same texts in every language', () => {
    /** The names of all texts, e.g. "BOX.params.wall", with their kind. */
    const shape = (value: unknown, path: string, out: string[]): string[] => {
      if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
        for (const key of Object.keys(value).sort()) shape((value as Record<string, unknown>)[key], `${path}.${key}`, out);
      } else {
        out.push(`${path}:${Array.isArray(value) ? `array${value.length}` : typeof value}`);
      }
      return out;
    };
    expect(shape(en, '', [])).toEqual(shape(fi, '', []));
  });

  it('leave no text empty or untranslated by accident', () => {
    const texts = (value: unknown, out: string[]): string[] => {
      if (typeof value === 'string') out.push(value);
      else if (typeof value === 'object' && value !== null) for (const item of Object.values(value)) texts(item, out);
      return out;
    };
    for (const text of [...texts(en, []), ...texts(fi, [])]) expect(text.trim()).not.toBe('');
    // Finnish letters in the English file would be a missed translation.
    expect(texts(en, []).filter((text) => /[äöÄÖ]/.test(text))).toEqual([]);
  });
});
