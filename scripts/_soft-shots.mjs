// 软装细节自查截图：校门/幕墙/街景（临时工具，产物在 debug/）
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await p.waitForTimeout(2000);
// 校门近景（西北）
await p.evaluate(() => {
  const g = window.__GZUCM__;
  const gate = g.props.children.find((c) => c.name === 'gate-nw');
  g.modes.setOrbitView({ targetPosition: [gate.position.x, 4, gate.position.z], distance: 70, azimuth: 2.2, polar: 1.15 }, true);
});
await p.waitForTimeout(800);
await p.screenshot({ path: 'debug/shot-gate-nw.png' });
// 图书馆幕墙近景（写实）
await p.evaluate(() => {
  const g = window.__GZUCM__;
  g.themes.apply('realistic');
  const bd = g.bounds['b-library'];
  g.modes.setOrbitView({ targetPosition: [(bd.min[0] + bd.max[0]) / 2, 15, (bd.min[2] + bd.max[2]) / 2], distance: 90, azimuth: 0.6, polar: 1.2 }, true);
});
await p.waitForTimeout(800);
await p.screenshot({ path: 'debug/shot-library-curtain.png' });
// 第一人称路灯街景（红棉路南侧出生朝东看）
await p.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await p.waitForTimeout(400);
await p.evaluate(() => {
  const g = window.__GZUCM__;
  // 红棉路中段路旁（世界坐标：px(560,158) → (52.8,-222)）
  g.modes.walk.setPosition(52.8, -215);
  g.modes.walk.setOrientation(-1.2, 0.02);
});
await p.waitForTimeout(400);
await p.screenshot({ path: 'debug/shot-walk-street.png' });
console.log('errors', errs.length, errs.join('|'));
await b.close();