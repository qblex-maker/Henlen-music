import { createHash } from 'node:crypto';
import { mkdir, readdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseFile } from 'music-metadata';
import type { BrowserWindow } from 'electron';
import type { LibraryDatabase } from './database';

const supported = new Set(['.mp3', '.flac', '.wav', '.m4a', '.ogg']);

async function collect(folder: string, files: { path: string; root: string }[], root = folder): Promise<void> {
  let entries;
  try { entries = await readdir(folder, { withFileTypes: true }); } catch { return; }
  for (const entry of entries) {
    const fullPath = path.join(folder, entry.name);
    if (entry.isDirectory()) await collect(fullPath, files, root);
    else if (entry.isFile() && supported.has(path.extname(entry.name).toLowerCase())) files.push({ path: fullPath, root });
  }
}

export async function scanLibrary(db: LibraryDatabase, coverDir: string, window: BrowserWindow): Promise<number> {
  await mkdir(coverDir, { recursive: true });
  const found: { path: string; root: string }[] = [];
  for (const folder of db.folders()) await collect(folder, found);
  const seen = new Set<string>();
  let errors = 0;
  let done = 0;
  let cursor = 0;

  async function work(): Promise<void> {
    while (cursor < found.length) {
      const item = found[cursor++];
      const unique = process.platform === 'win32' ? item.path.toLowerCase() : item.path;
      if (seen.has(unique)) { done += 1; continue; }
      seen.add(unique);
      try {
        const info = await stat(item.path);
        const existing = db.getByPath(item.path);
        if (!existing || existing.mtime !== info.mtimeMs) {
          const metadata = await parseFile(item.path, { duration: true });
          const picture = metadata.common.picture?.[0];
          let cover = '';
          if (picture && picture.data.byteLength <= 5_000_000 && /^image\/(jpeg|png|webp|gif)$/i.test(picture.format)) {
            const extension = picture.format.split('/')[1].replace('jpeg', 'jpg').toLowerCase();
            cover = `${createHash('sha256').update(picture.data).digest('hex')}.${extension}`;
            await writeFile(path.join(coverDir, cover), picture.data);
          }
          db.upsert({
            id: createHash('sha256').update(unique).digest('hex'), path: item.path, folder: item.root,
            title: metadata.common.title || path.basename(item.path, path.extname(item.path)),
            artist: metadata.common.artist || '', album: metadata.common.album || '',
            duration: metadata.format.duration || 0, cover, mtime: info.mtimeMs,
          });
        }
      } catch {
        errors += 1;
        try {
          const info = await stat(item.path);
          db.upsert({ id: createHash('sha256').update(unique).digest('hex'), path: item.path, folder: item.root,
            title: path.basename(item.path, path.extname(item.path)), artist: '', album: '', duration: 0, cover: '', mtime: info.mtimeMs });
        } catch { /* Unreadable files are skipped without stopping the scan. */ }
      }
      done += 1;
      if (!window.isDestroyed()) window.webContents.send('scan:progress', { done, total: found.length });
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, found.length) }, () => work()));
  return errors;
}