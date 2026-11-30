import { parseBlob } from 'music-metadata';
import type { Track } from '../types';

interface StoredTrack extends Omit<Track, 'audioUrl'> {
  file: File;
}

const supported = /\.(mp3|flac|wav|m4a|ogg)$/i;
const databaseName = 'hen-local-library';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('tracks', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function coverDataUrl(format: string, bytes: Uint8Array): string {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:${format};base64,${btoa(binary)}`;
}

function stableId(value: string): string {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  return `browser-${(hash >>> 0).toString(36)}-${value.length}`;
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

export async function readBrowserLibrary(): Promise<{ tracks: Track[]; folders: string[] }> {
  const db = await openDatabase();
  const records = await new Promise<StoredTrack[]>((resolve, reject) => {
    const request = db.transaction('tracks', 'readonly').objectStore('tracks').getAll();
    request.onsuccess = () => resolve(request.result as StoredTrack[]);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return {
    tracks: records.map(({ file, ...track }) => ({ ...track, audioUrl: URL.createObjectURL(file) })),
    folders: [...new Set(records.map((record) => record.folder).filter((folder): folder is string => Boolean(folder)))],
  };
}

export async function addBrowserFiles(files: FileList, onProgress: (done: number, total: number) => void): Promise<{ tracks: Track[]; folders: string[] }> {
  const selected = Array.from(files).filter((file) => supported.test(file.name));
  const db = await openDatabase();
  for (let index = 0; index < selected.length; index += 1) {
    const file = selected[index];
    const relativePath = file.webkitRelativePath || file.name;
    const folder = relativePath.includes('/') ? relativePath.split('/')[0] : 'Music';
    let title = file.name.replace(/\.[^.]+$/, '');
    let artist = '';
    let album = '';
    let duration = 0;
    let cover: string | undefined;
    try {
      const metadata = await parseBlob(file, { duration: true });
      title = metadata.common.title || title;
      artist = metadata.common.artist || '';
      album = metadata.common.album || '';
      duration = metadata.format.duration || 0;
      const picture = metadata.common.picture?.[0];
      if (picture && picture.data.length < 4_000_000) cover = coverDataUrl(picture.format, picture.data);
    } catch {
      // Files without readable tags still remain usable by filename.
    }
    const record: StoredTrack = { id: stableId(`${relativePath}:${file.size}:${file.lastModified}`), title, artist, album, duration, cover, folder, file, available: true };
    const transaction = db.transaction('tracks', 'readwrite');
    transaction.objectStore('tracks').put(record);
    await transactionDone(transaction);
    onProgress(index + 1, selected.length);
  }
  db.close();
  return readBrowserLibrary();
}

export async function removeBrowserFolder(folder: string): Promise<{ tracks: Track[]; folders: string[] }> {
  const db = await openDatabase();
  const transaction = db.transaction('tracks', 'readwrite');
  const store = transaction.objectStore('tracks');
  const cursor = store.openCursor();
  cursor.onsuccess = () => {
    const entry = cursor.result;
    if (!entry) return;
    if ((entry.value as StoredTrack).folder === folder) entry.delete();
    entry.continue();
  };
  await transactionDone(transaction);
  db.close();
  return readBrowserLibrary();
}