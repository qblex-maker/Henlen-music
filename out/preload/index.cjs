"use strict";
const electron = require("electron");
electron.contextBridge.exposeInMainWorld("henDesktop", {
  load: () => electron.ipcRenderer.invoke("library:load"),
  addFolder: () => electron.ipcRenderer.invoke("library:add-folder"),
  rescan: () => electron.ipcRenderer.invoke("library:rescan"),
  removeFolder: (folder) => electron.ipcRenderer.invoke("library:remove-folder", folder),
  saveState: (state) => electron.ipcRenderer.invoke("state:save", state),
  saveStateSync: (state) => electron.ipcRenderer.sendSync("state:save-sync", state),
  openTelegram: () => electron.ipcRenderer.invoke("external:telegram"),
  playerAvailable: () => electron.ipcRenderer.invoke("player:available"),
  playerLoad: (id, position, paused, volume) => electron.ipcRenderer.invoke("player:load", id, position, paused, volume),
  playerPause: (paused) => electron.ipcRenderer.invoke("player:pause", paused),
  playerSeek: (position) => electron.ipcRenderer.invoke("player:seek", position),
  playerVolume: (volume) => electron.ipcRenderer.invoke("player:volume", volume),
  playerStop: () => electron.ipcRenderer.invoke("player:stop"),
  onPlayerEvent: (callback) => {
    const listener = (_event, event) => callback(event);
    electron.ipcRenderer.on("player:event", listener);
    return () => electron.ipcRenderer.removeListener("player:event", listener);
  },
  onMediaKey: (callback) => {
    const listener = (_event, action) => callback(action);
    electron.ipcRenderer.on("media:key", listener);
    return () => electron.ipcRenderer.removeListener("media:key", listener);
  },
  onScanProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    electron.ipcRenderer.on("scan:progress", listener);
    return () => electron.ipcRenderer.removeListener("scan:progress", listener);
  }
});
