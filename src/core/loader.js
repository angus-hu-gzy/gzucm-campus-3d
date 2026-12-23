/**
 * 资源与数据加载框架（带进度回调）。
 * M1 起：真实加载 public/data/layout.json 与 landmarks.json。
 */
import { MAP } from '../utils/coord.js';

async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`加载失败 ${url}: HTTP ${res.status}`);
  return res.json();
}

/**
 * 依次执行加载步骤，汇报整体进度。
 * @param {Array<{label: string, run: () => Promise<any>}>} steps
 * @param {{ onProgress?: (ratio: number, label: string) => void }} [options]
 */
export async function runLoadSteps(steps, options = {}) {
  const { onProgress } = options;
  const total = steps.length || 1;
  const results = [];

  for (let i = 0; i < steps.length; i++) {
    const step = steps[i];
    onProgress?.(i / total, step.label);
    // 让出一帧，保证进度条能先绘制出来；用 setTimeout 兜底，避免后台/无头环境 rAF 不触发时卡死
    await nextFrame();
    results.push(await step.run());
    onProgress?.((i + 1) / total, step.label);
  }
  return results;
}

/** 等待下一帧，最多等 60ms */
function nextFrame() {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    requestAnimationFrame(finish);
    setTimeout(finish, 60);
  });
}

/** 加载校园数据：布局 + 地标 */
export async function loadCampusData({ onProgress } = {}) {
  const [layout, landmarks] = await runLoadSteps(
    [
      { label: '加载校园布局…', run: () => fetchJson(`${import.meta.env.BASE_URL}data/layout.json`) },
      { label: '加载地标数据…', run: () => fetchJson(`${import.meta.env.BASE_URL}data/landmarks.json`) },
    ],
    { onProgress }
  );
  return { layout, landmarks };
}

export { MAP };
