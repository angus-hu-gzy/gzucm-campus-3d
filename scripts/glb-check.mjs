// GLB 精模替换接口测试：临时把校训石 model 指向不存在文件 → 静默回退；
// 再生成一个最小合法 GLB（立方体）→ 加载替换成功且 bounds 重建。
// 用法: 先 npm run preview，再 node scripts/glb-check.mjs（结束后恢复 landmarks.json）
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const LM_PATH = 'public/data/landmarks.json';
const LM_DIST = 'dist/data/landmarks.json';
const GLB_PATH = 'public/models/_test-cube.glb';
const GLB_DIST = 'dist/models/_test-cube.glb';
const original = fs.readFileSync(LM_PATH, 'utf8');
const originalDist = fs.existsSync(LM_DIST) ? fs.readFileSync(LM_DIST, 'utf8') : null;

/** 最小合法 GLB：单个立方体 mesh（用 three 在 Node 端导出太重，手工拼 glTF JSON + BIN） */
function makeCubeGlb() {
  // 8 顶点立方体（边长 2，中心原点，底 y=0..2）
  const pos = new Float32Array([
    -1, 0, -1, 1, 0, -1, 1, 2, -1, -1, 2, -1,
    -1, 0, 1, 1, 0, 1, 1, 2, 1, -1, 2, 1,
  ]);
  const idx = new Uint16Array([
    0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6,
    0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7,
    0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2,
  ]);
  const bin = Buffer.concat([Buffer.from(pos.buffer), Buffer.from(idx.buffer)]);
  const json = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: 'VEC3', min: [-1, 0, -1], max: [1, 2, 1] },
      { bufferView: 1, componentType: 5123, count: 36, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: pos.byteLength },
      { buffer: 0, byteOffset: pos.byteLength, byteLength: idx.byteLength },
    ],
    buffers: [{ byteLength: bin.length }],
  };
  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const binPad = (4 - (bin.length % 4)) % 4;
  const binPadded = Buffer.concat([bin, Buffer.alloc(binPad)]);
  const total = 12 + 8 + jsonBuf.length + 8 + binPadded.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(total, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(binPadded.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, jsonBuf, bh, binPadded]);
}

function setModel(path) {
  const j = JSON.parse(original);
  j.landmarks.find((l) => l.id === 'motto-stone').model = path;
  const out = JSON.stringify(j, null, 2) + '\n';
  fs.writeFileSync(LM_PATH, out);
  if (originalDist != null) fs.writeFileSync(LM_DIST, out); // preview 服务 dist，需同步
}

const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--headless=new', '--disable-gpu', '--use-gl=angle', '--enable-unsafe-swiftshader'] });
let fail = 0;
try {
  // 场景 1：model 指向不存在文件 → 静默回退程序化造型（页面正常、无 pageerror）
  setModel('models/_not-exist.glb');
  {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
    await p.waitForTimeout(2000);
    const st = await p.evaluate(() => {
      const g = window.__GZUCM__;
      const grp = g.scene.getObjectByName('landmark-models');
      const ms = grp.children.find((c) => c.userData.id === 'motto-stone');
      let meshes = 0;
      ms.traverse((o) => { if (o.isMesh) meshes++; });
      return { meshes, model: ms.userData.model || null, boundsOk: !!g.bounds['motto-stone'], init: !!g };
    });
    const ok = st.init && st.meshes >= 3 && !st.model && st.boundsOk && errors.length === 0;
    console.log('fallback', JSON.stringify(st), ok ? 'PASS' : 'FAIL');
    if (!ok) fail++;
    await p.close();
  }
  // 场景 2：合法 GLB → 替换成功、尺寸对齐、bounds 重建、主题 key 挂载
  fs.mkdirSync('public/models', { recursive: true });
  fs.writeFileSync(GLB_PATH, makeCubeGlb());
  if (originalDist != null) {
    fs.mkdirSync('dist/models', { recursive: true });
    fs.writeFileSync(GLB_DIST, makeCubeGlb());
  }
  setModel('models/_test-cube.glb');
  {
    const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
    await p.waitForTimeout(2500);
    const st = await p.evaluate(() => {
      const g = window.__GZUCM__;
      const grp = g.scene.getObjectByName('landmark-models');
      const ms = grp.children.find((c) => c.userData.id === 'motto-stone');
      const bd = g.bounds['motto-stone'];
      const w = bd.max[0] - bd.min[0];
      let themeOk = true;
      ms.traverse((o) => { if (o.isMesh && !o.userData.themeKey) themeOk = false; });
      return { model: ms.userData.model || null, width: +w.toFixed(1), themeOk, minY: +bd.min[1].toFixed(2) };
    });
    // 立方体应被缩放到 sizePx[0]=10px ≈ 11m 宽，底面贴地
    const ok = st.model === 'models/_test-cube.glb' && Math.abs(st.width - 11) < 1.5 && st.themeOk && Math.abs(st.minY) < 0.1 && errors.length === 0;
    console.log('glb-replace', JSON.stringify(st), ok ? 'PASS' : 'FAIL');
    if (!ok) fail++;
    await p.close();
  }
// 场景 3：library.glb 实装校验（替换 b-library / 对齐尺寸 / 贴地 / 7 个 themeKey 材质槽 / 三主题换色 / 东侧不压河道）
{
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  let libInfo = null;
  for (let i = 0; i < 20; i++) {
    await p.waitForTimeout(300);
    libInfo = await p.evaluate(() => {
      const g = window.__GZUCM__;
      const grp = g?.scene?.getObjectByName('buildings');
      const lib = grp?.children?.find((c) => c.name === 'b-library');
      if (!lib || lib.userData?.model !== 'models/library.glb') return null;
      const bd = g.bounds['b-library'];
      const keys = new Set();
      let meshCount = 0;
      lib.traverse((o) => {
        if (!o.isMesh) return;
        meshCount++;
        if (o.userData?.themeKey) keys.add(o.userData.themeKey);
      });
      // 检查东侧边界与秀坎涌湖面（lake-main，y=238..378 -> 中心 x≈700, 宽20 -> 西岸 x≈690px）距离
      const SCALE = 1.099, OX = 512;
      const maxXpx = bd.max[0] / SCALE + OX;
      return {
        model: lib.userData.model,
        meshCount,
        themeKeys: [...keys].sort(),
        minY: +bd.min[1].toFixed(2),
        maxY: +bd.max[1].toFixed(2),
        sizeX: +(bd.max[0] - bd.min[0]).toFixed(1),
        sizeZ: +(bd.max[2] - bd.min[2]).toFixed(1),
        maxXpx: +maxXpx.toFixed(1),
        lakeWestPx: 690,
      };
    });
    if (libInfo) break;
  }
  const themeColors = {};
  if (libInfo) {
    for (const t of ['blueprint', 'realistic', 'cartoon']) {
      await p.evaluate((name) => window.__GZUCM__.themes.apply(name), t);
      await p.waitForTimeout(80);
      themeColors[t] = await p.evaluate(() => {
        const lib = window.__GZUCM__.scene.getObjectByName('buildings').children.find((c) => c.name === 'b-library');
        const out = {};
        lib.traverse((o) => {
          if (o.isMesh && (o.userData.themeKey === 'library' || o.userData.themeKey === 'glass')) {
            out[o.userData.themeKey] = o.material.color.getHexString();
          }
        });
        return out;
      });
    }
  }
  const expectedKeys = ['base', 'glass', 'glassFrame', 'library', 'plaza', 'steel'];
  const keysOk = !!libInfo && expectedKeys.every((k) => libInfo.themeKeys.includes(k)) && !libInfo.themeKeys.includes('roof');
  const wallDistinct = libInfo && new Set([themeColors.blueprint?.library, themeColors.realistic?.library, themeColors.cartoon?.library]).size === 3;
  const glassDistinct = libInfo && new Set([themeColors.blueprint?.glass, themeColors.realistic?.glass, themeColors.cartoon?.glass]).size === 3;
  const ok =
    !!libInfo &&
    libInfo.model === 'models/library.glb' &&
    libInfo.meshCount >= 7 &&
    keysOk &&
    Math.abs(libInfo.minY) < 0.1 &&
    Math.abs(libInfo.maxY - 25) < 0.8 &&
    libInfo.maxXpx < libInfo.lakeWestPx &&
    wallDistinct &&
    glassDistinct &&
    errors.length === 0;
  console.log('library-glb', JSON.stringify({ ...libInfo, themeColors, errors }), ok ? 'PASS' : 'FAIL');
  if (!ok) fail++;
  await p.close();
}

// 场景 4：museum.glb 实装校验（替换 b-museum / 贴地 / 合理扁宽高度 / themeKey 材质槽不含 roof / 三主题换色）
{
  const p = await b.newPage({ viewport: { width: 1200, height: 800 } });
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto('http://127.0.0.1:4173/', { waitUntil: 'networkidle' });
  let musInfo = null;
  for (let i = 0; i < 20; i++) {
    await p.waitForTimeout(300);
    musInfo = await p.evaluate(() => {
      const g = window.__GZUCM__;
      const grp = g?.scene?.getObjectByName('buildings');
      const mus = grp?.children?.find((c) => c.name === 'b-museum');
      if (!mus || mus.userData?.model !== 'models/museum.glb') return null;
      const bd = g.bounds['b-museum'];
      const keys = new Set();
      let meshCount = 0;
      mus.traverse((o) => {
        if (!o.isMesh) return;
        meshCount++;
        if (o.userData?.themeKey) keys.add(o.userData.themeKey);
      });
      return {
        model: mus.userData.model,
        meshCount,
        themeKeys: [...keys].sort(),
        minY: +bd.min[1].toFixed(2),
        maxY: +bd.max[1].toFixed(2),
        sizeX: +(bd.max[0] - bd.min[0]).toFixed(1),
        sizeZ: +(bd.max[2] - bd.min[2]).toFixed(1),
      };
    });
    if (musInfo) break;
  }
  const themeColors = {};
  if (musInfo) {
    for (const t of ['blueprint', 'realistic', 'cartoon']) {
      await p.evaluate((name) => window.__GZUCM__.themes.apply(name), t);
      await p.waitForTimeout(80);
      themeColors[t] = await p.evaluate(() => {
        const mus = window.__GZUCM__.scene.getObjectByName('buildings').children.find((c) => c.name === 'b-museum');
        const out = {};
        mus.traverse((o) => {
          if (o.isMesh && (o.userData.themeKey === 'museum' || o.userData.themeKey === 'glass')) {
            out[o.userData.themeKey] = o.material.color.getHexString();
          }
        });
        return out;
      });
    }
  }
  const expectedKeys = ['base', 'glass', 'glassFrame', 'museum', 'plaza', 'steel'];
  const keysOk = !!musInfo && expectedKeys.every((k) => musInfo.themeKeys.includes(k)) && !musInfo.themeKeys.includes('roof');
  const wallDistinct = musInfo && new Set([themeColors.blueprint?.museum, themeColors.realistic?.museum, themeColors.cartoon?.museum]).size === 3;
  const glassDistinct = musInfo && new Set([themeColors.blueprint?.glass, themeColors.realistic?.glass, themeColors.cartoon?.glass]).size === 3;
  const ok =
    !!musInfo &&
    musInfo.model === 'models/museum.glb' &&
    musInfo.meshCount >= 8 &&
    keysOk &&
    Math.abs(musInfo.minY) < 0.1 &&
    musInfo.maxY >= 22 &&
    musInfo.maxY <= 26 &&
    wallDistinct &&
    glassDistinct &&
    errors.length === 0;
  console.log('museum-glb', JSON.stringify({ ...musInfo, themeColors, errors }), ok ? 'PASS' : 'FAIL');
  if (!ok) fail++;
  await p.close();
}

} finally {
  fs.writeFileSync(LM_PATH, original);
  if (originalDist != null) fs.writeFileSync(LM_DIST, originalDist);
  if (fs.existsSync(GLB_PATH)) fs.unlinkSync(GLB_PATH);
  if (fs.existsSync(GLB_DIST)) fs.unlinkSync(GLB_DIST);
  try { fs.rmdirSync('public/models'); } catch {}
  try { fs.rmdirSync('dist/models'); } catch {}
  await b.close();
}
console.log(fail ? `${fail} failed` : 'GLB ALL PASS');
process.exit(fail ? 1 : 0);