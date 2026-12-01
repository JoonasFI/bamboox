// Text for the lid: turns a line of text into polygons, from the outlines in
// fontData.ts. No font file and no font library is needed at run time.

import type { EngraveShape } from './engrave';
import { FONT } from './fontData';

/** Longest text a lid can carry. */
export const LID_TEXT_MAX = 40;

/** Font units per em. */
const UNITS = 1000;
/** Height of a capital letter, as a share of the em. */
export const CAP_HEIGHT = FONT.capHeight / UNITS;

/** A line of text as shapes in font units, and the box its ink fills. */
export interface TextOutline {
  /** Each shape: an outer loop (counter-clockwise) and its holes (clockwise), as flat x, y lists. */
  shapes: number[][][];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** Whether the typeface has a glyph for this character. */
export function hasGlyph(char: string): boolean {
  return Object.prototype.hasOwnProperty.call(FONT.glyphs, char);
}

/** What a text field's content becomes as a parameter: no control characters, not too long. */
export function cleanText(raw: string): string {
  const chars = Array.from(raw.replace(/\s/g, ' ')).filter((char) => char >= ' ' && char !== '\u007f');
  return chars.slice(0, LID_TEXT_MAX).join('');
}

/** The characters of the text that the typeface cannot draw, each once. */
export function missingGlyphs(text: string): string[] {
  return [...new Set(Array.from(text).filter((char) => !hasGlyph(char)))];
}

/**
 * Sets the text on one line, starting at the origin, with the typeface's own
 * spacing and kerning. Characters without a glyph are left out. Null when there is
 * nothing to draw.
 */
export function outlineText(text: string): TextOutline | null {
  const shapes: number[][][] = [];
  let pen = 0;
  let previous = '';
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const char of Array.from(text.trim())) {
    if (!hasGlyph(char)) continue;
    const glyph = FONT.glyphs[char];
    pen += FONT.kerning[previous + char] ?? 0;
    for (const shape of glyph.s) {
      shapes.push(
        shape.map((loop) => {
          const moved = loop.slice();
          for (let k = 0; k < moved.length; k += 2) {
            moved[k] += pen;
            minX = Math.min(minX, moved[k]);
            maxX = Math.max(maxX, moved[k]);
            minY = Math.min(minY, moved[k + 1]);
            maxY = Math.max(maxY, moved[k + 1]);
          }
          return moved;
        }),
      );
    }
    pen += glyph.a;
    previous = char;
  }
  return shapes.length > 0 ? { shapes, minX, maxX, minY, maxY } : null;
}

/** Width and height of the text's ink at the given em size, mm. */
export function textSize(outline: TextOutline, em: number): { width: number; height: number } {
  return { width: ((outline.maxX - outline.minX) * em) / UNITS, height: ((outline.maxY - outline.minY) * em) / UNITS };
}

/**
 * How far the text's ink reaches above and below the line it is centred on, at the
 * given em size, mm. The line is halfway up a capital letter, so a descender (the
 * tail of a J or a g) hangs below without lifting the rest of the text.
 */
export function textReach(outline: TextOutline, em: number): { up: number; down: number } {
  const middle = FONT.capHeight / 2;
  return { up: ((outline.maxY - middle) * em) / UNITS, down: ((middle - outline.minY) * em) / UNITS };
}

/**
 * The text at the given em size, centred on (cx, cy): the middle of its ink sideways,
 * and halfway up its capital letters in height, as labels are usually set. Mirrored,
 * it reads right when looked at from below, as the underside of a part on the bed is.
 */
export function placeText(outline: TextOutline, em: number, cx: number, cy: number, mirrored: boolean): EngraveShape[] {
  const scale = em / UNITS;
  const midX = (outline.minX + outline.maxX) / 2;
  const midY = FONT.capHeight / 2;
  const flip = mirrored ? -1 : 1;
  return outline.shapes.map((shape) => ({
    loops: shape.map((loop) => {
      const count = loop.length / 2;
      const out = new Array<number>(loop.length);
      for (let i = 0; i < count; i++) {
        // Mirroring turns a loop the other way round, so its points are taken in reverse.
        const from = mirrored ? count - 1 - i : i;
        out[2 * i] = cx + flip * (loop[2 * from] - midX) * scale;
        out[2 * i + 1] = cy + (loop[2 * from + 1] - midY) * scale;
      }
      return out;
    }),
  }));
}
