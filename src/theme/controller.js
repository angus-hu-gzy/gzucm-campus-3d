import * as THREE from 'three';
import { THEMES } from './themes.js';

/**
 * 主题应用：把主题配置套到场景/材质/光照上。
 * 约定：渲染层的材质都带 userData.themeKey（如 'teaching' / 'roof' / 'base' / 'band' 等），
 * 这里按 key 统一改颜色，所以换主题不改渲染代码。
 */
export function createThemeController({ scene, renderer, sun, hemi, landmarkRegistry, skyUniforms }) {
  let current = 'blueprint';

  function apply(name) {
    const theme = THEMES[name];
    if (!theme) return;
    current = name;

    scene.background = new THREE.Color(theme.colors.background);
    if (scene.fog) scene.fog.color = new THREE.Color(theme.colors.fog);
    // 渐变天空穹顶：天顶色随主题，地平线色与 fog 一致自然融合
    if (skyUniforms) {
      skyUniforms.topColor.value.set(theme.colors.skyTop ?? theme.colors.background);
      skyUniforms.horizonColor.value.set(theme.colors.skyHorizon ?? theme.colors.fog);
    }

    if (sun) {
      sun.color = new THREE.Color(theme.light.sun);
      sun.intensity = theme.light.sunIntensity;
    }
    if (hemi) {
      hemi.color = new THREE.Color(theme.light.hemiSky);
      hemi.groundColor = new THREE.Color(theme.light.hemiGround);
      hemi.intensity = theme.light.hemiIntensity;
    }
    renderer.toneMappingExposure = theme.light.exposure;
    // 环境反射强度随主题微调：白模弱反射保持素净，写实/卡通略强突出材质反差
    if (scene.environment) {
      scene.environmentIntensity = name === 'blueprint' ? 0.28 : name === 'realistic' ? 0.45 : 0.38;
    }

    // 遍历场景内所有网格，按 userData.themeKey 改色（兼容 windowedBox 的多面材质数组）
    scene.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const key = obj.userData?.themeKey;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        const k = m?.userData?.themeKey || key;
        if (m && k && theme.colors[k] != null) {
          m.color = new THREE.Color(theme.colors[k]);
        }
      }
    });

    // 地标标记色（统一改）
    if (landmarkRegistry) {
      for (const it of landmarkRegistry.items) {
        it.marker.material.color = new THREE.Color(theme.colors.landmark);
        it.marker.material.emissive = new THREE.Color(theme.colors.landmarkEmissive);
        it.stem.material.color = new THREE.Color(theme.colors.landmark);
        it.ring.material.color = new THREE.Color(theme.colors.landmark);
      }
    }
    // 软装灯头自发光随主题微调（白模弱、写实暖、卡通亮），颜色仍走 steel themeKey
    scene.traverse((obj) => {
      if (obj.isInstancedMesh && obj.material?.emissive && obj.userData?.themeKey === 'steel' && obj.material.emissiveIntensity > 0) {
        obj.material.emissiveIntensity = name === 'blueprint' ? 0.2 : name === 'realistic' ? 0.45 : 0.6;
      }
    });
    // 窗口大小变化时同步标签渲染器
    if (landmarkRegistry?.labelRenderer) {
      landmarkRegistry.labelRenderer.setSize(window.innerWidth, window.innerHeight);
    }
  }

  return {
    apply,
    get current() {
      return current;
    },
  };
}
