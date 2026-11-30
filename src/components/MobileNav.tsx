import { Clock3, Heart, Home, ListMusic, Settings2 } from 'lucide-react';
import type { Translations } from '../i18n';

export type NavView = 'library' | 'favorites' | 'recent' | 'playlists' | 'settings';

interface Props {
  t: Translations;
  view: string;
  onChange: (view: NavView) => void;
}

/** Bottom tab bar used on phones instead of the sidebar. */
export function MobileNav({ t, view, onChange }: Props) {
  const items = [
    { id: 'library', icon: Home, label: t.library },
    { id: 'favorites', icon: Heart, label: t.favorites },
    { id: 'recent', icon: Clock3, label: t.tabRecent },
    { id: 'playlists', icon: ListMusic, label: t.tabPlaylists },
    { id: 'settings', icon: Settings2, label: t.settings },
  ] as const;
  return (
    <nav className="mobile-nav" aria-label="Menu">
      {items.map(({ id, icon: Icon, label }) => {
        const active = view === id || (id === 'playlists' && view === 'playlist');
        return (
          <button key={id} className={`mobile-tab ${active ? 'active' : ''}`} onClick={() => onChange(id)} aria-current={active ? 'page' : undefined}>
            <Icon size={21} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
