import { ChevronDown, Heart, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward } from 'lucide-react';
import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import type { Translations } from '../i18n';
import type { PlayerState, Track } from '../types';
import { formatTime } from '../lib/demo';
import { AlbumArt } from './AlbumArt';

interface Props {
  t: Translations;
  track?: Track;
  state: PlayerState;
  playing: boolean;
  position: number;
  duration: number;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onToggle: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onShuffle: () => void;
  onRepeat: () => void;
  onSeek: (value: number) => void;
  onFavorite: (id: string) => void;
  /** The queue, rendered below the controls inside the full-screen player. */
  children: ReactNode;
}

/** Phone player: a compact bar above the tabs that expands into a full-screen sheet. */
export function MobilePlayer({ t, track, state, playing, position, duration, open, onOpen, onClose, onToggle, onNext, onPrevious, onShuffle, onRepeat, onSeek, onFavorite, children }: Props) {
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // The system back gesture or button closes the full player instead of leaving the app.
  useEffect(() => {
    if (!open) return;
    history.pushState({ henSheet: true }, '');
    const close = () => closeRef.current();
    window.addEventListener('popstate', close);
    return () => {
      window.removeEventListener('popstate', close);
      if (history.state?.henSheet) history.back();
    };
  }, [open]);

  const total = duration || track?.duration || 0;
  const progress = total > 0 ? Math.min(100, (position / total) * 100) : 0;
  const favorite = Boolean(track && state.favorites.includes(track.id));
  const repeatLabel = state.repeat === 'one' ? t.repeatOne : state.repeat === 'all' ? t.repeatAll : t.repeatOff;
  const playLabel = playing ? t.pause : t.play;
  const playIcon = playing ? <Pause size={24} fill="currentColor" /> : <Play size={24} fill="currentColor" />;

  return (
    <>
      <div className="mini-player" style={{ '--progress': `${progress}%` } as CSSProperties}>
        <button className="mini-main" onClick={onOpen} aria-label={t.nowPlaying}>
          <AlbumArt src={track?.cover} className="mini-art" />
          <span className="mini-copy">
            <strong>{track?.title || t.noTrack}</strong>
            <small>{track ? track.artist || t.unknownArtist : t.noTrackHint}</small>
          </span>
        </button>
        <button className="icon-button mini-button" onClick={onToggle} disabled={!track} aria-label={playLabel}>
          {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
        </button>
        <button className="icon-button mini-button" onClick={onNext} aria-label={t.next}><SkipForward size={20} fill="currentColor" /></button>
        <span className="mini-progress" />
      </div>

      <section className={`player-sheet ${open ? 'open' : ''}`} inert={!open} aria-hidden={!open} role="dialog" aria-label={t.nowPlaying}>
        <header className="sheet-header">
          <button className="icon-button sheet-close" onClick={onClose} aria-label={t.close}><ChevronDown size={26} /></button>
          <span>{t.nowPlaying}</span>
          <span className="sheet-spacer" />
        </header>
        <div className="sheet-scroll">
          <AlbumArt src={track?.cover} className="sheet-art" />
          <div className="sheet-track">
            <div>
              <h2>{track?.title || t.noTrack}</h2>
              <p>{track ? track.artist || t.unknownArtist : t.noTrackHint}</p>
            </div>
            {track && (
              <button className={`icon-button sheet-heart ${favorite ? 'is-favorite' : ''}`} onClick={() => onFavorite(track.id)} aria-label={favorite ? t.removeFavorite : t.addFavorite}>
                <Heart size={24} fill={favorite ? 'currentColor' : 'none'} />
              </button>
            )}
          </div>
          <div className="sheet-seek">
            <input aria-label={t.seek} className="range-input" type="range" min="0" max={total || 1} step="0.1" value={Math.min(position, total || 0)} onChange={(event) => onSeek(Number(event.target.value))} style={{ '--range-fill': `${progress}%` } as CSSProperties} />
            <div><span>{formatTime(position)}</span><span>{formatTime(total)}</span></div>
          </div>
          <div className="sheet-controls">
            <button className={`icon-button ${state.shuffle ? 'control-active' : ''}`} onClick={onShuffle} aria-label={t.shuffle} aria-pressed={state.shuffle}><Shuffle size={21} /></button>
            <button className="icon-button" onClick={onPrevious} aria-label={t.previous}><SkipBack size={26} fill="currentColor" /></button>
            <button className="play-control" onClick={onToggle} disabled={!track} aria-label={playLabel}>{playIcon}</button>
            <button className="icon-button" onClick={onNext} aria-label={t.next}><SkipForward size={26} fill="currentColor" /></button>
            <button className={`icon-button ${state.repeat !== 'off' ? 'control-active' : ''}`} onClick={onRepeat} aria-label={repeatLabel}>{state.repeat === 'one' ? <Repeat1 size={22} /> : <Repeat size={22} />}</button>
          </div>
          <div className="sheet-queue">{children}</div>
        </div>
      </section>
    </>
  );
}
