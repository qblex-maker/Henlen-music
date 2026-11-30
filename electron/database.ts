import { DatabaseSync } from 'node:sqlite';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { PlayerState, Track } from '../src/types';

export interface StoredTrack {
  id: string;
  path: string;
  folder: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover: string;
  mtime: number;
}

export class LibraryDatabase {
  private db: DatabaseSync;

  constructor(file: string) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS folders (path TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS tracks (
        id TEXT PRIMARY KEY, path TEXT UNIQUE NOT NULL, folder TEXT NOT NULL,
        title TEXT NOT NULL, artist TEXT NOT NULL, album TEXT NOT NULL,
        duration REAL NOT NULL, cover TEXT NOT NULL, mtime REAL NOT NULL
      );
      CREATE INDEX IF NOT EXISTS tracks_path ON tracks(path);
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
  }

  folders(): string[] {
    return (this.db.prepare('SELECT path FROM folders ORDER BY path').all() as unknown as { path: string }[]).map((row) => row.path);
  }

  addFolder(folder: string): void {
    this.db.prepare('INSERT OR IGNORE INTO folders (path) VALUES (?)').run(folder);
  }

  removeFolder(folder: string): void {
    this.db.prepare('DELETE FROM folders WHERE path = ?').run(folder);
    const remaining = this.folders().map((value) => process.platform === 'win32' ? value.toLowerCase() : value);
    for (const track of this.storedTracks()) {
      const candidate = process.platform === 'win32' ? track.path.toLowerCase() : track.path;
      const stillIncluded = remaining.some((root) => candidate === root || candidate.startsWith(root + path.sep));
      if (!stillIncluded) this.db.prepare('DELETE FROM tracks WHERE id = ?').run(track.id);
    }
  }

  storedTracks(): StoredTrack[] {
    return this.db.prepare('SELECT * FROM tracks ORDER BY title COLLATE NOCASE').all() as unknown as StoredTrack[];
  }

  getByPath(file: string): StoredTrack | undefined {
    return this.db.prepare('SELECT * FROM tracks WHERE path = ?').get(file) as unknown as StoredTrack | undefined;
  }

  getById(id: string): StoredTrack | undefined {
    return this.db.prepare('SELECT * FROM tracks WHERE id = ?').get(id) as unknown as StoredTrack | undefined;
  }

  upsert(track: StoredTrack): void {
    this.db.prepare(`INSERT INTO tracks (id,path,folder,title,artist,album,duration,cover,mtime)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET
      folder=excluded.folder,title=excluded.title,artist=excluded.artist,album=excluded.album,
      duration=excluded.duration,cover=excluded.cover,mtime=excluded.mtime`).run(
      track.id, track.path, track.folder, track.title, track.artist, track.album, track.duration, track.cover, track.mtime,
    );
  }

  tracks(): Track[] {
    return this.storedTracks().map((track) => ({
      id: track.id, title: track.title, artist: track.artist, album: track.album,
      duration: track.duration, folder: track.folder, available: existsSync(track.path),
      cover: track.cover ? `local-art://cover/${track.cover}` : undefined,
      audioUrl: `local-audio://track/${track.id}`,
    }));
  }

  loadState(): Partial<PlayerState> | undefined {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get('player') as { value: string } | undefined;
    if (!row) return undefined;
    try { return JSON.parse(row.value) as Partial<PlayerState>; } catch { return undefined; }
  }

  saveState(state: PlayerState): void {
    const value = JSON.stringify(state);
    if (value.length > 2_000_000) throw new Error('State is too large');
    this.db.prepare('INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run('player', value);
  }

  close(): void { this.db.close(); }
}