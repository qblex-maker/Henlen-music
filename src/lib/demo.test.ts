import { describe, expect, it } from 'vitest';
import { dictionaries } from '../i18n';
import { buildDemoWav, demoTracks, formatTime, initialPlayerState } from './demo';
import { shuffleUpcoming } from './queue';

describe('local player defaults', () => {
  it('starts in Turkmen with built-in sample songs', () => {
    expect(initialPlayerState.language).toBe('tk');
    expect(demoTracks.every((track) => track.isDemo && track.cover)).toBe(true);
    expect(initialPlayerState.queue).toHaveLength(demoTracks.length);
  });

  it('synthesizes a valid mono WAV file for the samples', () => {
    const wav = buildDemoWav(0);
    const view = new DataView(wav.buffer);
    expect(String.fromCharCode(...wav.slice(0, 4))).toBe('RIFF');
    expect(String.fromCharCode(...wav.slice(8, 12))).toBe('WAVE');
    expect(view.getUint32(24, true)).toBe(16000);
    expect(wav.length).toBe(44 + 16000 * 18 * 2);
  });

  it('formats the playback position safely', () => {
    expect(formatTime(65)).toBe('1:05');
    expect(formatTime(Number.NaN)).toBe('0:00');
    expect(formatTime(-1)).toBe('0:00');
  });

  it('provides the same labels in every language', () => {
    const keys = Object.keys(dictionaries.tk).sort();
    for (const language of ['tr', 'ru', 'en'] as const) expect(Object.keys(dictionaries[language]).sort()).toEqual(keys);
  });

  it('shuffles the remaining queue without repeats or moving the current song', () => {
    const original = ['a', 'b', 'c', 'd'];
    const queue = shuffleUpcoming(original, 'b', () => 0);
    expect(queue.slice(0, 2)).toEqual(['a', 'b']);
    expect(queue.slice(2)).toEqual(['d', 'c']);
    expect(original).toEqual(['a', 'b', 'c', 'd']);
  });
});
