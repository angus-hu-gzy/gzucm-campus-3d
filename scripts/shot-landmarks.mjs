// 用 Playwright 截取 3 套主题下的核心地标场景，确认造型与主题换色都正常。
// 用法: node scripts/shot-landmarks.mjs
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const here = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');
const root = path.resolve(here, '..');
const url = process.argv[2] || 'http://127.0.0.1:4173/';
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: chrome, args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await page.goto(url, { waitUntil: 'networkidle' });
await page.waitForTimeout(1500);

// 对图书馆近景取景
await page.evaluate(() => {
  const g = window.__GZUCM__;
  const b = g.bounds['b-library'];
  const t = [(b.min[0] + b.max[0]) / 2, 22, (b.min[2] + b.max[2]) / 2];
  g.modes.setOrbitView({ targetPosition: t, distance: 150, azimuth: 0.6, polar: 1.05 }, true);
});
await page.waitForTimeout(500);

for (const theme of ['blueprint', 'realistic', 'cartoon']) {
  await page.locator(`#topbar .tb-btn[data-theme="${theme}"]`).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(root, `shot-theme-${theme}.png`) });
}
await page.locator('#topbar .tb-btn[data-theme="blueprint"]').click();
await browser.close();
console.log('ok');
