import { _electron as electron } from 'playwright';
import { mkdtempSync, mkdirSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const temp = mkdtempSync(path.join(tmpdir(), 'hen-electron-test-'));
const library = path.join(temp, 'music');
const nested = path.join(library, 'nested');
const userData = path.join(temp, 'user-data');
mkdirSync(nested, { recursive: true });
const sample = path.join(temp, 'sample.wav');
spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=18', sample]);
copyFileSync(sample, path.join(library, '01.wav'));
const generate = (output, codec, title) => {
  const args = ['-v', 'error', '-y', '-i', sample, '-c:a', codec, '-metadata', `title=${title}`, '-metadata', 'artist=Local Artist', '-metadata', 'album=Local Album', output];
  const result = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(result.stderr);
};
const cover = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', sample, '-i', path.resolve('src/assets/art/forest.jpg'), '-map', '0:a', '-map', '1:v', '-c:a', 'libmp3lame', '-c:v', 'mjpeg', '-id3v2_version', '3', '-metadata', 'title=Local MP3', '-metadata', 'artist=Local Artist', '-metadata', 'album=Local Album', '-metadata:s:v', 'comment=Cover (front)', path.join(nested, '02.mp3')], { encoding: 'utf8' });
if (cover.status !== 0) throw new Error(cover.stderr);
generate(path.join(nested, '03.flac'), 'flac', 'Local FLAC');
generate(path.join(nested, '04.m4a'), 'aac', 'Local M4A');
generate(path.join(nested, '05.ogg'), 'libvorbis', 'Local OGG');

const launch = () => electron.launch({
  executablePath: path.resolve('node_modules/electron/dist/electron'),
  args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', path.resolve('out/main/index.js')],
  env: { ...process.env, HEN_USER_DATA: userData },
});

let app = await launch();
await app.evaluate(({ dialog }, folder) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] }); }, library);
let window = await app.firstWindow();
const errors = [];
window.on('pageerror', (error) => errors.push(error.message));
await window.getByText('Öz sazyň. Öz dünýäň.').waitFor();
await window.getByRole('button', { name: 'Papka goş', exact: true }).click();
await window.getByText('Local MP3', { exact: true }).first().waitFor({ timeout: 30000 });
const snapshot = await window.evaluate(() => window.henDesktop.load());
if (snapshot.tracks.length !== 5) throw new Error(`Expected five scanned formats, got ${snapshot.tracks.length}`);
if (!snapshot.tracks.some((track) => track.title === 'Local FLAC' && track.artist === 'Local Artist' && track.album === 'Local Album')) throw new Error('Metadata was not read');
if (!snapshot.tracks.some((track) => track.title === 'Local MP3' && track.cover?.startsWith('local-art://'))) throw new Error('Embedded album cover was not extracted');
if (!snapshot.tracks.some((track) => track.folder.includes('music'))) throw new Error('Nested folder was not scanned');
await window.locator('.track-row').filter({ hasText: 'Local MP3' }).locator('.track-main').click();
await window.waitForFunction(() => { const audio = document.querySelector('audio'); return audio && !audio.paused && audio.currentTime > 0; }, null, { timeout: 15000 });
await window.locator('.track-row').filter({ hasText: 'Local MP3' }).locator('.row-heart').click();
await window.getByRole('button', { name: 'Sazlamalar', exact: true }).click();
await window.getByRole('button', { name: 'Русский', exact: true }).click();
await window.getByRole('button', { name: 'Светлая', exact: true }).click();
const blocked = await window.evaluate(async () => { try { await fetch('https://example.com'); return false; } catch { return true; } });
if (!blocked) throw new Error('Remote network request was not blocked');
await window.waitForTimeout(1500);
await app.close();

app = await launch();
window = await app.firstWindow();
await window.waitForFunction(() => document.documentElement.lang === 'ru');
if (await window.locator('html').getAttribute('data-theme') !== 'light') throw new Error('Desktop theme did not persist');
const restored = await window.evaluate(() => window.henDesktop.load());
if (restored.tracks.length !== 5 || !restored.state?.favorites?.length || restored.state?.currentTime <= 0) throw new Error('Desktop library or playback state did not persist');
if (errors.length) throw new Error(`Renderer errors: ${errors.join('; ')}`);
await app.close();
console.log('Electron smoke: five formats, recursive scan, metadata, local playback, offline blocking and SQLite persistence passed.');