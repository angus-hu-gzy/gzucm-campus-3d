// 全景鸟瞰截图（验证轮廓/路网/水系整体布局）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await p.waitForTimeout(1500);
await p.evaluate(() => {
  const g = window.__GZUCM__;
  g.modes.setOrbitView({ targetPosition: [120, 0, -30], distance: 780, azimuth: 0.0, polar: 0.35 }, true);
});
await p.waitForTimeout(600);
await p.screenshot({ path: 'shot-overview.png' });
await b.close();
console.log('ok shot-overview.png');