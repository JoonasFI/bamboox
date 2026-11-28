// The app's name drawn as a logo: capitals, with the two o's as an infinity sign
// that is as tall as the letters. The sign is drawn here because the "∞" glyph of
// most fonts is only as tall as a lower-case letter.

import { APP_NAME } from './strings';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** A lemniscate filling a 32 × 14 box, minus half the stroke on each side. */
const INFINITY_PATH = 'M16 7 C12 1.6 2 0.6 2 7 C2 13.4 12 12.4 16 7 C20 1.6 30 0.6 30 7 C30 13.4 20 12.4 16 7 Z';

/** Builds the wordmark. Screen readers get the plain name instead of the pieces. */
export function createWordmark(): HTMLElement {
  const mark = document.createElement('span');
  mark.className = 'wordmark';
  mark.setAttribute('role', 'img');
  mark.setAttribute('aria-label', APP_NAME);

  const sign = document.createElementNS(SVG_NS, 'svg');
  sign.setAttribute('viewBox', '0 0 32 14');
  sign.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(SVG_NS, 'path');
  path.setAttribute('d', INFINITY_PATH);
  sign.append(path);

  const before = document.createElement('span');
  before.textContent = 'BAMB';
  before.setAttribute('aria-hidden', 'true');
  const after = document.createElement('span');
  after.textContent = 'X';
  after.setAttribute('aria-hidden', 'true');
  mark.append(before, sign, after);
  return mark;
}
