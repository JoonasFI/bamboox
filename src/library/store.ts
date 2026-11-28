// Where the library keeps its designs: a folder the user picked (Chrome and Edge),
// or the browser's own storage everywhere else. Both hold the same JSON documents,
// one per design, named after the design.

/** One stored document. `id` is its file name, e.g. "Ruuvirasia.json". */
export interface LibraryFile {
  id: string;
  text: string;
  /** Last change, in milliseconds since the epoch. */
  modified: number;
}

export interface LibraryStore {
  kind: 'folder' | 'browser';
  /** The folder's name; empty for the browser's storage. */
  label: string;
  list(): Promise<LibraryFile[]>;
  write(id: string, text: string): Promise<void>;
  remove(id: string): Promise<void>;
}

// ---------- IndexedDB ----------

const DB_NAME = 'bamboox-library';
const DESIGNS = 'designs';
const SETTINGS = 'settings';
const FOLDER_KEY = 'folder';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(DESIGNS, { keyPath: 'id' });
      request.result.createObjectStore(SETTINGS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB is unavailable'));
  });
}

/** Runs one request in its own transaction and resolves with its result. */
async function run<R>(
  storeName: string,
  mode: IDBTransactionMode,
  make: (store: IDBObjectStore) => IDBRequest<R>,
): Promise<R> {
  const db = await openDb();
  try {
    return await new Promise<R>((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const request = make(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'));
      transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'));
    });
  } finally {
    db.close();
  }
}

/** The library inside the browser's own storage. */
export function browserStore(): LibraryStore {
  return {
    kind: 'browser',
    label: '',
    list: () => run<LibraryFile[]>(DESIGNS, 'readonly', (store) => store.getAll() as IDBRequest<LibraryFile[]>),
    write: async (id, text) => {
      await run(DESIGNS, 'readwrite', (store) => store.put({ id, text, modified: Date.now() } satisfies LibraryFile));
    },
    remove: async (id) => {
      await run(DESIGNS, 'readwrite', (store) => store.delete(id));
    },
  };
}

// ---------- Folder (File System Access API) ----------

// The parts of the API this module uses; TypeScript's DOM types do not cover them all.
type Permission = 'granted' | 'denied' | 'prompt';
interface WritableFile {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
interface FileEntry {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<WritableFile>;
}
interface DirectoryEntry {
  kind: 'directory';
  name: string;
}
export interface FolderHandle {
  name: string;
  values(): AsyncIterable<FileEntry | DirectoryEntry>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileEntry>;
  removeEntry(name: string): Promise<void>;
  queryPermission(options: { mode: 'readwrite' }): Promise<Permission>;
  requestPermission(options: { mode: 'readwrite' }): Promise<Permission>;
}
type Picker = (options: { id: string; mode: 'readwrite' }) => Promise<FolderHandle>;

const picker = (): Picker | undefined =>
  typeof window === 'undefined' ? undefined : (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

/** Whether this browser can read and write a folder the user picks. */
export function folderSupported(): boolean {
  return picker() !== undefined;
}

/** Asks the user for a folder. Null if they cancel. Must be called from a click. */
export async function pickFolder(): Promise<FolderHandle | null> {
  const show = picker();
  if (!show) return null;
  try {
    return await show.call(window, { id: 'bamboox-library', mode: 'readwrite' });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

/** The folder chosen earlier, if any. The browser may still want permission again. */
export async function rememberedFolder(): Promise<FolderHandle | null> {
  if (!folderSupported()) return null;
  try {
    return (await run<FolderHandle | undefined>(SETTINGS, 'readonly', (store) => store.get(FOLDER_KEY))) ?? null;
  } catch {
    return null;
  }
}

/** Remembers the folder for later visits; null forgets it. */
export async function rememberFolder(folder: FolderHandle | null): Promise<void> {
  if (folder) await run(SETTINGS, 'readwrite', (store) => store.put(folder, FOLDER_KEY));
  else await run(SETTINGS, 'readwrite', (store) => store.delete(FOLDER_KEY));
}

/** Whether the folder can be used right now without asking the user. */
export async function folderGranted(folder: FolderHandle): Promise<boolean> {
  return (await folder.queryPermission({ mode: 'readwrite' })) === 'granted';
}

/** Asks for access to the folder if needed. Must be called from a click or key press. */
export async function requestFolder(folder: FolderHandle): Promise<boolean> {
  if (await folderGranted(folder)) return true;
  return (await folder.requestPermission({ mode: 'readwrite' })) === 'granted';
}

/** The library as JSON files in a folder on the user's disk. */
export function folderStore(folder: FolderHandle): LibraryStore {
  return {
    kind: 'folder',
    label: folder.name,
    list: async () => {
      const files: LibraryFile[] = [];
      for await (const entry of folder.values()) {
        if (entry.kind !== 'file' || !entry.name.toLowerCase().endsWith('.json')) continue;
        const file = await entry.getFile();
        files.push({ id: entry.name, text: await file.text(), modified: file.lastModified });
      }
      return files;
    },
    write: async (id, text) => {
      const handle = await folder.getFileHandle(id, { create: true });
      const writable = await handle.createWritable();
      await writable.write(text);
      await writable.close();
    },
    remove: (id) => folder.removeEntry(id),
  };
}
