"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// electron/player.ts
var player_exports = {};
__export(player_exports, {
  MpvPlayer: () => MpvPlayer
});
module.exports = __toCommonJS(player_exports);
var import_node_child_process = require("node:child_process");
var import_node_fs = require("node:fs");
var import_node_net = require("node:net");
var import_node_crypto = require("node:crypto");
var MpvPlayer = class {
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
    return process.platform === "win32" && (0, import_node_fs.existsSync)(this.binary);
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
    const pipe = `\\\\.\\pipe\\hen-${process.pid}-${(0, import_node_crypto.randomBytes)(8).toString("hex")}`;
    this.process = (0, import_node_child_process.spawn)(this.binary, [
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
        const candidate = (0, import_node_net.createConnection)(pipe);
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
};
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  MpvPlayer
});
