// Chooses where the library lives: the folder the user picked, when there is one,
// otherwise the browser's own storage.

import {
  browserStore,
  folderGranted,
  folderStore,
  folderSupported,
  pickFolder,
  rememberFolder,
  rememberedFolder,
  requestFolder,
  type FolderHandle,
  type LibraryStore,
} from './store';

export interface LibraryInfo {
  kind: 'folder' | 'browser';
  /** The folder's name; empty for the browser's storage. */
  label: string;
  /** Whether this browser can use a folder at all. */
  folderSupported: boolean;
}

export class Library {
  private folder: FolderHandle | null = null;
  /** Settles once the folder chosen on an earlier visit has been recalled. */
  private readonly loaded: Promise<void>;

  constructor() {
    this.loaded = rememberedFolder().then((folder) => {
      this.folder = folder;
    });
  }

  get info(): LibraryInfo {
    return {
      kind: this.folder ? 'folder' : 'browser',
      label: this.folder?.name ?? '',
      folderSupported: folderSupported(),
    };
  }

  /** The store if it can be used without asking the user; null if the folder needs permission. */
  async ready(): Promise<LibraryStore | null> {
    await this.loaded;
    if (!this.folder) return browserStore();
    return (await folderGranted(this.folder)) ? folderStore(this.folder) : null;
  }

  /**
   * The store, asking for access to the folder if the browser wants that again.
   * Call from a click or a key press. Null if the user refuses.
   */
  async access(): Promise<LibraryStore | null> {
    await this.loaded;
    if (!this.folder) return browserStore();
    return (await requestFolder(this.folder)) ? folderStore(this.folder) : null;
  }

  /**
   * Lets the user pick the library's folder and copies the boxes of the previous
   * place into it. Returns how many were copied, or null if the user cancels.
   */
  async chooseFolder(): Promise<number | null> {
    await this.loaded;
    const previous = await this.ready();
    const folder = await pickFolder();
    if (!folder) return null;
    this.folder = folder;
    await rememberFolder(folder);
    return copyDesigns(previous, folderStore(folder));
  }

  /**
   * Goes back to the browser's own storage, copying the folder's boxes there. The
   * folder and its files stay as they are. Returns how many were copied.
   */
  async useBrowser(): Promise<number> {
    await this.loaded;
    const previous = await this.ready();
    this.folder = null;
    await rememberFolder(null);
    return copyDesigns(previous, browserStore());
  }
}

/**
 * Copies the files of one store to another, so the library follows when it moves.
 * A file whose name is already taken in the target is left alone: nothing is ever
 * overwritten. Returns the number of files copied.
 */
export async function copyDesigns(from: LibraryStore | null, to: LibraryStore): Promise<number> {
  if (!from) return 0;
  const taken = new Set((await to.list()).map((file) => file.id.toLowerCase()));
  let copied = 0;
  for (const file of await from.list()) {
    if (taken.has(file.id.toLowerCase())) continue;
    await to.write(file.id, file.text);
    copied++;
  }
  return copied;
}
