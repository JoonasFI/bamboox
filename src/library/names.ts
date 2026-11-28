// Names of designs in the library and the file names made from them.

export const MAX_NAME_LENGTH = 60;

/** Tidies a name typed by the user: single spaces, no control characters, limited length. */
export function cleanName(name: string): string {
  return name
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_NAME_LENGTH)
    .trim();
}

/**
 * A file name (without extension) for a design's name: characters that file systems
 * reject are dropped, and spaces become underscores. Letters such as ä and ö stay.
 */
export function fileSlug(name: string): string {
  const slug = cleanName(name)
    .replace(/[\\/:*?"<>|]/g, '')
    .replace(/^\.+/, '')
    .trim()
    .replace(/ /g, '_');
  return slug;
}

/** The library id (file name) of a design with this name. */
export function libraryId(name: string): string {
  return `${fileSlug(name)}.json`;
}

/**
 * Returns `name`, or `name 2`, `name 3`… if a design with the same file name is
 * already in the library. File names are compared without regard to case, since
 * common file systems treat them as the same.
 */
export function uniqueName(name: string, takenIds: readonly string[]): string {
  const taken = new Set(takenIds.map((id) => id.toLowerCase()));
  if (!taken.has(libraryId(name).toLowerCase())) return name;
  for (let n = 2; ; n++) {
    const candidate = `${name} ${n}`;
    if (!taken.has(libraryId(candidate).toLowerCase())) return candidate;
  }
}
