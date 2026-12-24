// 临时读图工具：把 OSM 正射图按区域放大裁剪并叠加像素网格（每格 20px，每 100px 标数），
// 便于逐点读取坐标。用法：node scripts/_gridcrop.mjs <x0> <y0> <w> <h> <zoom> <out.png>
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const [x0, y0, w, h, zoom, out] = process.argv.slice(2).map((v, i) => (i < 5 ? Number(v) : v));
const b64 = fs.readFileSync('D:/产品经理/gzucm-reference/osm-ortho-17.png').toString('base64');
const W = Math.round(w * zoom), H = Math.round(h * zoom);
let grid = '';
for (let gx = Math.floor(x0 / 20) * 20; gx <= x0 + w; gx += 20) {
  const X = (gx - x0) * zoom;
  if (X < 0 || X > W) continue;
  const major = gx % 100 === 0;
  grid += `<div style="position:absolute;left:${X}px;top:0;width:1px;height:${H}px;background:${major ? 'rgba(255,0,255,0.75)' : 'rgba(0,180,255,0.4)'}"></div>`;
  if (major) grid += `<div style="position:absolute;left:${X + 2}px;top:0;color:#f0f;font:bold 14px monospace;background:rgba(255,255,255,0.8)">${gx}</div>`;
}
for (let gy = Math.floor(y0 / 20) * 20; gy <= y0 + h; gy += 20) {
  const Y = (gy - y0) * zoom;
  if (Y < 0 || Y > H) continue;
  const major = gy % 100 === 0;
  grid += `<div style="position:absolute;top:${Y}px;left:0;height:1px;width:${W}px;background:${major ? 'rgba(255,0,255,0.75)' : 'rgba(0,180,255,0.4)'}"></div>`;
  if (major) grid += `<div style="position:absolute;top:${Y + 2}px;left:0;color:#f0f;font:bold 14px monospace;background:rgba(255,255,255,0.8)">${gy}</div>`;
}
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#000">
<div style="position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#eee">
  <img src="data:image/png;base64,${b64}" style="position:absolute;left:${-x0 * zoom}px;top:${-y0 * zoom}px;width:${1024 * zoom}px;height:${720 * zoom}px">
  ${grid}
</div></body></html>`;
fs.writeFileSync('scripts/_gridcrop.html', html);
const { chromium } = require('playwright-core');
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu'] });
const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
await p.goto('file:///' + process.cwd().replace(/\\/g, '/') + '/scripts/_gridcrop.html');
await p.waitForTimeout(400);
await p.screenshot({ path: out });
await b.close();
console.log('ok', out, W, H);