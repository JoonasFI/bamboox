// Which language the interface is shown in. The choice is kept in the browser and
// takes effect when the page loads.

export type Language = 'fi' | 'en';

/** The languages on offer, with their own names for the menu. */
export const LANGUAGES: readonly { id: Language; name: string }[] = [
  { id: 'fi', name: 'Suomi' },
  { id: 'en', name: 'English' },
];

export const LANGUAGE_STORAGE_KEY = 'vase-generator:language';

/**
 * The language to use: the saved choice, else Finnish for a Finnish browser and
 * English for every other. Outside a browser (in tests) it is Finnish.
 */
export function detectLanguage(saved: string | null, browserLanguages: readonly string[] | null): Language {
  if (saved === 'fi' || saved === 'en') return saved;
  if (!browserLanguages) return 'fi';
  return browserLanguages.some((language) => language.toLowerCase().startsWith('fi')) ? 'fi' : 'en';
}

function current(): Language {
  if (typeof window === 'undefined' || typeof document === 'undefined') return 'fi';
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    // Storage may be unavailable; fall back on the browser's language.
  }
  return detectLanguage(saved, navigator.languages ?? [navigator.language]);
}

export const LANGUAGE: Language = current();

/** Saves the choice. The caller reloads the page to apply it. */
export function saveLanguage(language: Language): void {
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Without storage the choice cannot be kept.
  }
}
