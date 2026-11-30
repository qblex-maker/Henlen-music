import { CSS } from '@dnd-kit/utilities';
import { useSortable } from '@dnd-kit/sortable';
import { GripVertical, Heart, MoreHorizontal, Pause, Play } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { Translations } from '../i18n';
import type { Playlist, Track } from '../types';
import { formatTime } from '../lib/demo';
import { AlbumArt } from './AlbumArt';

interface Props {
  track: Track;
  index: number;
  t: Translations;
  active: boolean;
  playing: boolean;
  favorite: boolean;
  sortable: boolean;
  menuOpen: boolean;
  playlists: Playlist[];
  inPlaylist: boolean;
  onPlay: () => void;
  onFavorite: () => void;
  onMenu: () => void;
  onQueue: () => void;
  onAddToPlaylist: (id: string) => void;
  onRemoveFromPlaylist: () => void;
}

export function TrackRow({ track, index, t, active, playing, favorite, sortable, menuOpen, playlists, inPlaylist, onPlay, onFavorite, onMenu, onQueue, onAddToPlaylist, onRemoveFromPlaylist }: Props) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: track.id, disabled: !sortable });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.6 : 1, zIndex: menuOpen ? 4 : undefined };
  return (
    <div ref={setNodeRef} style={style} className={`track-row ${active ? 'track-active' : ''} ${track.available === false ? 'track-unavailable' : ''}`} onDoubleClick={onPlay}>
      <div className="track-index">
        {sortable ? <button ref={setActivatorNodeRef} {...attributes} {...listeners} className="drag-handle" aria-label={t.playlists}><GripVertical size={16} /></button> : <><span>{String(index + 1).padStart(2, '0')}</span><button className="row-play" onClick={onPlay} aria-label={active && playing ? t.pause : t.play}>{active && playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}</button></>}
      </div>
      <button className="track-main" onClick={onPlay} title={track.available === false ? t.fileUnavailable : track.title}>
        <AlbumArt src={track.cover} className="track-art" />
        <span className="track-copy"><strong>{track.title}</strong><span>{track.artist || t.unknownArtist}</span></span>
      </button>
      <span className="track-album">{track.album || t.unknownAlbum}</span>
      <div className="track-actions">
        <button className={`icon-button row-heart ${favorite ? 'is-favorite' : ''}`} onClick={onFavorite} aria-label={favorite ? t.removeFavorite : t.addFavorite} title={favorite ? t.removeFavorite : t.addFavorite}><Heart size={16} fill={favorite ? 'currentColor' : 'none'} /></button>
        <span className="track-duration">{formatTime(track.duration)}</span>
        <div className="menu-anchor"><button className="icon-button more-button" onClick={onMenu} aria-label={t.more} aria-expanded={menuOpen} title={t.more}><MoreHorizontal size={18} /></button>
          {menuOpen && <div className="track-menu" role="menu"><button role="menuitem" onClick={onQueue}>{t.addToQueue}</button>{inPlaylist && <button role="menuitem" onClick={onRemoveFromPlaylist}>{t.removeFromPlaylist}</button>}<div className="menu-separator" /><div className="menu-heading">{t.addToPlaylist}</div>{playlists.length ? playlists.map((playlist) => <button role="menuitem" key={playlist.id} onClick={() => onAddToPlaylist(playlist.id)}>{playlist.name}</button>) : <span className="menu-empty">{t.noPlaylists}</span>}</div>}
        </div>
      </div>
    </div>
  );
}