import type { PlayerState, Track } from '../types';
import forest from '../assets/art/forest.jpg';
import water from '../assets/art/water.jpg';
import sand from '../assets/art/sand.jpg';
import night from '../assets/art/night.jpg';

// The sample songs are synthesized in the browser, so no audio files have to ship
// next to index.html. Covers are bundled into the page as well.
const SAMPLE_RATE = 16000;
const SAMPLE_SECONDS = 18;
const chords = [
  [196.0, 246.94, 293.66],
  [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63],
  [164.81, 196.0, 246.94],
  [146.83, 185.0, 220.0],
];

/** Builds a small mono 16-bit WAV file for one of the sample songs. */
export function buildDemoWav(index: number): Uint8Array<ArrayBuffer> {
  const chord = chords[index % chords.length];
  const count = SAMPLE_RATE * SAMPLE_SECONDS;
  const bytes = new Uint8Array(44 + count * 2);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => { for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true); view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i += 1) {
    const time = i / SAMPLE_RATE;
    const fade = Math.min(1, time / 1.2, (SAMPLE_SECONDS - time) / 2);
    const pulse = 0.76 + 0.24 * Math.sin(2 * Math.PI * 0.14 * time);
    let value = 0;
    for (const frequency of chord) value += Math.sin(2 * Math.PI * frequency * time);
    value = value / 3 + 0.12 * Math.sin(2 * Math.PI * (chord[index % 3] / 2) * time);
    view.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, value * fade * pulse * 0.36)) * 32767), true);
  }
  return bytes;
}

const sampleUrls = new Map<number, string>();
/** Creates the audio only when a sample is actually loaded, then reuses it. */
function demoAudioUrl(index: number): string {
  let url = sampleUrls.get(index);
  if (!url) {
    url = URL.createObjectURL(new Blob([buildDemoWav(index)], { type: 'audio/wav' }));
    sampleUrls.set(index, url);
  }
  return url;
}

function sample(index: number, title: string, album: string, cover: string): Track {
  return {
    id: `demo-${index + 1}`, title, artist: 'heň. studio', album, cover, duration: SAMPLE_SECONDS, isDemo: true,
    get audioUrl() { return demoAudioUrl(index); },
  };
}

export const demoTracks: Track[] = [
  sample(0, 'Ýuwaş säher', 'Bir pursat', forest),
  sample(1, 'Deňiz kenarynda', 'Uzaklarda', water),
  sample(2, 'Günüň şöhlesi', 'Bir pursat', sand),
  sample(3, 'Gijeki şäher', 'Agşam heňleri', night),
  sample(4, 'Öýe tarap', 'Uzaklarda', water),
];

export const initialPlayerState: PlayerState = {
  language: 'tk',
  theme: 'dark',
  favorites: [],
  recent: [],
  playlists: [],
  queue: demoTracks.map((track) => track.id),
  currentId: demoTracks[0].id,
  currentTime: 0,
  volume: 0.7,
  shuffle: false,
  repeat: 'off',
};

export function formatTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const seconds = Math.floor(value);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
