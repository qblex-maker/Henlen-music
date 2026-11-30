import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopPlayerEvent, PlayerState, ScanProgress } from '../src/types';

contextBridge.exposeInMainWorld('henDesktop', {
  load: () => ipcRenderer.invoke('library:load'),
  addFolder: () => ipcRenderer.invoke('library:add-folder'),
  rescan: () => ipcRenderer.invoke('library:rescan'),
  removeFolder: (folder: string) => ipcRenderer.invoke('library:remove-folder', folder),
  saveState: (state: PlayerState) => ipcRenderer.invoke('state:save', state),
  saveStateSync: (state: PlayerState) => ipcRenderer.sendSync('state:save-sync', state),
  openTelegram: () => ipcRenderer.invoke('external:telegram'),
  playerAvailable: () => ipcRenderer.invoke('player:available'),
  playerLoad: (id: string, position: number, paused: boolean, volume: number) => ipcRenderer.invoke('player:load', id, position, paused, volume),
  playerPause: (paused: boolean) => ipcRenderer.invoke('player:pause', paused),
  playerSeek: (position: number) => ipcRenderer.invoke('player:seek', position),
  playerVolume: (volume: number) => ipcRenderer.invoke('player:volume', volume),
  playerStop: () => ipcRenderer.invoke('player:stop'),
  onPlayerEvent: (callback: (event: DesktopPlayerEvent) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, event: DesktopPlayerEvent) => callback(event);
    ipcRenderer.on('player:event', listener);
    return () => ipcRenderer.removeListener('player:event', listener);
  },
  onMediaKey: (callback: (action: 'toggle' | 'next' | 'previous') => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: 'toggle' | 'next' | 'previous') => callback(action);
    ipcRenderer.on('media:key', listener);
    return () => ipcRenderer.removeListener('media:key', listener);
  },
  onScanProgress: (callback: (progress: ScanProgress) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, progress: ScanProgress) => callback(progress);
    ipcRenderer.on('scan:progress', listener);
    return () => ipcRenderer.removeListener('scan:progress', listener);
  },
});