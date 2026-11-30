// Renders src/assets/favicon.svg to PNG icons and writes the <link> tags used in index.html.
import { chromium } from 'playwright';
import { readFileSync, writeFileSync } from 'node:fs';

const svg = readFileSync('src/assets/favicon.svg', 'utf8').trim();
const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();

async function render(size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: size, height: size } });
}

const png = async (size) => `data:image/png;base64,${(await render(size)).toString('base64')}`;
const svgUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const links = [
  `<link rel="icon" type="image/svg+xml" href="${svgUri}" />`,
  `<link rel="icon" type="image/png" sizes="64x64" href="${await png(64)}" />`,
  `<link rel="icon" type="image/png" sizes="192x192" href="${await png(192)}" />`,
  `<link rel="icon" type="image/png" sizes="512x512" href="${await png(512)}" />`,
  `<link rel="apple-touch-icon" sizes="180x180" href="${await png(180)}" />`,
];
await browser.close();
writeFileSync('test-results/favicon-links.txt', links.join('\n') + '\n');
console.log(`Rendered ${links.length} icon links.`);
