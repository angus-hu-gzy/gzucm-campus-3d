import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * 创建场景、相机、渲染器与基础光照。
 * 说明：M0 阶段只搭骨架，后续 M1/M2 在此扩展地形、模型与相机控制。
 */
export function createScene(canvasParent) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xe9eef2);
  scene.fog = new THREE.Fog(0xe9eef2, 400, 1200);

  // 透视相机：俯视校园概览的初始视角
  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.1,
    5000
  );
  camera.position.set(120, 300, 280);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  canvasParent.appendChild(renderer.domElement);

  // 光照：半球光 + 方向光（带阴影）
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9c4cc, 1.15);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xfff4e0, 1.6);
  sun.position.set(220, 300, 160);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 50;
  sun.shadow.camera.far = 900;
  // 阴影视锥收紧到校园范围（±330 覆盖轮廓 + 边路），提高有效分辨率
  sun.shadow.camera.left = -330;
  sun.shadow.camera.right = 330;
  sun.shadow.camera.top = 330;
  sun.shadow.camera.bottom = -330;
  // bias≈0 + normalBias 沿法线偏移采样：根治白模开阔地面的斜向阴影摩尔纹（shadow acne）
  sun.shadow.bias = -0.00002;
  sun.shadow.normalBias = 1.6;
  scene.add(sun);

  // 底托地面由 terrain.js 统一创建；这里不再放置占位平面

  // 天光环境反射：PMREM + RoomEnvironment（程序化轻量环境，无外部贴图），
  // 让玻璃/钢构具备真实反射层次；environmentIntensity 压低避免冲淡三主题配色。
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  scene.environmentIntensity = 0.35;
  pmrem.dispose();

  const resize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', resize);

  return { scene, camera, renderer, resize, sun, hemi };
}
