export type Language = 'tk' | 'tr' | 'ru' | 'en';
export type Theme = 'dark' | 'light';
export type RepeatMode = 'off' | 'all' | 'one';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover?: string;
  audioUrl: string;
  folder?: string;
  isDemo?: boolean;
  available?: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  trackIds: string[];
}

export interface PlayerState {
  language: Language;
  theme: Theme;
  favorites: string[];
  recent: string[];
  playlists: Playlist[];
  queue: string[];
  currentId: string | null;
  currentTime: number;
  volume: number;
  shuffle: boolean;
  repeat: RepeatMode;
}

export interface LibrarySnapshot {
  tracks: Track[];
  folders: string[];
  state?: Partial<PlayerState>;
  errors?: number;
}

export interface ScanProgress {
  done: number;
  total: number;
}

export interface DesktopPlayerEvent {
  type: 'time' | 'duration' | 'ended' | 'error';
  value?: number;
}

export interface DesktopAPI {
  load: () => Promise<LibrarySnapshot>;
  addFolder: () => Promise<LibrarySnapshot | null>;
  rescan: () => Promise<LibrarySnapshot>;
  removeFolder: (folder: string) => Promise<LibrarySnapshot>;
  saveState: (state: PlayerState) => Promise<void>;
  saveStateSync: (state: PlayerState) => void;
  openTelegram: () => Promise<void>;
  playerAvailable: () => Promise<boolean>;
  playerLoad: (id: string, position: number, paused: boolean, volume: number) => Promise<void>;
  playerPause: (paused: boolean) => Promise<void>;
  playerSeek: (position: number) => Promise<void>;
  playerVolume: (volume: number) => Promise<void>;
  playerStop: () => Promise<void>;
  onPlayerEvent: (callback: (event: DesktopPlayerEvent) => void) => () => void;
  onMediaKey: (callback: (action: 'toggle' | 'next' | 'previous') => void) => () => void;
  onScanProgress: (callback: (progress: ScanProgress) => void) => () => void;
}

declare global {
  interface Window {
    henDesktop?: DesktopAPI;
  }
}