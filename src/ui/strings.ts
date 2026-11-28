// All user-facing text, in the chosen language. The texts themselves are in
// ui/lang/<language>.ts; this module picks the file and adds what does not depend
// on the language.

import { LANGUAGE } from './language';
import * as en from './lang/en';
import * as fi from './lang/fi';

/**
 * Name of the app as shown: the two o's are an infinity sign. Where that cannot be
 * used (file names, the package name, plain-ASCII file headers) it is written
 * "Bamboox".
 */
export const APP_NAME = 'Bamb∞x';

// Finnish is the reference: the other files must have exactly its shape.
const TEXTS: typeof fi = LANGUAGE === 'en' ? en : fi;

export const {
  ENUM_LABELS,
  SEGMENT_LABELS,
  MENU,
  FILAMENTS,
  LIBRARY,
  PRESET_NAMES,
  ABOUT,
  WELCOME,
  SMALL_SCREEN,
  INFO,
  WARNINGS,
  COLOR,
  BOX,
  SETTINGS,
  DESIGN,
  EXPORT,
} = TEXTS;

/** Locale for formatting numbers: decimal comma in Finnish, point in English. */
export const LOCALE = LANGUAGE === 'en' ? 'en-GB' : 'fi-FI';
export const DECIMAL_SEPARATOR = LANGUAGE === 'en' ? '.' : ',';
