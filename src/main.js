import { createScene } from './core/scene.js';
import { loadCampusData } from './core/loader.js';
import { createLoading } from './ui/loading.js';
import { buildTerrain } from './world/terrain.js';
import { buildBuildings, buildSkybridges, buildTracks, buildLandmarkModels, computeBounds } from './world/buildings.js';
import { upgradeModelsWithGLB } from './world/glbUpgrade.js';
import { buildTrees } from './world/trees.js';
import { buildSignposts } from './world/signposts.js';
import { buildProps } from './world/props.js';
import { tickWater } from './world/textures.js';
import { createModeController } from './controls/switch.js';
import { createLandmarkRegistry } from './landmarks/registry.js';
import { createCard } from './landmarks/card.js';
import { flyToLandmark } from './landmarks/flyTo.js';
import { createList } from './ui/list.js';
import { createMinimap } from './ui/minimap.js';
import { createTopbar } from './ui/topbar.js';
import { createBuildingHover } from './ui/buildingHover.js';
import { createHintbar } from './ui/hintbar.js';
import { createTouchControls } from './ui/touchControls.js';
import { createSearch } from './ui/search.js';
import { createThemeController } from './theme/controller.js';
import { THEMES } from './theme/themes.js';

const app = document.getElementById('app');

async function main() {
  const loading = createLoading();
  const { scene, camera, renderer, sun, hemi, skyUniforms } = createScene(app);

  const { layout, landmarks } = await loadCampusData({
    onProgress: (ratio, label) => loading.setProgress(ratio, label),
  });

  loading.setProgress(0.9, '生成校园场地…');
  const terrain = buildTerrain(layout);
  const buildings = buildBuildings(layout);
  const skybridges = buildSkybridges(layout);
  const tracks = buildTracks(layout);
  const trees = buildTrees(layout);
  const landmarkModels = buildLandmarkModels(landmarks);
  const signposts = buildSignposts(layout);
  const props = buildProps(layout);
  scene.add(terrain, buildings, skybridges, tracks, trees, landmarkModels, signposts.group, props);

  // 采集建筑/地标造型的包围盒，修正碰撞体与飞行落点
  const bounds = {};
  buildings.updateMatrixWorld(true);
  buildings.children.forEach((b) => {
    const bd = computeBounds(b);
    if (bd) bounds[b.name] = bd;
  });
  landmarkModels.children.forEach((lm) => {
    const bd = computeBounds(lm);
    if (bd) bounds[lm.userData.id] = bd;
  });

  // 卡片（V2-4）：分享按钮生成 ?focus=<id>&theme=<当前主题> 直达链接；关闭卡片恢复提示条
  const card = createCard({
    getShareUrl: (id) => {
      const u = new URL(window.location.href);
      u.search = '';
      u.hash = '';
      u.searchParams.set('focus', id);
      u.searchParams.set('theme', themes.current);
      return u.toString();
    },
    onOpenChange: (open) => {
      if (!open) hintbar.restore();
    },
  });
  const modes = createModeController({ camera, domElement: renderer.domElement, layout, landmarks, bounds });

  const fly = (lm) => {
    const b = bounds[lm.id] || bounds[`b-${lm.id}`] || null;
    flyToLandmark(camera, modes.orbit, lm, { bounds: b });
  };

  const registry = createLandmarkRegistry({
    scene,
    camera,
    landmarks,
    bounds,
    domElement: renderer.domElement,
    onSelect: (lm) => {
      card.open(lm);
      list.setActive(lm.id);
      registry.highlight(lm.id);
      if (modes.mode === 'orbit') fly(lm);
    },
    onApproach: (lm) => {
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
      fly(lm);
    },
  });

  const minimap = createMinimap(layout, landmarks, {
    onPick: (lm) => {
      if (lm) {
        card.open(lm);
        list.setActive(lm.id);
        registry.highlight(lm.id);
        if (modes.mode === 'walk') modes.setMode('orbit');
        fly(lm);
      }
    },
  });

  const buildingHover = createBuildingHover({
    camera,
    domElement: renderer.domElement,
    buildings,
    // 轨道模式点击场景建筑 → 弹该建筑信息卡片（V2-1）
    onClickBuilding: (id) => {
      const b = (layout.buildings || []).find((x) => x.id === id);
      if (b) {
        card.openBuilding(b);
        list.setActive(null);
        registry.highlight(null);
      }
    },
  });
  const hintbar = createHintbar();
  hintbar.setMode('orbit');

  // 移动端第一人称虚拟摇杆（V2-3）：向量直接喂给 walk，与 WASD 共用速度/碰撞/边界/走近
  const touchControls = createTouchControls({
    onVector: (x, z) => modes.walk.setMoveVector(x, z),
  });

  const switchToOrbit = () => {
    if (modes.mode === 'walk') {
      modes.setMode('orbit');
      registry.setInteractive(true);
      buildingHover.setInteractive(true);
      hintbar.setMode('orbit');
      topbar.setMode('orbit');
      touchControls.setMode('orbit'); // 隐藏摇杆并复位向量
    }
  };

  // 搜索选中核心地标：复用列表选中逻辑
  const selectLandmark = (lm) => {
    switchToOrbit();
    card.open(lm);
    list.setActive(lm.id);
    registry.highlight(lm.id);
    buildingHover.clear();
    fly(lm);
  };
  // 搜索选中普通建筑：按包围盒飞行聚焦 + 高亮 + 名称浮标 + 信息卡片（V2-1）
  const focusBuilding = (b) => {
    switchToOrbit();
    card.openBuilding(b);
    list.setActive(null);
    registry.highlight(null);
    const bd = bounds[b.id];
    if (bd) {
      const cx = (bd.min[0] + bd.max[0]) / 2;
      const cy = (bd.min[1] + bd.max[1]) / 2;
      const cz = (bd.min[2] + bd.max[2]) / 2;
      const span = Math.max(bd.max[0] - bd.min[0], bd.max[1] - bd.min[1], bd.max[2] - bd.min[2]);
      modes.orbit.setView({ targetPosition: [cx, cy * 0.6, cz], distance: Math.max(span * 1.6, 90), azimuth: Math.PI * 0.22, polar: 0.85 }, false);
    }
    // 高亮延后到飞行大致到位再挂（浮标投影位置更准）
    setTimeout(() => buildingHover.focusBuilding(b.id, camera, renderer.domElement), 750);
  };

  const search = createSearch({
    landmarks,
    layout,
    onPickLandmark: selectLandmark,
    onPickBuilding: focusBuilding,
  });

  // 回到全景：初始鸟瞰机位（与 createScene 初始相机一致），清除所有高亮/卡片/摇杆
  const goOverview = () => {
    switchToOrbit();
    touchControls.hide();
    card.close();
    list.setActive(null);
    registry.highlight(null);
    buildingHover.clear();
    search.close();
    // 初始相机 (120,300,280) 看 (0,0,0)：反推球坐标
    const dist = Math.hypot(120, 300, 280);
    modes.orbit.setView(
      {
        targetPosition: [0, 0, 0],
        distance: dist,
        azimuth: Math.atan2(120, 280),
        polar: Math.acos(300 / dist),
      },
      false
    );
  };

  const topbar = createTopbar({
    onModeChange: (id) => {
      modes.setMode(id);
      registry.setInteractive(id === 'orbit');
      buildingHover.setInteractive(id === 'orbit');
      hintbar.setMode(id);
      topbar.setMode(id);
      touchControls.setMode(id);
      // 出生点可能恰在某地标触发圈内：首帧静默同步 approached，不自动弹卡（V2-4 修复）
      if (id === 'walk') registry.syncApproach(modes.walk.getPosition());
    },
    onThemeChange: (id) => {
      themes.apply(id);
      topbar.setTheme(id);
    },
    onOverview: goOverview,
  });
  topbar.setMode('orbit');
  topbar.setTheme('blueprint');
  registry.setInteractive(true);

  const themes = createThemeController({ scene, renderer, sun, hemi, landmarkRegistry: registry, skyUniforms });
  themes.apply('blueprint');

  // URL 直达定位（V2-4）：?focus=<地标id|建筑id>&theme=<blueprint|realistic|cartoon>
  // 加载完成后应用主题；focus 命中则确保轨道模式、平滑飞行并弹出对应信息卡片与高亮。
  const params = new URLSearchParams(window.location.search);
  const urlTheme = params.get('theme');
  if (urlTheme && THEMES[urlTheme]) {
    themes.apply(urlTheme);
    topbar.setTheme(urlTheme);
  }
  const focusId = params.get('focus');
  if (focusId) {
    const lm = (landmarks.landmarks || []).find((l) => l.id === focusId);
    const b = (layout.buildings || []).find((x) => x.id === focusId);
    if (lm) selectLandmark(lm);
    else if (b) focusBuilding(b);
  }

  // GLB 精模替换接口（spec §9）：地标/建筑配置 model 路径时异步加载替换概览造型；
  // 成功后重建该对象碰撞包围盒并重放当前主题；失败静默回退，不阻塞。
  const refreshBounds = (id) => {
    const obj = buildings.children.find((c) => c.name === id) || landmarkModels.children.find((c) => c.userData.id === id);
    if (!obj) return;
    obj.updateMatrixWorld(true);
    const bd = computeBounds(obj);
    if (bd) bounds[id] = bd;
    modes.refreshColliders?.(bounds);
    themes.apply(themes.current);
  };
  upgradeModelsWithGLB(landmarkModels, landmarks.landmarks || [], { onReplaced: refreshBounds });
  upgradeModelsWithGLB(buildings, [...(layout.buildings || []), ...(landmarks.landmarks || [])], { onReplaced: refreshBounds });

  let last = performance.now();
  let frame = 0;
  function animate(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    modes.update(dt);
    if (modes.mode === 'walk') {
      registry.checkApproach(modes.walk.getPosition());
    }
    signposts.update(camera, modes.mode);
    tickWater(dt); // 秀坎涌水波 UV 缓慢滚动
    renderer.render(scene, camera);
    registry.renderLabels();
    frame++;
    if (frame === 1) loading.done();
    requestAnimationFrame(animate);
  }
  requestAnimationFrame(animate);

  window.__GZUCM__ = { scene, camera, renderer, layout, landmarks, modes, registry, themes, cards: card, bounds, skybridges, buildingHover, hintbar, search, goOverview, touchControls, signposts, props };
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
