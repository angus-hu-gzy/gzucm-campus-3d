import { createScene } from './core/scene.js';
import { loadCampusData } from './core/loader.js';
import { createLoading } from './ui/loading.js';
import { buildTerrain } from './world/terrain.js';
import { buildBuildings, buildTracks } from './world/buildings.js';
import { buildTrees } from './world/trees.js';
import { createModeController } from './controls/switch.js';
import { createLandmarkRegistry } from './landmarks/registry.js';
import { createCard } from './landmarks/card.js';
import { flyToLandmark } from './landmarks/flyTo.js';
import { createList } from './ui/list.js';
import { createMinimap } from './ui/minimap.js';
import { createTopbar } from './ui/topbar.js';
import { createThemeController } from './theme/controller.js';
import { THEMES } from './theme/themes.js';

const app = document.getElementById('app');

async function main() {
  const loading = createLoading();
  const { scene, camera, renderer, sun, hemi } = createScene(app);

  const { layout, landmarks } = await loadCampusData({
    onProgress: (ratio, label) => loading.setProgress(ratio, label),
  });

  loading.setProgress(0.9, '生成校园场地…');
  const terrain = buildTerrain(layout);
  const buildings = buildBuildings(layout);
  const tracks = buildTracks(layout);
  const trees = buildTrees(layout);
  scene.add(terrain, buildings, tracks, trees);

  // 交互对象
  const card = createCard();
  const modes = createModeController({ camera, domElement: renderer.domElement, layout, landmarks });

  const registry = createLandmarkRegistry({
    scene,
    camera,
    landmarks,
    domElement: renderer.domElement,
    onSelect: (lm) => {
      card.open(lm);
      list.setActive(lm.id);
      registry.highlight(lm.id);
      // 轨道模式下飞到地标
      if (modes.mode === 'orbit') {
        flyToLandmark(camera, modes.orbit, lm, { distance: 95 });
      }
    },
    onApproach: (lm) => {
      // 第一人称走近自动弹出
      card.open(lm);
      list.setActive(lm.id);
      registry.highlight(lm.id);
    },
  });

  const list = createList(landmarks, {
    onSelect: (lm) => {
      card.open(lm);
      list.setActive(lm.id);
      registry.highlight(lm.id);
      if (modes.mode === 'walk') modes.setMode('orbit');
      flyToLandmark(camera, modes.orbit, lm, { distance: 95 });
    },
  });

  const minimap = createMinimap(layout, landmarks, {
    onPick: (lm) => {
      if (lm) {
        card.open(lm);
        list.setActive(lm.id);
        registry.highlight(lm.id);
        if (modes.mode === 'walk') modes.setMode('orbit');
        flyToLandmark(camera, modes.orbit, lm, { distance: 95 });
      }
    },
  });

  const topbar = createTopbar({
    onModeChange: (id) => {
      modes.setMode(id);
      registry.setInteractive(id === 'orbit');
      topbar.setMode(id);
    },
    onThemeChange: (id) => {
      themes.apply(id);
      topbar.setTheme(id);
    },
  });
  topbar.setMode('orbit');
  topbar.setTheme('blueprint');
  registry.setInteractive(true);

  const themes = createThemeController({ scene, renderer, sun, hemi, landmarkRegistry: registry });
  themes.apply('blueprint');

  // 动画循环
  let last = performance.now();
  let frame = 0;
  function animate(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    modes.update(dt);
    if (modes.mode === 'walk') {
      registry.checkApproach(modes.walk.getPosition());
    }
    renderer.render(scene, camera);
    registry.renderLabels();
    frame++;
    if (frame === 1) loading.done();
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);

  window.__GZUCM__ = { scene, camera, renderer, layout, landmarks, modes, registry, themes, cards: card };
}

main().catch((err) => {
  console.error('[GZUCM] 初始化失败:', err);
  document.getElementById('loading-overlay')?.remove();
  const el = document.createElement('pre');
  el.style.cssText =
    'position:fixed;left:16px;bottom:16px;z-index:999;background:#fff;color:#b42318;padding:12px 14px;border-radius:8px;font-size:12px;max-width:80vw;white-space:pre-wrap;box-shadow:0 4px 16px rgba(0,0,0,.15);';
  el.textContent = `初始化失败：${err?.message || err}`;
  document.body.appendChild(el);
});
