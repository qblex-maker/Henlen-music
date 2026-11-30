import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

/**
 * Lets phones offer "Install app" when the single index.html is hosted over HTTPS.
 * The manifest is built at runtime from the icons in index.html, so the app stays one file.
 */
function registerManifest(): void {
  if (!/^https?:$/.test(location.protocol)) return;
  try {
    const icons = [...document.querySelectorAll<HTMLLinkElement>('link[rel="icon"][type="image/png"]')]
      .map((link) => ({ src: link.href, sizes: link.sizes.value || '64x64', type: 'image/png', purpose: 'any' }));
    const manifest = {
      name: 'heň.', short_name: 'heň.', description: 'Öz sazyň. Öz dünýäň.',
      start_url: location.pathname, scope: new URL('.', location.href).pathname,
      display: 'standalone', orientation: 'portrait', background_color: '#111411', theme_color: '#111411', icons,
    };
    const link = document.createElement('link');
    link.rel = 'manifest';
    link.href = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
    document.head.append(link);
  } catch {
    // The app works the same without an install manifest.
  }
}

registerManifest();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
