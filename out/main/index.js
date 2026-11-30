import { app, protocol, session, globalShortcut, net, ipcMain, dialog, shell, BrowserWindow } from "electron";
import { existsSync, createReadStream } from "node:fs";
import { mkdir, readdir, stat, writeFile, realpath } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes } from "node:crypto";
import { parseFile } from "music-metadata";
import { spawn } from "node:child_process";
import { createConnection } from "node:net";
class LibraryDatabase {
  db;
  constructor(file) {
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
  folders() {
    return this.db.prepare("SELECT path FROM folders ORDER BY path").all().map((row) => row.path);
  }
  addFolder(folder) {
    this.db.prepare("INSERT OR IGNORE INTO folders (path) VALUES (?)").run(folder);
  }
  removeFolder(folder) {
    this.db.prepare("DELETE FROM folders WHERE path = ?").run(folder);
    const remaining = this.folders().map((value) => process.platform === "win32" ? value.toLowerCase() : value);
    for (const track of this.storedTracks()) {
      const candidate = process.platform === "win32" ? track.path.toLowerCase() : track.path;
      const stillIncluded = remaining.some((root) => candidate === root || candidate.startsWith(root + path.sep));
      if (!stillIncluded) this.db.prepare("DELETE FROM tracks WHERE id = ?").run(track.id);
    }
  }
  storedTracks() {
    return this.db.prepare("SELECT * FROM tracks ORDER BY title COLLATE NOCASE").all();
  }
  getByPath(file) {
    return this.db.prepare("SELECT * FROM tracks WHERE path = ?").get(file);
  }
  getById(id) {
    return this.db.prepare("SELECT * FROM tracks WHERE id = ?").get(id);
  }
  upsert(track) {
    this.db.prepare(`INSERT INTO tracks (id,path,folder,title,artist,album,duration,cover,mtime)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(path) DO UPDATE SET
      folder=excluded.folder,title=excluded.title,artist=excluded.artist,album=excluded.album,
      duration=excluded.duration,cover=excluded.cover,mtime=excluded.mtime`).run(
      track.id,
      track.path,
      track.folder,
      track.title,
      track.artist,
      track.album,
      track.duration,
      track.cover,
      track.mtime
    );
  }
  tracks() {
    return this.storedTracks().map((track) => ({
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      folder: track.folder,
      available: existsSync(track.path),
      cover: track.cover ? `local-art://cover/${track.cover}` : void 0,
      audioUrl: `local-audio://track/${track.id}`
    }));
  }
  loadState() {
    const row = this.db.prepare("SELECT value FROM settings WHERE key = ?").get("player");
    if (!row) return void 0;
    try {
      return JSON.parse(row.value);
    } catch {
      return void 0;
    }
  }
  saveState(state) {
    const value = JSON.stringify(state);
    if (value.length > 2e6) throw new Error("State is too large");
    this.db.prepare("INSERT INTO settings (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run("player", value);
  }
  close() {
    this.db.close();
  }
}
const supported = /* @__PURE__ */ new Set([".mp3", ".flac", ".wav", ".m4a", ".ogg"]);
async function collect(folder, files, root = folder) {
  let entries;
  try {
    entries = await readdir(folder, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const fullPath = path.join(folder, entry.name);
    if (entry.isDirectory()) await collect(fullPath, files, root);
    else if (entry.isFile() && supported.has(path.extname(entry.name).toLowerCase())) files.push({ path: fullPath, root });
  }
}
async function scanLibrary(db, coverDir, window) {
  await mkdir(coverDir, { recursive: true });
  const found = [];
  for (const folder of db.folders()) await collect(folder, found);
  const seen = /* @__PURE__ */ new Set();
  let errors = 0;
  let done = 0;
  let cursor = 0;
  async function work() {
    while (cursor < found.length) {
      const item = found[cursor++];
      const unique = process.platform === "win32" ? item.path.toLowerCase() : item.path;
      if (seen.has(unique)) {
        done += 1;
        continue;
      }
      seen.add(unique);
      try {
        const info = await stat(item.path);
        const existing = db.getByPath(item.path);
        if (!existing || existing.mtime !== info.mtimeMs) {
          const metadata = await parseFile(item.path, { duration: true });
          const picture = metadata.common.picture?.[0];
          let cover = "";
          if (picture && picture.data.byteLength <= 5e6 && /^image\/(jpeg|png|webp|gif)$/i.test(picture.format)) {
            const extension = picture.format.split("/")[1].replace("jpeg", "jpg").toLowerCase();
            cover = `${createHash("sha256").update(picture.data).digest("hex")}.${extension}`;
            await writeFile(path.join(coverDir, cover), picture.data);
          }
          db.upsert({
            id: createHash("sha256").update(unique).digest("hex"),
            path: item.path,
            folder: item.root,
            title: metadata.common.title || path.basename(item.path, path.extname(item.path)),
            artist: metadata.common.artist || "",
            album: metadata.common.album || "",
            duration: metadata.format.duration || 0,
            cover,
            mtime: info.mtimeMs
          });
        }
      } catch {
        errors += 1;
        try {
          const info = await stat(item.path);
          db.upsert({
            id: createHash("sha256").update(unique).digest("hex"),
            path: item.path,
            folder: item.root,
            title: path.basename(item.path, path.extname(item.path)),
            artist: "",
            album: "",
            duration: 0,
            cover: "",
            mtime: info.mtimeMs
          });
        } catch {
        }
      }
      done += 1;
      if (!window.isDestroyed()) window.webContents.send("scan:progress", { done, total: found.length });
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, found.length) }, () => work()));
  return errors;
}
class MpvPlayer {
  constructor(binary, emit) {
    this.binary = binary;
    this.emit = emit;
  }
  binary;
  emit;
  process = null;
  socket = null;
  starting = null;
  buffer = "";
  sequence = 0;
  loadSequence = 0;
  desiredPause = true;
  loadOperations = Promise.resolve();
  pending = /* @__PURE__ */ new Map();
  pendingLoad = null;
  available() {
    return process.platform === "win32" && existsSync(this.binary);
  }
  start() {
    if (this.socket && !this.socket.destroyed) return Promise.resolve();
    if (this.starting) return this.starting;
    if (!this.available()) return Promise.reject(new Error("Bundled player not available"));
    this.starting = this.connect().finally(() => {
      this.starting = null;
    });
    return this.starting;
  }
  async connect() {
    const pipe = `\\\\.\\pipe\\hen-${process.pid}-${randomBytes(8).toString("hex")}`;
    this.process = spawn(this.binary, [
      "--idle=yes",
      "--no-terminal",
      "--no-config",
      "--load-scripts=no",
      "--ytdl=no",
      "--video=no",
      "--audio-display=no",
      "--pause=yes",
      "--demuxer-lavf-o=protocol_whitelist=file",
      `--input-ipc-server=${pipe}`
    ], { windowsHide: true, stdio: "ignore" });
    this.process.on("error", () => this.emit({ type: "error" }));
    this.process.on("exit", () => {
      this.socket?.destroy();
      this.socket = null;
      this.process = null;
    });
    const socket = await new Promise((resolve, reject) => {
      let attempts = 0;
      const tryConnect = () => {
        if (!this.process || attempts++ > 80) {
          reject(new Error("Could not start local player"));
          return;
        }
        const candidate = createConnection(pipe);
        candidate.once("connect", () => resolve(candidate));
        candidate.once("error", () => {
          candidate.destroy();
          setTimeout(tryConnect, 100);
        });
      };
      tryConnect();
    });
    this.socket = socket;
    socket.setEncoding("utf8");
    socket.on("data", (chunk) => this.receive(String(chunk)));
    socket.on("error", () => this.emit({ type: "error" }));
    socket.on("close", () => {
      for (const item of this.pending.values()) item.reject(new Error("Player connection closed"));
      this.pending.clear();
    });
    await this.command(["observe_property", 1, "time-pos"]);
    await this.command(["observe_property", 2, "duration"]);
  }
  receive(chunk) {
    this.buffer += chunk;
    let newline = this.buffer.indexOf("\n");
    while (newline >= 0) {
      const line = this.buffer.slice(0, newline);
      this.buffer = this.buffer.slice(newline + 1);
      try {
        this.handleMessage(JSON.parse(line));
      } catch {
      }
      newline = this.buffer.indexOf("\n");
    }
  }
  handleMessage(message) {
    if (message.request_id) {
      const waiting = this.pending.get(message.request_id);
      this.pending.delete(message.request_id);
      if (waiting) message.error === "success" ? waiting.resolve() : waiting.reject(new Error(message.error || "Player error"));
    }
    if (message.event === "property-change" && typeof message.data === "number") {
      if (message.name === "time-pos") this.emit({ type: "time", value: message.data });
      if (message.name === "duration") this.emit({ type: "duration", value: message.data });
    }
    if (message.event === "file-loaded" && this.pendingLoad) {
      const load = this.pendingLoad;
      this.pendingLoad = null;
      void (async () => {
        if (load.position > 0) await this.command(["seek", load.position, "absolute+exact"]);
        await this.command(["set_property", "pause", this.desiredPause]);
      })().catch(() => this.emit({ type: "error" }));
    }
    if (message.event === "end-file" && message.reason === "eof") this.emit({ type: "ended" });
    if (message.event === "end-file" && message.reason === "error") this.emit({ type: "error" });
  }
  command(command) {
    if (!this.socket || this.socket.destroyed) return Promise.reject(new Error("Player is not connected"));
    const id = ++this.sequence;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.socket.write(`${JSON.stringify({ command, request_id: id })}
`, (error) => {
        if (error) {
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }
  async load(file, position, paused, volume) {
    const sequence = ++this.loadSequence;
    this.desiredPause = paused;
    this.loadOperations = this.loadOperations.catch(() => void 0).then(async () => {
      await this.start();
      if (sequence !== this.loadSequence) return;
      await this.command(["set_property", "pause", true]);
      await this.command(["set_property", "volume", volume * 100]);
      if (sequence !== this.loadSequence) return;
      this.pendingLoad = { position, paused: this.desiredPause };
      await this.command(["loadfile", file, "replace"]);
    });
    return this.loadOperations;
  }
  async pause(paused) {
    this.desiredPause = paused;
    if (this.pendingLoad) this.pendingLoad.paused = paused;
    if (this.socket) await this.command(["set_property", "pause", paused]);
  }
  async seek(position) {
    if (this.pendingLoad) this.pendingLoad.position = position;
    else if (this.socket) await this.command(["seek", position, "absolute+exact"]);
  }
  async volume(volume) {
    if (this.socket) await this.command(["set_property", "volume", volume * 100]);
  }
  async stop() {
    this.loadSequence += 1;
    this.pendingLoad = null;
    if (this.socket) await this.command(["stop"]);
  }
  close() {
    this.socket?.destroy();
    this.process?.kill();
    this.socket = null;
    this.process = null;
  }
}
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-domain-reliability");
app.commandLine.appendSwitch("disable-sync");
app.commandLine.appendSwitch("disable-features", "MediaRouter,OptimizationHints,NetworkTimeServiceQuerying");
protocol.registerSchemesAsPrivileged([
  { scheme: "local-audio", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: "local-art", privileges: { standard: true, secure: true, supportFetchAPI: true } }
]);
if (process.env.HEN_USER_DATA) app.setPath("userData", path.resolve(process.env.HEN_USER_DATA));
const here = path.dirname(fileURLToPath(import.meta.url));
let mainWindow;
let database;
let player;
let covers;
let scanning = false;
function snapshot(errors = 0) {
  return { tracks: database.tracks(), folders: database.folders(), state: database.loadState(), errors };
}
function validateSender(event) {
  if (!mainWindow || event.sender !== mainWindow.webContents) throw new Error("Untrusted sender");
}
async function scan() {
  if (scanning) return snapshot();
  scanning = true;
  try {
    return snapshot(await scanLibrary(database, covers, mainWindow));
  } finally {
    scanning = false;
  }
}
function registerIpc() {
  ipcMain.handle("library:load", (event) => {
    validateSender(event);
    return snapshot();
  });
  ipcMain.handle("library:add-folder", async (event) => {
    validateSender(event);
    const result = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory", "multiSelections"] });
    if (result.canceled || result.filePaths.length === 0) return null;
    for (const selected of result.filePaths) {
      const folder = await realpath(selected);
      if (process.platform === "win32" && folder.startsWith("\\\\")) continue;
      database.addFolder(folder);
    }
    return scan();
  });
  ipcMain.handle("library:rescan", (event) => {
    validateSender(event);
    return scan();
  });
  ipcMain.handle("library:remove-folder", (event, folder) => {
    validateSender(event);
    if (typeof folder !== "string" || !database.folders().includes(folder)) throw new Error("Invalid folder");
    database.removeFolder(folder);
    return snapshot();
  });
  ipcMain.handle("state:save", (event, state) => {
    validateSender(event);
    database.saveState(state);
  });
  ipcMain.on("state:save-sync", (event, state) => {
    try {
      validateSender(event);
      database.saveState(state);
      event.returnValue = true;
    } catch {
      event.returnValue = false;
    }
  });
  ipcMain.handle("external:telegram", async (event) => {
    validateSender(event);
    await shell.openExternal("https://t.me/qblex");
  });
  ipcMain.handle("player:available", (event) => {
    validateSender(event);
    return player.available();
  });
  ipcMain.handle("player:load", async (event, id, position, paused, volume) => {
    validateSender(event);
    if (typeof id !== "string" || !/^[a-f0-9]{64}$/.test(id) || typeof position !== "number" || typeof paused !== "boolean" || typeof volume !== "number") throw new Error("Invalid player request");
    const track = database.getById(id);
    if (!track || !existsSync(track.path)) throw new Error("Track not found");
    await player.load(track.path, Math.max(0, position), paused, Math.max(0, Math.min(1, volume)));
  });
  ipcMain.handle("player:pause", async (event, paused) => {
    validateSender(event);
    if (typeof paused === "boolean") await player.pause(paused);
  });
  ipcMain.handle("player:seek", async (event, position) => {
    validateSender(event);
    if (typeof position === "number" && Number.isFinite(position)) await player.seek(Math.max(0, position));
  });
  ipcMain.handle("player:volume", async (event, volume) => {
    validateSender(event);
    if (typeof volume === "number" && Number.isFinite(volume)) await player.volume(Math.max(0, Math.min(1, volume)));
  });
  ipcMain.handle("player:stop", async (event) => {
    validateSender(event);
    await player.stop();
  });
}
function registerProtocols() {
  protocol.handle("local-art", (request) => {
    const filename = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!/^[a-f0-9]{64}\.(jpg|png|webp|gif)$/.test(filename)) return new Response("Not found", { status: 404 });
    const target = path.join(covers, filename);
    if (!existsSync(target)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(target).toString());
  });
  protocol.handle("local-audio", async (request) => {
    const id = decodeURIComponent(new URL(request.url).pathname.slice(1));
    if (!/^[a-f0-9]{64}$/.test(id)) return new Response("Not found", { status: 404 });
    const track = database.getById(id);
    if (!track) return new Response("Not found", { status: 404 });
    try {
      const info = await stat(track.path);
      const range = request.headers.get("range");
      const match = range?.match(/^bytes=(\d*)-(\d*)$/);
      let start = match?.[1] ? Number(match[1]) : 0;
      let end = match?.[2] ? Number(match[2]) : info.size - 1;
      if (match && !match[1] && match[2]) {
        start = Math.max(0, info.size - Number(match[2]));
        end = info.size - 1;
      }
      if (start >= info.size || end < start) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
      end = Math.min(end, info.size - 1);
      const mime = { ".mp3": "audio/mpeg", ".flac": "audio/flac", ".wav": "audio/wav", ".m4a": "audio/mp4", ".ogg": "audio/ogg" };
      const headers = { "Content-Type": mime[path.extname(track.path).toLowerCase()] || "application/octet-stream", "Accept-Ranges": "bytes", "Content-Length": String(end - start + 1), "Cache-Control": "no-store" };
      if (range) headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
      const body = request.method === "HEAD" ? null : Readable.toWeb(createReadStream(track.path, { start, end }));
      return new Response(body, { status: range ? 206 : 200, headers });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  });
}
async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: "#111411",
    show: false,
    title: "heň.",
    webPreferences: { preload: path.join(here, "../preload/index.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true }
  });
  mainWindow.once("ready-to-show", () => mainWindow.show());
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  mainWindow.webContents.on("will-navigate", (event, url) => {
    const dev = process.env.ELECTRON_RENDERER_URL;
    if (!(dev && url.startsWith(dev)) && !url.startsWith("file://")) event.preventDefault();
  });
  if (process.env.ELECTRON_RENDERER_URL) await mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL);
  else await mainWindow.loadFile(path.join(here, "../renderer/index.html"));
}
app.whenReady().then(async () => {
  covers = path.join(app.getPath("userData"), "covers");
  database = new LibraryDatabase(path.join(app.getPath("userData"), "library.sqlite"));
  const mpvRoot = app.isPackaged ? path.join(process.resourcesPath, "mpv") : path.join(app.getAppPath(), "resources", "mpv");
  player = new MpvPlayer(path.join(mpvRoot, "win32-x64", "mpv.exe"), (event) => {
    if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send("player:event", event);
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
  const shortcuts = [
    ["MediaPlayPause", "toggle"],
    ["MediaNextTrack", "next"],
    ["MediaPreviousTrack", "previous"]
  ];
  for (const [key, action] of shortcuts) {
    globalShortcut.register(key, () => {
      if (!mainWindow.isDestroyed()) mainWindow.webContents.send("media:key", action);
    });
  }
});
app.on("window-all-closed", () => app.quit());
app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  player?.close();
  database?.close();
});
