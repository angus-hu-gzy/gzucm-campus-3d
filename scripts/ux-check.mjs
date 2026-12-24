// 本轮改动实测：出生点/朝向、拖拽兜底、卡片-小地图联动、阴影条纹截图
// 用法: 先 npm run preview，再 node scripts/ux-check.mjs（截图输出到 debug/）
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
fs.mkdirSync('debug', { recursive: true });
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
await p.waitForTimeout(1500);

// 1. 选中图书馆后切第一人称：出生点应开阔合法、朝向水平
await p.locator('#landmark-list .list-item').first().click();
await p.waitForTimeout(900);
await p.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="walk"]').click());
await p.waitForTimeout(300);
const spawn = await p.evaluate(() => {
  const g = window.__GZUCM__;
  const pos = g.modes.walk.getPosition();
  const dir = g.camera.getWorldDirection(g.camera.position.clone());
  return { pos: pos.toArray().map((n) => +n.toFixed(1)), valid: g.modes.walk.isValid(pos.x, pos.z), pitchComponent: +dir.y.toFixed(3), eyeY: pos.y };
});
console.log('spawn', JSON.stringify(spawn), spawn.valid && Math.abs(spawn.pitchComponent) < 0.01 && spawn.eyeY === 1.8 ? 'PASS' : 'FAIL');
await p.screenshot({ path: 'debug/shot-walk-spawn.png' });

// 2. 释放指针锁定后拖拽兜底：按住左键拖动应改变朝向
await p.evaluate(() => document.exitPointerLock?.());
await p.waitForTimeout(200);
const before = await p.evaluate(() => window.__GZUCM__.camera.getWorldDirection(window.__GZUCM__.camera.position.clone()).toArray());
await p.mouse.move(720, 450);
await p.mouse.down();
await p.mouse.move(920, 450, { steps: 8 });
await p.mouse.up();
const after = await p.evaluate(() => window.__GZUCM__.camera.getWorldDirection(window.__GZUCM__.camera.position.clone()).toArray());
const turned = Math.hypot(after[0] - before[0], after[2] - before[2]);
console.log('drag-look', turned.toFixed(3), turned > 0.05 ? 'PASS' : 'FAIL');

// 3. 卡片与小地图收起联动
await p.evaluate(() => document.querySelector('#topbar .tb-btn[data-mode="orbit"]').click());
await p.evaluate(() => document.exitPointerLock?.());
await p.locator('#landmark-list .list-item').first().click();
await p.waitForTimeout(400);
const cardBottomExpanded = await p.evaluate(() => getComputedStyle(document.getElementById('landmark-card')).bottom);
await p.evaluate(() => document.querySelector('#minimap .mm-toggle').click());
// headless 低帧率下 bottom 过渡（.25s）按渲染帧推进，轮询到位而非按墙钟傻等
let linked = {};
for (let i = 0; i < 20; i++) {
  await p.waitForTimeout(300);
  linked = await p.evaluate(() => ({
    bodyClass: document.body.classList.contains('mm-collapsed'),
    cardBottom: getComputedStyle(document.getElementById('landmark-card')).bottom,
  }));
  if (linked.bodyClass && parseFloat(linked.cardBottom) <= 73) break;
}
console.log('card-link', JSON.stringify({ cardBottomExpanded, ...linked }), linked.bodyClass && parseFloat(linked.cardBottom) < parseFloat(cardBottomExpanded) ? 'PASS' : 'FAIL');
await p.screenshot({ path: 'debug/shot-card-linked.png' });
await p.evaluate(() => document.querySelector('#minimap .mm-toggle').click());

// 4. 白模地面阴影截图（俯视西侧广场）
await p.evaluate(() => {
  const g = window.__GZUCM__;
  g.modes.setOrbitView({ targetPosition: [-40, 0, -60], distance: 420, azimuth: 0.5, polar: 0.6 }, true);
});
await p.waitForTimeout(800);
await p.screenshot({ path: 'debug/shot-shadow-check.png' });
console.log('console-errors', errors.length, errors.join(' | '));
await b.close();