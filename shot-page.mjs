// 用 Playwright 启动预览页面，读取控制台日志并截图；用于无头环境核对渲染。
// 用法: node shot-page.mjs [url] [out.png]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';

const require = createRequire(import.meta.url);
const here = decodeURIComponent(new URL('.', import.meta.url).pathname).replace(/^\/([A-Za-z]:)/, '$1').replace(/\/$/, '');

const url = process.argv[2] || 'http://127.0.0.1:4173/';
const out = process.argv[3] || path.join(here, 'shot.png');
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';

const { chromium } = require('playwright-core');
const browser = await chromium.launch({ executablePath: chrome, args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
page.on('console', (m) => console.log('[console]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
page.on('requestfailed', (r) => console.log('[requestfailed]', r.url(), r.failure()?.errorText));
await page.goto(url, { waitUntil: 'networkidle', timeout: 30000 }).catch((e) => console.log('[goto]', e.message));
await page.waitForTimeout(3500);
const info = await page.evaluate(() => ({
  hasG: !!window.__GZUCM__,
  overlay: !!document.getElementById('loading-overlay'),
  canvas: !!document.querySelector('#app canvas'),
  children: window.__GZUCM__ ? window.__GZUCM__.scene.children.length : -1,
  webgl: (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })(),
}));
console.log('INFO', JSON.stringify(info));
await page.screenshot({ path: out });
await browser.close();
fs.existsSync(out) && console.log('shot written', out, fs.statSync(out).size);
