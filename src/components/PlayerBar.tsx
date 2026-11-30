import { Heart, ListMusic, Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { PlayerState, Track } from '../types';
import type { Translations } from '../i18n';
import { formatTime } from '../lib/demo';
import { AlbumArt } from './AlbumArt';

interface Props {
  t: Translations;
  track?: Track;
  state: PlayerState;
  playing: boolean;
  position: number;
  duration: number;
  queueOpen: boolean;
  onToggle: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onShuffle: () => void;
  onRepeat: () => void;
  onSeek: (value: number) => void;
  onVolume: (value: number) => void;
  onFavorite: (id: string) => void;
  onQueue: () => void;
}

export function PlayerBar({ t, track, state, playing, position, duration, queueOpen, onToggle, onNext, onPrevious, onShuffle, onRepeat, onSeek, onVolume, onFavorite, onQueue }: Props) {
  const favorite = track && state.favorites.includes(track.id);
  const effectiveDuration = duration || track?.duration || 0;
  const progress = effectiveDuration > 0 ? Math.min(100, position / effectiveDuration * 100) : 0;
  const repeatLabel = state.repeat === 'one' ? t.repeatOne : state.repeat === 'all' ? t.repeatAll : t.repeatOff;
  return (
    <footer className="player-bar">
      <div className="player-track">
        <AlbumArt src={track?.cover} className="player-art" />
        <div className="player-track-copy">
          <strong>{track?.title || t.noTrack}</strong>
          <span>{track ? (track.artist || t.unknownArtist) : t.noTrackHint}</span>
        </div>
        {track && <button className={`icon-button favorite-player ${favorite ? 'is-favorite' : ''}`} onClick={() => onFavorite(track.id)} aria-label={favorite ? t.removeFavorite : t.addFavorite} title={favorite ? t.removeFavorite : t.addFavorite}><Heart size={17} fill={favorite ? 'currentColor' : 'none'} /></button>}
      </div>
      <div className="player-center">
        <div className="transport-controls">
          <button className={`icon-button small-control ${state.shuffle ? 'control-active' : ''}`} onClick={onShuffle} aria-label={t.shuffle} aria-pressed={state.shuffle} title={t.shuffle}><Shuffle size={16} /></button>
          <button className="icon-button transport-side" onClick={onPrevious} aria-label={t.previous} title={t.previous}><SkipBack size={19} fill="currentColor" /></button>
          <button className="play-control" onClick={onToggle} aria-label={playing ? t.pause : t.play} title={playing ? t.pause : t.play} disabled={!track}>{playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}</button>
          <button className="icon-button transport-side" onClick={onNext} aria-label={t.next} title={t.next}><SkipForward size={19} fill="currentColor" /></button>
          <button className={`icon-button small-control ${state.repeat !== 'off' ? 'control-active' : ''}`} onClick={onRepeat} aria-label={repeatLabel} title={repeatLabel}>{state.repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}</button>
        </div>
        <div className="seek-row">
          <span>{formatTime(position)}</span>
          <input aria-label={t.seek} className="range-input seek-input" type="range" min="0" max={effectiveDuration || 1} step="0.1" value={Math.min(position, effectiveDuration || 0)} onChange={(event) => onSeek(Number(event.target.value))} style={{ '--range-fill': `${progress}%` } as CSSProperties} />
          <span>{formatTime(effectiveDuration)}</span>
        </div>
      </div>
      <div className="player-extra">
        <button className={`icon-button queue-toggle ${queueOpen ? 'control-active' : ''}`} onClick={onQueue} aria-label={queueOpen ? t.closeQueue : t.viewQueue} title={queueOpen ? t.closeQueue : t.viewQueue}><ListMusic size={18} /></button>
        <span className="player-divider" />
        <button className="icon-button volume-icon" onClick={() => onVolume(state.volume > 0 ? 0 : 0.7)} aria-label={t.volume} title={t.volume}>{state.volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}</button>
        <input aria-label={t.volume} className="range-input volume-input" type="range" min="0" max="1" step="0.01" value={state.volume} onChange={(event) => onVolume(Number(event.target.value))} style={{ '--range-fill': `${state.volume * 100}%` } as CSSProperties} />
      </div>
    </footer>
  );
}