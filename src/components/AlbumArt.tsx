import { Music2 } from 'lucide-react';

export function AlbumArt({ src, className = '' }: { src?: string; className?: string }) {
  return (
    <span className={`album-art ${className}`}>
      {src ? <img src={src} alt="" draggable={false} /> : <Music2 aria-hidden="true" />}
    </span>
  );
}