// 给用户看的标注图：放大正射图核心区，圈出博物馆/图书馆的图标与标签位置
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const b64 = fs.readFileSync('D:/产品经理/gzucm-reference/osm-ortho-17.png').toString('base64');
const x0 = 480, y0 = 260, w = 260, h = 140, z = 4;
const W = w * z, H = h * z;
const marks = [
  { px: 566, py: 330, r: 44, color: '#e0402a', text: '🏛 广东中医药博物馆（西侧/左）' },
  { px: 643, py: 310, r: 44, color: '#1668c7', text: '📖 广州中医药大学图书馆（东侧/右）' },
];
let ann = '';
for (const m of marks) {
  const X = (m.px - x0) * z, Y = (m.py - y0) * z, R = m.r * z;
  ann += `<div style="position:absolute;left:${X - R}px;top:${Y - R}px;width:${2 * R}px;height:${2 * R}px;border:4px solid ${m.color};border-radius:50%;box-sizing:border-box"></div>`;
  ann += `<div style="position:absolute;left:${Math.max(4, X - R)}px;top:${Math.max(4, Y - R - 34)}px;color:#fff;background:${m.color};font:bold 17px sans-serif;padding:3px 8px;border-radius:6px">${m.text}</div>`;
}
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#fff">
<div style="position:relative;width:${W}px;height:${H}px;overflow:hidden">
  <img src="data:image/png;base64,${b64}" style="position:absolute;left:${-x0 * z}px;top:${-y0 * z}px;width:${1024 * z}px;height:${720 * z}px">
  ${ann}
  <div style="position:absolute;left:8px;bottom:8px;background:rgba(255,255,255,.92);font:bold 15px sans-serif;padding:4px 10px;border-radius:6px;color:#333">OSM 正射图局部放大 4×（上北下南，左西右东）</div>
</div></body></html>`;
fs.writeFileSync('scripts/_annotate.html', html);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await p.goto('file:///' + process.cwd().replace(/\\/g, '/') + '/scripts/_annotate.html');
await p.waitForTimeout(400);
await p.screenshot({ path: 'ortho-annotated.png' });
await b.close();
console.log('ok ortho-annotated.png');