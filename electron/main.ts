import { app, BrowserWindow, dialog, globalShortcut, ipcMain, net, protocol, session, shell } from 'electron';
import { createReadStream, existsSync } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LibraryDatabase } from './database';
import { scanLibrary } from './scanner';
import { MpvPlayer } from './player';
import type { PlayerState } from '../src/types';

app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
app.commandLine.appendSwitch('disable-domain-reliability');
app.commandLine.appendSwitch('disable-sync');
app.commandLine.appendSwitch('disable-features', 'MediaRouter,OptimizationHints,NetworkTimeServiceQuerying');

protocol.registerSchemesAsPrivileged([
  { scheme: 'local-audio', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'local-art', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

if (process.env.HEN_USER_DATA) app.setPath('userData', path.resolve(process.env.HEN_USER_DATA));

const here = path.dirname(fileURLToPath(import.meta.url));
let mainWindow: BrowserWindow;
let database: LibraryDatabase;
let player: MpvPlayer;
let covers: string;
let scanning = false;

function snapshot(errors = 0) {
  return { tracks: database.tracks(), folders: database.folders(), state: database.loadState(), errors };
}

function validateSender(event: Electron.IpcMainInvokeEvent | Electron.IpcMainEvent): void {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error('Untrusted sender');
}

async function scan() {
  if (scanning) return snapshot();
  scanning = true;
  try { return snapshot(await scanLibrary(database, covers, mainWindow)); }
  finally { scanning = false; }
}

function registerIpc(): void {
  ipcMain.handle('library:load', (event) => { validateSender(event); return snapshot(); });
  ipcMain.handle('library:add-folder', async (event) => {
    validateSender(event);
    const result = await dialog.showOpenDialog(mainWindow, { properties: ['openDirectory', 'multiSelections'] });
    if (result.canceled || result.filePaths.length === 0) return null;
    for (const selected of result.filePaths) {
      const folder = await realpath(selected);
      // Network shares are deliberately not treated as local music folders.
      if (process.platform === 'win32' && folder.startsWith('\\\\')) continue;
      database.addFolder(folder);
    }
    return scan();
  });
  ipcMain.handle('library:rescan', (event) => { validateSender(event); return scan(); });
  ipcMain.handle('library:remove-folder', (event, folder: unknown) => {
    validateSender(event);
    if (typeof folder !== 'string' || !database.folders().includes(folder)) throw new Error('Invalid folder');
    database.removeFolder(folder);
    return snapshot();
  });
  ipcMain.handle('state:save', (event, state: PlayerState) => { validateSender(event); database.saveState(state); });
  ipcMain.on('state:save-sync', (event, state: PlayerState) => {
    try { validateSender(event); database.saveState(state); event.returnValue = true; }
    catch { event.returnValue = false; }
  });
  ipcMain.handle('external:telegram', async (event) => {
    validateSender(event);
    await shell.openExternal('https://t.me/qblex');
  });
  ipcMain.handle('player:available', (event) => { validateSender(event); return player.available(); });
  ipcMain.handle('player:load', async (event, id: unknown, position: unknown, paused: unknown, volume: unknown) => {
    validateSender(event);
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id) || typeof position !== 'number' || typeof paused !== 'boolean' || typeof volume !== 'number') throw new Error('Invalid player request');
    const track = database.getById(id);
    if (!track || !existsSync(track.path)) throw new Error('Track not found');
    await player.load(track.path, Math.max(0, position), paused, Math.max(0, Math.min(1, volume)));
  });
  ipcMain.handle('player:pause', async (event, paused: unknown) => { validateSender(event); if (typeof paused === 'boolean') await player.pause(paused); });
  ipcMain.handle('player:seek', async (event, position: unknown) => { validateSender(event); if (typeof position === 'number' && Number.isFinite(position)) await player.seek(Math.max(0, position)); });
  ipcMain.handle('player:volume', async (event, volume: unknown) => { validateSender(event); if (typeof volume === 'number' && Number.isFinite(volume)) await player.volume(Math.max(0, Math.min(1, volume))); });
  ipcMain.handle('player:stop', async (event) => { validateSender(event); await player.stop(); });
}

function registerProtocols(): void {
  protocol.handle('local-art', (request) => {
    const filename = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!/^[a-f0-9]{64}\.(jpg|png|webp|gif)$/.test(filename)) return new Response('Not found', { status: 404 });
    const target = path.join(covers, filename);
    if (!existsSync(target)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(target).toString());
  });

  protocol.handle('local-audio', async (request) => {
    const id = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!/^[a-f0-9]{64}$/.test(id)) return new Response('Not found', { status: 404 });
    const track = database.getById(id);
    if (!track) return new Response('Not found', { status: 404 });
    try {
      const info = await stat(track.path);
      const range = request.headers.get('range');
      const match = range?.match(/^bytes=(\d*)-(\d*)$/);
      let start = match?.[1] ? Number(match[1]) : 0;
      let end = match?.[2] ? Number(match[2]) : info.size - 1;
      if (match && !match[1] && match[2]) { start = Math.max(0, info.size - Number(match[2])); end = info.size - 1; }
      if (start >= info.size || end < start) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${info.size}` } });
      end = Math.min(end, info.size - 1);
      const mime: Record<string, string> = { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg' };
      const headers: Record<string, string> = { 'Content-Type': mime[path.extname(track.path).toLowerCase()] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), 'Cache-Control': 'no-store' };
      if (range) headers['Content-Range'] = `bytes ${start}-${end}/${info.size}`;
      const body = request.method === 'HEAD' ? null : Readable.toWeb(createReadStream(track.path, { start, end })) as ReadableStream;
      return new Response(body, { status: range ? 206 : 200, headers });
    } catch { return new Response('Not found', { status: 404 }); }
  });
}

async function createWindow(): Promise<void> {
  mainWindow = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 620,
    backgroundColor: '#111411', show: false, title: 'heň.',
    webPreferences: { preload: path.join(here, '../preload/index.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true },
  });
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL;
    if (!(dev && url.startsWith(dev)) && !url.startsWith('file://')) event.preventDefault();
  });
  if (process.env.ELECTRON_RENDERER_URL) await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  else await mainWindow.loadFile(path.join(here, '../renderer/index.html'));
}

app.whenReady().then(async () => {
  covers = path.join(app.getPath('userData'), 'covers');
  database = new LibraryDatabase(path.join(app.getPath('userData'), 'library.sqlite'));
  const mpvRoot = app.isPackaged ? path.join(process.resourcesPath, 'mpv') : path.join(app.getAppPath(), 'resources', 'mpv');
  player = new MpvPlayer(path.join(mpvRoot, 'win32-x64', 'mpv.exe'), (event) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('player:event', event);
  });
  registerProtocols();
  registerIpc();
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const url = details.url;
    const isRemote = /^(https?|wss?):/i.test(url);
    const devOrigin = process.env.ELECTRON_RENDERER_URL;
    const isDevServer = Boolean(devOrigin && (url.startsWith(devOrigin) || /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(url)));
    callback({ cancel: isRemote && !isDevServer });
  });
  await createWindow();
  const shortcuts: [string, 'toggle' | 'next' | 'previous'][] = [
    ['MediaPlayPause', 'toggle'], ['MediaNextTrack', 'next'], ['MediaPreviousTrack', 'previous'],
  ];
  for (const [key, action] of shortcuts) {
    globalShortcut.register(key, () => { if (!mainWindow.isDestroyed()) mainWindow.webContents.send('media:key', action); });
  }
});

app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { globalShortcut.unregisterAll(); player?.close(); database?.close(); });