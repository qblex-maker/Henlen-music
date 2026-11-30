// Opens the built single-file dist/index.html on an emulated phone (touch, file://) and uses it.
import { chromium, devices } from 'playwright';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

mkdirSync('test-results', { recursive: true });
const song = path.join(mkdtempSync(path.join(tmpdir(), 'hen-mobile-')), 'phone-song.wav');
const made = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=330:duration=6', song], { encoding: 'utf8' });
if (made.status !== 0) throw new Error(made.stderr);

const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const context = await browser.newContext({ ...devices['Pixel 7'] });
const page = await context.newPage();
const errors = [];
const external = [];
page.on('pageerror', (error) => errors.push(error.message));
page.on('request', (request) => { if (!/^(file|data|blob):/.test(request.url())) external.push(request.url()); });

const pageUrl = pathToFileURL(path.resolve('dist/index.html')).href;
const noHorizontalScroll = async (label) => {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 0) throw new Error(`${label}: page scrolls sideways by ${overflow}px`);
};
const sheetOpen = () => page.evaluate(() => document.querySelector('.player-sheet')?.classList.contains('open'));

await page.goto(pageUrl);
await page.getByText('Öz sazyň. Öz dünýäň.').waitFor();
if (await page.locator('.sidebar').count()) throw new Error('Sidebar should not exist on phones');
await page.locator('.mobile-nav').waitFor();
await page.locator('.mini-player').waitFor();
await noHorizontalScroll('home');
await page.screenshot({ path: 'test-results/mobile-home.png' });

// Tap a song: it plays through the page's own audio element.
await page.locator('.track-row').nth(1).locator('.track-main').tap();
await page.waitForFunction(() => { const audio = document.querySelector('audio'); return audio && !audio.paused && audio.currentTime > 0; });

// Full-screen player: open, inspect, close with the button, then with the system back gesture.
await page.locator('.mini-main').tap();
await page.waitForFunction(() => document.querySelector('.player-sheet')?.classList.contains('open'));
await page.waitForTimeout(400);
if (!(await page.locator('.sheet-queue .queue-item').count())) throw new Error('Queue is missing in the full player');
await page.screenshot({ path: 'test-results/mobile-player.png' });
await page.locator('.sheet-close').tap();
await page.waitForFunction(() => !document.querySelector('.player-sheet')?.classList.contains('open'));
await page.locator('.mini-main').tap();
await page.waitForFunction(() => document.querySelector('.player-sheet')?.classList.contains('open'));
await page.goBack();
await page.waitForFunction(() => !document.querySelector('.player-sheet')?.classList.contains('open'));
if (await sheetOpen()) throw new Error('Back gesture did not close the full player');

// Playlists tab: create one, add a song from the bottom-sheet menu, see it listed.
await page.locator('.mobile-tab').nth(3).tap();
await page.locator('.playlists-page .play-all-button').tap();
await page.locator('#playlist-name').fill('Ýol üçin');
await page.getByRole('button', { name: 'Döret', exact: true }).tap();
await page.locator('.mobile-tab').nth(0).tap();
await page.locator('.track-row').first().locator('.more-button').tap();
const menu = await page.locator('.track-menu').boundingBox();
const height = page.viewportSize().height;
if (!menu || menu.y < 0 || menu.y + menu.height > height) throw new Error('Song menu is outside the screen');
await page.getByRole('menuitem', { name: 'Ýol üçin', exact: true }).tap();
await page.locator('.mobile-tab').nth(3).tap();
await page.locator('.playlist-card').filter({ hasText: 'Ýol üçin' }).filter({ hasText: '1 aýdym' }).waitFor();
await page.screenshot({ path: 'test-results/mobile-playlists.png' });

// Adding music from the phone's file picker, and keeping it after a reload.
await page.locator('.mobile-tab').nth(0).tap();
await page.locator('input[type=file]').nth(1).setInputFiles(song);
await page.getByText('phone-song', { exact: true }).first().waitFor({ timeout: 15000 });
await page.reload();
await page.getByText('phone-song', { exact: true }).first().waitFor({ timeout: 15000 });
await page.locator('.track-row').filter({ hasText: 'phone-song' }).locator('.track-main').tap();
await page.waitForFunction(() => { const audio = document.querySelector('audio'); return audio && !audio.paused && audio.currentTime > 0; });

// Settings: language and theme persist.
await page.locator('.mobile-tab').nth(4).tap();
await page.getByRole('button', { name: 'English', exact: true }).tap();
await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
await page.getByRole('button', { name: 'Light', exact: true }).tap();
await noHorizontalScroll('settings');
await page.waitForTimeout(400);
await page.screenshot({ path: 'test-results/mobile-settings.png', fullPage: false });
await page.reload();
await page.waitForFunction(() => document.documentElement.lang === 'en' && document.documentElement.dataset.theme === 'light');

// A small phone must not scroll sideways either.
await page.setViewportSize({ width: 360, height: 640 });
await page.locator('.mobile-tab').nth(0).tap();
await noHorizontalScroll('small library');
await page.screenshot({ path: 'test-results/mobile-small.png' });

if (errors.length) throw new Error(`Page errors: ${errors.join('; ')}`);
if (external.length) throw new Error(`Unexpected network requests: ${external.join(', ')}`);
console.log('Mobile smoke: single file on file://, tabs, mini + full player, back gesture, playlists, file import, persistence, themes and no network passed.');
await browser.close();
