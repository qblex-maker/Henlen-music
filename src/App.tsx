import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowRight, Check, Clock3, Disc3, FolderPlus, GripVertical, Heart, Headphones, Home, ListMusic, MoreHorizontal, Music2, Plus, Search, Settings2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlbumArt } from './components/AlbumArt';
import { PlayerBar } from './components/PlayerBar';
import { Settings } from './components/Settings';
import { TrackRow } from './components/TrackRow';
import { MobileNav } from './components/MobileNav';
import { MobilePlayer } from './components/MobilePlayer';
import { MOBILE_QUERY, useMediaQuery } from './lib/useMediaQuery';
import { dictionaries, type Translations } from './i18n';
import { addBrowserFiles, readBrowserLibrary, removeBrowserFolder } from './lib/browserLibrary';
import { demoTracks, initialPlayerState } from './lib/demo';
import { shuffled, shuffleUpcoming } from './lib/queue';
import type { Language, LibrarySnapshot, PlayerState, Theme, Track } from './types';

type View = 'library' | 'favorites' | 'recent' | 'playlists' | 'playlist' | 'settings';
type Modal = 'create' | 'rename' | 'delete' | null;

function QueueItem({ track, t, onPlay, onRemove }: { track: Track; t: Translations; onPlay: () => void; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: track.id });
  return <div ref={setNodeRef} className="queue-item" style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1 }}>
    <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="queue-grip" aria-label={t.upNext}><GripVertical size={14} /></button>
    <button className="queue-song" onClick={onPlay}><AlbumArt src={track.cover} className="queue-art" /><span><strong>{track.title}</strong><small>{track.artist || t.unknownArtist}</small></span></button>
    <button className="icon-button queue-remove" onClick={onRemove} aria-label={t.removeFromQueue} title={t.removeFromQueue}><X size={14} /></button>
  </div>;
}

function sanitizedState(saved: Partial<PlayerState> | undefined, tracks: Track[]): PlayerState {
  const source = { ...initialPlayerState, ...saved };
  const valid = new Set(tracks.map((track) => track.id));
  const currentId = source.currentId && valid.has(source.currentId) ? source.currentId : tracks[0]?.id || null;
  const queue = Array.isArray(source.queue) ? [...new Set(source.queue.filter((id) => valid.has(id)))] : [];
  if (!queue.length) queue.push(...tracks.map((track) => track.id));
  if (currentId && !queue.includes(currentId)) queue.unshift(currentId);
  return {
    language: ['tk', 'tr', 'ru', 'en'].includes(source.language) ? source.language : 'tk',
    theme: source.theme === 'light' ? 'light' : 'dark',
    favorites: Array.isArray(source.favorites) ? source.favorites : [],
    recent: Array.isArray(source.recent) ? source.recent : [],
    playlists: Array.isArray(source.playlists) ? source.playlists.filter((list) => list && typeof list.id === 'string' && typeof list.name === 'string' && Array.isArray(list.trackIds)) : [],
    queue: queue.length ? queue : tracks.map((track) => track.id), currentId,
    currentTime: currentId === source.currentId && Number.isFinite(source.currentTime) ? Math.max(0, source.currentTime) : 0,
    volume: Number.isFinite(source.volume) ? Math.max(0, Math.min(1, source.volume)) : 0.7,
    shuffle: Boolean(source.shuffle), repeat: ['off', 'all', 'one'].includes(source.repeat) ? source.repeat : 'off',
  };
}

export default function App() {
  const [state, setState] = useState<PlayerState>(initialPlayerState);
  const [tracks, setTracks] = useState<Track[]>(demoTracks);
  const [folders, setFolders] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const [mpvAvailable, setMpvAvailable] = useState(false);
  const [view, setView] = useState<View>('library');
  const [playlistId, setPlaylistId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [queueOpen, setQueueOpen] = useState(() => window.innerWidth > 1050);
  const isMobile = useMediaQuery(MOBILE_QUERY);
  const isTouch = useMediaQuery('(pointer: coarse)');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [actualDuration, setActualDuration] = useState(0);
  const [menuId, setMenuId] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [playlistName, setPlaylistName] = useState('');
  const [toast, setToast] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState({ done: 0, total: 0 });
  const audioRef = useRef<HTMLAudioElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);
  const stateRef = useRef(state);
  const tracksRef = useRef(tracks);
  const playingRef = useRef(playing);
  const positionRef = useRef(position);
  const mpvActiveRef = useRef(false);
  const lastCheckpointRef = useRef(0);
  const pendingSeekRef = useRef(0);
  stateRef.current = state;
  tracksRef.current = tracks;
  playingRef.current = playing;
  positionRef.current = position;

  const t = dictionaries[state.language];
  const desktop = Boolean(window.henDesktop);
  // Inside the Android app, external links are handed to the phone's browser or Telegram by the app shell.
  const isNativeApp = Boolean((window as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
  // Phones pick individual songs; desktop browsers and the app pick whole folders.
  const addLabel = !desktop && isTouch ? t.addMusic : t.addFolder;
  const trackMap = useMemo(() => new Map(tracks.map((track) => [track.id, track])), [tracks]);
  const current = state.currentId ? trackMap.get(state.currentId) : undefined;
  const useMpv = Boolean(desktop && mpvAvailable && current && !current.isDemo);
  mpvActiveRef.current = useMpv;
  const selectedPlaylist = state.playlists.find((playlist) => playlist.id === playlistId);
  const isDemo = tracks.length > 0 && tracks.every((track) => track.isDemo);
  const queueIndex = state.currentId ? state.queue.indexOf(state.currentId) : -1;
  const upcomingIds = state.queue.slice(queueIndex >= 0 ? queueIndex + 1 : 0).filter((id) => trackMap.has(id));
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  const showToast = useCallback((message: string) => setToast(message), []);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(''), 3000); return () => window.clearTimeout(timer); }, [toast]);
  useEffect(() => { document.documentElement.dataset.theme = state.theme; document.documentElement.lang = state.language; document.querySelector('meta[name="theme-color"]')?.setAttribute('content', state.theme === 'light' ? '#fafbf8' : '#111411'); }, [state.theme, state.language]);

  useEffect(() => {
    let mounted = true;
    async function load() {
      try {
        let library: LibrarySnapshot;
        if (window.henDesktop) {
          library = await window.henDesktop.load();
          const available = await window.henDesktop.playerAvailable();
          if (mounted) setMpvAvailable(available);
        }
        else {
          const browser = await readBrowserLibrary();
          let saved: Partial<PlayerState> | undefined;
          try { saved = JSON.parse(localStorage.getItem('hen-player-state') || 'null') || undefined; } catch { /* Use defaults. */ }
          library = { ...browser, state: saved };
        }
        if (!mounted) return;
        const loadedTracks = library.tracks.length ? library.tracks : library.folders.length ? [] : demoTracks;
        const loadedState = sanitizedState(library.state, loadedTracks);
        setTracks(loadedTracks);
        setFolders(library.folders);
        pendingSeekRef.current = loadedState.currentTime;
        setPosition(loadedState.currentTime);
        setState(loadedState);
      } catch {
        if (mounted) setTracks(demoTracks);
      } finally { if (mounted) setReady(true); }
    }
    void load();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!ready) return;
    const timer = window.setTimeout(() => {
      if (window.henDesktop) void window.henDesktop.saveState(state).catch(() => undefined);
      else { try { localStorage.setItem('hen-player-state', JSON.stringify(state)); } catch { /* Storage can be unavailable. */ } }
    }, 350);
    return () => window.clearTimeout(timer);
  }, [ready, state]);

  useEffect(() => {
    if (!ready) return;
    const saveBeforeClose = () => {
      const lastState = { ...stateRef.current, currentTime: mpvActiveRef.current ? positionRef.current : audioRef.current?.currentTime || 0 };
      if (window.henDesktop) window.henDesktop.saveStateSync(lastState);
      else { try { localStorage.setItem('hen-player-state', JSON.stringify(lastState)); } catch { /* Storage can be unavailable. */ } }
    };
    window.addEventListener('beforeunload', saveBeforeClose);
    return () => window.removeEventListener('beforeunload', saveBeforeClose);
  }, [ready]);

  useEffect(() => window.henDesktop?.onScanProgress((progress) => setScanProgress(progress)), []);

  const applyLibrary = useCallback((library: LibrarySnapshot) => {
    const nextTracks = library.tracks.length ? library.tracks : library.folders.length ? [] : demoTracks;
    const valid = new Set(nextTracks.map((track) => track.id));
    if (!stateRef.current.currentId || !valid.has(stateRef.current.currentId)) {
      pendingSeekRef.current = 0; setPosition(0); setPlaying(false);
    }
    setTracks(nextTracks);
    setFolders(library.folders);
    setState((previous) => {
      const currentId = previous.currentId && valid.has(previous.currentId) ? previous.currentId : nextTracks[0]?.id || null;
      const queue = previous.queue.filter((id) => valid.has(id));
      if (!queue.length) queue.push(...nextTracks.map((track) => track.id));
      if (currentId && !queue.includes(currentId)) queue.unshift(currentId);
      const currentChanged = currentId !== previous.currentId;
      return { ...previous, currentId, currentTime: currentChanged ? 0 : previous.currentTime, queue: queue.length ? queue : nextTracks.map((track) => track.id) };
    });
  }, []);

  const addFolder = useCallback(async () => {
    if (!window.henDesktop) { (isTouch ? filesInputRef : folderInputRef).current?.click(); return; }
    setScanning(true); setScanProgress({ done: 0, total: 0 });
    try {
      const result = await window.henDesktop.addFolder();
      if (result) { applyLibrary(result); showToast(result.errors ? dictionaries[stateRef.current.language].scanError : dictionaries[stateRef.current.language].folderSelected); }
    } catch { showToast(dictionaries[stateRef.current.language].scanError); }
    finally { setScanning(false); }
  }, [applyLibrary, showToast, isTouch]);

  const importBrowserFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setScanning(true); setScanProgress({ done: 0, total: 0 });
    try {
      const result = await addBrowserFiles(files, (done, total) => setScanProgress({ done, total }));
      void navigator.storage?.persist?.(); applyLibrary(result); showToast(dictionaries[stateRef.current.language][isTouch ? 'musicAdded' : 'folderSelected']);
    } catch { showToast(dictionaries[stateRef.current.language].scanError); }
    finally { setScanning(false); for (const input of [folderInputRef.current, filesInputRef.current]) if (input) input.value = ''; }
  };

  const rescan = async () => {
    if (!window.henDesktop) return;
    setScanning(true); setScanProgress({ done: 0, total: 0 });
    try { const result = await window.henDesktop.rescan(); applyLibrary(result); showToast(result.errors ? t.scanError : t.scanComplete); }
    catch { showToast(t.scanError); } finally { setScanning(false); }
  };

  const removeFolder = async (folder: string) => {
    try {
      const result = window.henDesktop ? await window.henDesktop.removeFolder(folder) : await removeBrowserFolder(folder);
      applyLibrary(result); showToast(t.removedFolder);
    } catch { showToast(t.scanError); }
  };

  const filteredTracks = useMemo(() => {
    let list: Track[] = tracks;
    if (view === 'favorites') list = tracks.filter((track) => state.favorites.includes(track.id));
    if (view === 'recent') list = state.recent.map((id) => trackMap.get(id)).filter((track): track is Track => Boolean(track));
    if (view === 'playlist') list = (selectedPlaylist?.trackIds || []).map((id) => trackMap.get(id)).filter((track): track is Track => Boolean(track));
    const needle = query.trim().toLocaleLowerCase();
    if (needle) list = list.filter((track) => `${track.title} ${track.artist} ${track.album}`.toLocaleLowerCase().includes(needle));
    return list;
  }, [tracks, view, state.favorites, state.recent, trackMap, selectedPlaylist, query]);

  const playTrack = useCallback((id: string, list?: Track[]) => {
    const track = tracksRef.current.find((item) => item.id === id);
    if (!track || track.available === false) { showToast(dictionaries[stateRef.current.language].fileUnavailable); return; }
    if (stateRef.current.currentId === id && playingRef.current) { setPlaying(false); return; }
    const wasCurrent = stateRef.current.currentId === id;
    if (!wasCurrent) { pendingSeekRef.current = 0; setPosition(0); setActualDuration(0); }
    const listQueue = list?.length ? stateRef.current.shuffle ? [id, ...shuffled(list.map((item) => item.id).filter((item) => item !== id))] : list.map((item) => item.id) : null;
    setState((previous) => ({ ...previous, currentId: id, currentTime: wasCurrent ? previous.currentTime : 0,
      queue: listQueue || (previous.queue.includes(id) ? previous.queue : [...previous.queue, id]),
      recent: [id, ...previous.recent.filter((item) => item !== id)].slice(0, 100),
    }));
    setPlaying(true);
  }, [showToast]);

  const togglePlay = useCallback(() => {
    if (!stateRef.current.currentId) {
      if (tracksRef.current[0]) playTrack(tracksRef.current[0].id, tracksRef.current);
      return;
    }
    if (!playingRef.current) setState((previous) => ({ ...previous, recent: [previous.currentId!, ...previous.recent.filter((id) => id !== previous.currentId)].slice(0, 100) }));
    setPlaying((value) => !value);
  }, [playTrack]);

  const seek = useCallback((value: number) => {
    const audio = audioRef.current;
    const max = mpvActiveRef.current ? tracksRef.current.find((track) => track.id === stateRef.current.currentId)?.duration || Number.MAX_SAFE_INTEGER : Number.isFinite(audio?.duration) ? audio!.duration : Number.MAX_SAFE_INTEGER;
    const next = Math.max(0, Math.min(value, max));
    if (mpvActiveRef.current) void window.henDesktop?.playerSeek(next);
    else if (audio && Number.isFinite(audio.duration)) audio.currentTime = next;
    pendingSeekRef.current = next; setPosition(next); setState((previous) => ({ ...previous, currentTime: next }));
  }, []);

  const nextTrack = useCallback((automatic = false) => {
    const currentState = stateRef.current;
    const validQueue = currentState.queue.filter((id) => tracksRef.current.some((track) => track.id === id && track.available !== false));
    const restartCurrent = () => {
      if (mpvActiveRef.current && currentState.currentId) {
        setPosition(0); setState((previous) => ({ ...previous, currentTime: 0 }));
        void window.henDesktop?.playerLoad(currentState.currentId, 0, false, currentState.volume).catch(() => showToast(dictionaries[currentState.language].playbackError));
      } else { seek(0); void audioRef.current?.play(); }
      setPlaying(true);
    };
    if (automatic && currentState.repeat === 'one' && currentState.currentId) { restartCurrent(); return; }
    const index = validQueue.indexOf(currentState.currentId || '');
    let nextId: string | undefined;
    if (index + 1 < validQueue.length) nextId = validQueue[index + 1];
    else if (currentState.repeat === 'all' && validQueue.length) nextId = validQueue[0];
    if (nextId && nextId !== currentState.currentId) playTrack(nextId);
    else if (nextId && currentState.repeat === 'all') restartCurrent();
    else { setPlaying(false); if (automatic) seek(0); }
  }, [playTrack, seek, showToast]);

  const previousTrack = useCallback(() => {
    if (positionRef.current > 3) { seek(0); return; }
    const currentState = stateRef.current;
    const index = currentState.queue.indexOf(currentState.currentId || '');
    const id = currentState.queue[index - 1];
    if (id) playTrack(id); else seek(0);
  }, [playTrack, seek]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !current || !ready) return;
    if (useMpv && window.henDesktop) {
      audio.pause();
      const start = pendingSeekRef.current;
      pendingSeekRef.current = 0;
      void window.henDesktop.playerLoad(current.id, start, !playingRef.current, stateRef.current.volume).catch(() => {
        setPlaying(false); showToast(dictionaries[stateRef.current.language].playbackError);
      });
      return;
    }
    if (mpvAvailable && window.henDesktop) void window.henDesktop.playerStop().catch(() => undefined);
    audio.src = current.audioUrl;
    audio.load();
    const loaded = () => {
      setActualDuration(Number.isFinite(audio.duration) ? audio.duration : current.duration);
      if (pendingSeekRef.current > 0 && Number.isFinite(audio.duration)) audio.currentTime = Math.min(pendingSeekRef.current, audio.duration);
      pendingSeekRef.current = 0;
      if (playingRef.current) void audio.play().catch(() => { setPlaying(false); showToast(dictionaries[stateRef.current.language].playbackError); });
    };
    audio.addEventListener('loadedmetadata', loaded);
    return () => audio.removeEventListener('loadedmetadata', loaded);
  }, [current?.id, current?.audioUrl, ready, showToast, useMpv, mpvAvailable]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !ready || !current) return;
    if (useMpv && window.henDesktop) { void window.henDesktop.playerPause(!playing).catch(() => undefined); return; }
    if (playing) void audio.play().catch(() => { setPlaying(false); showToast(dictionaries[stateRef.current.language].playbackError); });
    else audio.pause();
  }, [playing, current?.id, ready, showToast, useMpv]);
  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = state.volume;
    if (useMpv) void window.henDesktop?.playerVolume(state.volume).catch(() => undefined);
  }, [state.volume, useMpv]);

  useEffect(() => window.henDesktop?.onPlayerEvent((event) => {
    if (!mpvActiveRef.current) return;
    if (event.type === 'time' && typeof event.value === 'number') {
      setPosition(event.value);
      if (Math.abs(event.value - lastCheckpointRef.current) >= 2) {
        lastCheckpointRef.current = event.value;
        setState((previous) => ({ ...previous, currentTime: event.value! }));
      }
    } else if (event.type === 'duration' && typeof event.value === 'number') setActualDuration(event.value);
    else if (event.type === 'ended') nextTrack(true);
    else if (event.type === 'error') { setPlaying(false); showToast(dictionaries[stateRef.current.language].playbackError); }
  }), [nextTrack, showToast]);

  useEffect(() => {
    const unsubscribe = window.henDesktop?.onMediaKey((action) => {
      if (action === 'toggle') togglePlay(); else if (action === 'next') nextTrack(); else previousTrack();
    });
    return unsubscribe;
  }, [togglePlay, nextTrack, previousTrack]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (modal || event.ctrlKey || event.metaKey || event.altKey || target?.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target?.tagName || '') || target?.closest('.drag-handle, .queue-grip')) return;
      if (event.code === 'Space') { event.preventDefault(); if (!event.repeat) togglePlay(); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); seek(positionRef.current + 5); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); seek(positionRef.current - 5); }
      else if (event.key === 'ArrowUp') { event.preventDefault(); setState((previous) => ({ ...previous, volume: Math.min(1, previous.volume + 0.05) })); }
      else if (event.key === 'ArrowDown') { event.preventDefault(); setState((previous) => ({ ...previous, volume: Math.max(0, previous.volume - 0.05) })); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, seek, togglePlay]);

  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (current && 'MediaMetadata' in window) navigator.mediaSession.metadata = new MediaMetadata({ title: current.title, artist: current.artist || t.unknownArtist, album: current.album || t.unknownAlbum, artwork: current.cover ? [{ src: current.cover, sizes: '512x512' }] : [] });
    navigator.mediaSession.setActionHandler('play', () => { if (!playingRef.current) togglePlay(); });
    navigator.mediaSession.setActionHandler('pause', () => { if (playingRef.current) togglePlay(); });
    navigator.mediaSession.setActionHandler('nexttrack', () => nextTrack());
    navigator.mediaSession.setActionHandler('previoustrack', previousTrack);
    navigator.mediaSession.playbackState = playing ? 'playing' : 'paused';
  }, [current, playing, t, togglePlay, nextTrack, previousTrack]);

  useEffect(() => {
    const closeMenu = (event: MouseEvent) => { if (!(event.target as HTMLElement).closest('.menu-anchor, .playlist-options-anchor')) setMenuId(null); };
    document.addEventListener('click', closeMenu);
    return () => document.removeEventListener('click', closeMenu);
  }, []);

  const toggleFavorite = (id: string) => setState((previous) => ({ ...previous, favorites: previous.favorites.includes(id) ? previous.favorites.filter((item) => item !== id) : [...previous.favorites, id] }));
  const toggleShuffle = () => {
    const currentState = stateRef.current;
    const queue = currentState.shuffle ? currentState.queue : shuffleUpcoming(currentState.queue, currentState.currentId);
    setState((previous) => ({ ...previous, shuffle: !previous.shuffle, queue }));
  };
  const addToQueue = (id: string) => {
    setState((previous) => ({ ...previous, queue: id === previous.currentId ? previous.queue : [...previous.queue.filter((item) => item !== id), id] }));
    setMenuId(null); setQueueOpen(true); showToast(t.addedToQueue);
  };
  const addToPlaylist = (trackId: string, targetId: string) => {
    const target = state.playlists.find((list) => list.id === targetId);
    if (target?.trackIds.includes(trackId)) showToast(t.alreadyInPlaylist);
    else { setState((previous) => ({ ...previous, playlists: previous.playlists.map((list) => list.id === targetId ? { ...list, trackIds: [...list.trackIds, trackId] } : list) })); showToast(t.addedToPlaylist); }
    setMenuId(null);
  };
  const removeFromPlaylist = (trackId: string) => {
    setState((previous) => ({ ...previous, playlists: previous.playlists.map((list) => list.id === playlistId ? { ...list, trackIds: list.trackIds.filter((id) => id !== trackId) } : list) }));
    setMenuId(null);
  };
  const reorderPlaylist = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id || !selectedPlaylist) return;
    const oldIndex = selectedPlaylist.trackIds.indexOf(String(active.id));
    const newIndex = selectedPlaylist.trackIds.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    setState((previous) => ({ ...previous, playlists: previous.playlists.map((list) => list.id === playlistId ? { ...list, trackIds: arrayMove(list.trackIds, oldIndex, newIndex) } : list) }));
  };
  const reorderQueue = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setState((previous) => { const oldIndex = previous.queue.indexOf(String(active.id)); const newIndex = previous.queue.indexOf(String(over.id)); return oldIndex < 0 || newIndex < 0 ? previous : { ...previous, queue: arrayMove(previous.queue, oldIndex, newIndex) }; });
  };
  const openCreate = () => { setPlaylistName(''); setModal('create'); };
  const submitPlaylist = (event: FormEvent) => {
    event.preventDefault();
    const name = playlistName.trim();
    if (!name) return;
    if (modal === 'rename' && playlistId) setState((previous) => ({ ...previous, playlists: previous.playlists.map((list) => list.id === playlistId ? { ...list, name } : list) }));
    else { const id = crypto.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`; setState((previous) => ({ ...previous, playlists: [...previous.playlists, { id, name, trackIds: [] }] })); setPlaylistId(id); setView('playlist'); setQuery(''); }
    setModal(null);
  };
  const deletePlaylist = () => {
    setState((previous) => ({ ...previous, playlists: previous.playlists.filter((list) => list.id !== playlistId) }));
    setPlaylistId(null); setView('library'); setModal(null); showToast(t.playlistDeleted);
  };
  const changeView = (next: View) => { setView(next); setQuery(''); setMenuId(null); };
  const title = view === 'favorites' ? t.favorites : view === 'recent' ? t.recent : view === 'playlist' ? selectedPlaylist?.name || t.playlists : t.collection;
  const emptyTitle = query ? t.noResults : view === 'favorites' ? t.emptyFavorites : view === 'recent' ? t.emptyRecent : view === 'playlist' ? t.emptyPlaylist : t.noMusic;
  const emptyHint = query ? t.noResultsHint : view === 'favorites' ? t.emptyFavoritesHint : view === 'recent' ? t.emptyRecentHint : view === 'playlist' ? t.emptyPlaylistHint : t.noMusicHint;

  const cycleRepeat = () => setState((previous) => ({ ...previous, repeat: previous.repeat === 'off' ? 'all' : previous.repeat === 'all' ? 'one' : 'off' }));
  const queueSection = (<><div className="queue-heading"><div><h3>{t.upNext}</h3><span>{upcomingIds.length} {t.songCount}</span></div>{upcomingIds.length > 0 && <button className="queue-clear" onClick={() => setState((previous) => ({ ...previous, queue: previous.currentId ? [previous.currentId] : [] }))}>{t.clearQueue}</button>}</div><div className="queue-list">{upcomingIds.length ? <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorderQueue}><SortableContext items={upcomingIds} strategy={verticalListSortingStrategy}>{upcomingIds.map((id) => { const track = trackMap.get(id); return track ? <QueueItem key={id} track={track} t={t} onPlay={() => playTrack(id)} onRemove={() => setState((previous) => ({ ...previous, queue: previous.queue.filter((item) => item !== id) }))} /> : null; })}</SortableContext></DndContext> : <div className="queue-empty"><Headphones size={20} /><p>{t.queueEmpty}</p><small>{t.queueHint}</small></div>}</div></>);
  const playlistsPage = (
    <div className="playlists-page">
      <div className="library-heading"><div><h2>{t.yourPlaylists}</h2><p>{state.playlists.length} · {t.playlists}</p></div><button className="play-all-button" onClick={openCreate}><Plus size={14} />{t.createPlaylist}</button></div>
      {state.playlists.length ? <div className="playlist-cards">{state.playlists.map((list) => { const first = list.trackIds.map((id) => trackMap.get(id)).find((track) => track?.cover); return <button key={list.id} className="playlist-card" onClick={() => { setPlaylistId(list.id); changeView('playlist'); }}><AlbumArt src={first?.cover} className="playlist-card-art" /><span><strong>{list.name}</strong><small>{list.trackIds.length} {t.songCount}</small></span></button>; })}</div> : <div className="empty-state"><span className="empty-icon"><ListMusic size={22} /></span><strong>{t.noPlaylists}</strong><button className="secondary-button" onClick={openCreate}><Plus size={16} />{t.createPlaylist}</button></div>}
    </div>
  );
  const mobileChrome = (
    <>
      <MobilePlayer t={t} track={current} state={state} playing={playing} position={position} duration={actualDuration} open={sheetOpen} onOpen={() => setSheetOpen(true)} onClose={() => setSheetOpen(false)} onToggle={togglePlay} onNext={() => nextTrack()} onPrevious={previousTrack} onShuffle={toggleShuffle} onRepeat={cycleRepeat} onSeek={seek} onFavorite={toggleFavorite}>{queueSection}</MobilePlayer>
      <MobileNav t={t} view={view} onChange={changeView} />
    </>
  );
  return <div className="app-shell">
    <input ref={folderInputRef} className="hidden-input" type="file" multiple accept=".mp3,.flac,.wav,.m4a,.ogg" {...({ webkitdirectory: '', directory: '' } as Record<string, string>)} onChange={(event) => void importBrowserFiles(event.target.files)} />
    <input ref={filesInputRef} className="hidden-input" type="file" multiple accept="audio/*,.mp3,.flac,.wav,.m4a,.ogg" onChange={(event) => void importBrowserFiles(event.target.files)} />
    <audio ref={audioRef} onTimeUpdate={() => { const value = audioRef.current?.currentTime || 0; setPosition(value); if (Math.abs(value - lastCheckpointRef.current) >= 2) { lastCheckpointRef.current = value; setState((previous) => ({ ...previous, currentTime: value })); } }} onEnded={() => nextTrack(true)} onError={() => { if (playingRef.current) { setPlaying(false); showToast(dictionaries[stateRef.current.language].playbackError); } }} />
    <div className="workspace">
      {!isMobile && <aside className="sidebar">
        <div className="brand"><span className="brand-mark"><span /><span /><span /><span /></span><span className="brand-name">heň<span>.</span></span><span className="brand-caption">{t.localOnly}</span></div>
        <div className="sidebar-section-label">MENU</div>
        <nav className="primary-nav" aria-label="Menu">
          <button className={`nav-item ${view === 'library' ? 'active' : ''}`} onClick={() => changeView('library')}><Home size={19} /><span>{t.library}</span>{view === 'library' && <span className="nav-active-dot" />}</button>
          <button className={`nav-item ${view === 'favorites' ? 'active' : ''}`} onClick={() => changeView('favorites')}><Heart size={19} /><span>{t.favorites}</span></button>
          <button className={`nav-item ${view === 'recent' ? 'active' : ''}`} onClick={() => changeView('recent')}><Clock3 size={19} /><span>{t.recent}</span></button>
        </nav>
        <div className="sidebar-divider" />
        <div className="sidebar-section-heading"><span>{t.playlists.toUpperCase()}</span><button className="icon-button sidebar-plus" onClick={openCreate} aria-label={t.createPlaylist} title={t.createPlaylist}><Plus size={18} /></button></div>
        <div className="playlist-nav">{state.playlists.map((playlist) => <button key={playlist.id} className={`playlist-nav-item ${view === 'playlist' && playlistId === playlist.id ? 'active' : ''}`} onClick={() => { setPlaylistId(playlist.id); changeView('playlist'); }}><ListMusic size={17} /><span>{playlist.name}</span></button>)}<button className="playlist-create" onClick={openCreate}><span><Plus size={15} /></span>{t.createPlaylist}</button></div>
        <div className="sidebar-bottom"><button className={`nav-item settings-nav ${view === 'settings' ? 'active' : ''}`} onClick={() => changeView('settings')}><Settings2 size={19} /><span>{t.settings}</span></button><div className="sidebar-footer"><span className="offline-indicator" /><div><strong>{t.offline}</strong><small>{t.libraryFooter}</small></div></div></div>
      </aside>}
      <main className="main-column">
        <header className="topbar"><span className="brand-mark topbar-mark"><span /><span /><span /><span /></span><div className="breadcrumbs"><span>heň.</span><span className="breadcrumb-slash">/</span><strong>{view === 'settings' ? t.settings : view === 'playlist' ? selectedPlaylist?.name : view === 'favorites' ? t.favorites : view === 'recent' ? t.recent : t.library}</strong></div><div className="topbar-right"><label className="search-box"><Search size={18} /><input value={query} onChange={(event) => { setQuery(event.target.value); if (view === 'settings' || view === 'playlists') setView('library'); }} placeholder={t.search} aria-label={t.search} /><span className="search-shortcut">/</span></label><button className="top-settings icon-button" onClick={() => changeView('settings')} aria-label={t.openSettings} title={t.openSettings}><Settings2 size={19} /></button></div></header>
        <div className="main-scroll" key={view}>
          {view === 'settings' ? <Settings t={t} state={state} folders={folders} scanning={scanning} desktop={desktop} addLabel={addLabel} onLanguage={(language: Language) => setState((previous) => ({ ...previous, language }))} onTheme={(theme: Theme) => setState((previous) => ({ ...previous, theme }))} onAddFolder={() => void addFolder()} onRescan={() => void rescan()} onRemoveFolder={(folder) => void removeFolder(folder)} onTelegram={() => { if (window.henDesktop) void window.henDesktop.openTelegram(); else if (isNativeApp) window.location.href = 'https://t.me/qblex'; else window.open('https://t.me/qblex', '_blank', 'noopener,noreferrer'); }} onCopyLink={() => { void (navigator.clipboard?.writeText('https://t.me/qblex').then(() => showToast(t.copied)) ?? Promise.resolve()).catch(() => undefined); }} /> : view === 'playlists' ? playlistsPage : <>
            {view === 'library' && !query && <section className="library-hero"><div className="hero-content"><div className="hero-eyebrow"><span />{t.personalSpace}</div><h1>{t.heroTitle}</h1><p>{t.heroDescription}</p><button className="hero-button" onClick={() => void addFolder()} disabled={scanning}><FolderPlus size={17} />{addLabel}<ArrowRight size={16} /></button></div></section>}
            <section className={`library-content ${view !== 'library' || query ? 'subview-content' : ''}`}>
              {view !== 'library' || query ? <div className="subview-overline">HEŇ. / {view === 'playlist' ? t.playlists.toUpperCase() : t.library.toUpperCase()}</div> : null}
              <div className="library-heading"><div><div className="title-line"><h2>{query ? t.songs : title}</h2>{view === 'playlist' && selectedPlaylist && <div className="playlist-options-anchor"><button className="icon-button" onClick={() => setMenuId(menuId === 'playlist-options' ? null : 'playlist-options')} aria-label={t.more}><MoreHorizontal size={19} /></button>{menuId === 'playlist-options' && <div className="track-menu playlist-options"><button onClick={() => { setPlaylistName(selectedPlaylist.name); setModal('rename'); setMenuId(null); }}>{t.rename}</button><button className="danger-text" onClick={() => { setModal('delete'); setMenuId(null); }}>{t.delete}</button></div>}</div>}</div><p>{view === 'library' && !query ? t.collectionDesc : `${filteredTracks.length} ${t.songCount}`}</p></div><div className="library-heading-actions">{view === 'library' && <span className="library-count">{filteredTracks.length} {t.songCount}</span>}<button className="play-all-button" onClick={() => { if (filteredTracks[0]) playTrack(filteredTracks[0].id, filteredTracks); }} disabled={!filteredTracks.length}><span><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M7 3.5v17l13-8.5z" /></svg></span>{t.playAll}</button></div></div>
              {isDemo && view === 'library' && !query && <div className="sample-note"><Disc3 size={15} /><span><strong>{t.sampleLibrary}</strong><span>{t.sampleNotice}</span></span></div>}
              {scanning && <div className="scan-line"><span className="scan-pulse" />{t.scanning}{scanProgress.total ? ` ${scanProgress.done}/${scanProgress.total}` : '...'}</div>}
              <div className="table-header"><span>#</span><span>{t.title}</span><span>{t.album}</span><span>{t.duration}</span></div>
              {filteredTracks.length ? <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={reorderPlaylist}><SortableContext items={filteredTracks.map((track) => track.id)} strategy={verticalListSortingStrategy}><div className="track-list">{filteredTracks.map((track, index) => <TrackRow key={track.id} track={track} index={index} t={t} active={state.currentId === track.id} playing={playing} favorite={state.favorites.includes(track.id)} sortable={view === 'playlist' && !query} menuOpen={menuId === track.id} playlists={state.playlists} inPlaylist={view === 'playlist'} onPlay={() => playTrack(track.id, filteredTracks)} onFavorite={() => toggleFavorite(track.id)} onMenu={() => setMenuId(menuId === track.id ? null : track.id)} onQueue={() => addToQueue(track.id)} onAddToPlaylist={(id) => addToPlaylist(track.id, id)} onRemoveFromPlaylist={() => removeFromPlaylist(track.id)} />)}</div></SortableContext></DndContext> : <div className="empty-state"><span className="empty-icon"><Music2 size={22} /></span><strong>{emptyTitle}</strong><p>{emptyHint}</p>{view === 'library' && !query && <button className="secondary-button" onClick={() => void addFolder()}><FolderPlus size={16} />{addLabel}</button>}</div>}
              <div className="library-end"><span><span className="offline-indicator" />{t.offline}</span><span>heň. / {t.localOnly}</span></div>
            </section>
          </>}
        </div>
      </main>

      {!isMobile && queueOpen && <aside className="now-panel"><div className="now-heading"><span>{t.nowPlaying}</span><button className="icon-button close-now" onClick={() => setQueueOpen(false)} aria-label={t.closeQueue}><X size={18} /></button></div><AlbumArt src={current?.cover} className="now-art" /><div className="now-track"><div><h2>{current?.title || t.noTrack}</h2><p>{current ? current.artist || t.unknownArtist : t.noTrackHint}</p></div>{current && <button className={`icon-button now-heart ${state.favorites.includes(current.id) ? 'is-favorite' : ''}`} onClick={() => toggleFavorite(current.id)} aria-label={state.favorites.includes(current.id) ? t.removeFavorite : t.addFavorite}><Heart size={19} fill={state.favorites.includes(current.id) ? 'currentColor' : 'none'} /></button>}</div><div className="now-album"><span>{t.album}</span><strong>{current?.album || t.unknownAlbum}</strong></div>{queueSection}<div className="now-bottom"><span className="offline-indicator" /> {t.offline}<span> / </span> heň.</div></aside>}
    </div>
    {isMobile ? mobileChrome : <PlayerBar t={t} track={current} state={state} playing={playing} position={position} duration={actualDuration} queueOpen={queueOpen} onToggle={togglePlay} onNext={() => nextTrack()} onPrevious={previousTrack} onShuffle={toggleShuffle} onRepeat={cycleRepeat} onSeek={seek} onVolume={(volume) => setState((previous) => ({ ...previous, volume }))} onFavorite={toggleFavorite} onQueue={() => setQueueOpen((value) => !value)} />}
    {modal && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setModal(null); }}><div className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><div className="modal-heading"><div><span className="section-kicker">HEŇ. / {t.playlists.toUpperCase()}</span><h2 id="modal-title">{modal === 'delete' ? t.deletePlaylist : modal === 'rename' ? t.rename : t.newPlaylist}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label={t.close}><X size={18} /></button></div>{modal === 'delete' ? <><p className="modal-copy">{t.deletePlaylistHint}</p><div className="modal-actions"><button className="secondary-button" onClick={() => setModal(null)}>{t.cancel}</button><button className="danger-button" onClick={deletePlaylist}>{t.delete}</button></div></> : <form onSubmit={submitPlaylist}><label className="form-label" htmlFor="playlist-name">{t.playlistName}</label><input autoFocus id="playlist-name" value={playlistName} onChange={(event) => setPlaylistName(event.target.value)} placeholder={t.playlistPlaceholder} maxLength={80} /><div className="modal-actions"><button className="secondary-button" type="button" onClick={() => setModal(null)}>{t.cancel}</button><button className="primary-button" type="submit" disabled={!playlistName.trim()}>{modal === 'rename' ? t.save : t.create}</button></div></form>}</div></div>}
    {toast && <div className="toast" role="status"><Check size={16} />{toast}</div>}
  </div>;
}