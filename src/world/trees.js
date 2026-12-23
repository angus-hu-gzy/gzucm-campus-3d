import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

/** 概览级简化树木：树冠用多面体，树干细杆，低开销 */
export function buildTrees(layout) {
  const group = new THREE.Group();
  group.name = 'trees';

  // 名单按图上绿化密集区手写（像素坐标）
  const data = layout.trees || [
    { id: 't1', positionPx: [150, 230], height: 9, radius: 4.5 },
    { id: 't2', positionPx: [200, 250], height: 8, radius: 4.0 },
    { id: 't3', positionPx: [260, 280], height: 10, radius: 5.0 },
    { id: 't4', positionPx: [320, 260], height: 9, radius: 4.6 },
    { id: 't5', positionPx: [380, 250], height: 8, radius: 4.2 },
    { id: 't6', positionPx: [330, 315], height: 9, radius: 4.4 },
    { id: 't7', positionPx: [370, 330], height: 8, radius: 4.0 },
    { id: 't8', positionPx: [450, 360], height: 8, radius: 4.2 },
    { id: 't9', positionPx: [500, 345], height: 9, radius: 4.5 },
    { id: 't10', positionPx: [420, 400], height: 8, radius: 4.0 },
    { id: 't11', positionPx: [470, 420], height: 9, radius: 4.4 },
    { id: 't12', positionPx: [560, 395], height: 8, radius: 4.0 },
    { id: 't13', positionPx: [620, 380], height: 9, radius: 4.4 },
    { id: 't14', positionPx: [680, 400], height: 8, radius: 4.2 },
    { id: 't15', positionPx: [520, 210], height: 8, radius: 4.2 },
    { id: 't16', positionPx: [540, 250], height: 8, radius: 4.0 },
    { id: 't17', positionPx: [470, 220], height: 9, radius: 4.4 },
    { id: 't18', positionPx: [430, 240], height: 8, radius: 4.0 },
    { id: 't19', positionPx: [560, 200], height: 9, radius: 4.4 },
    { id: 't20', positionPx: [600, 140], height: 8, radius: 4.0 },
    { id: 't21', positionPx: [400, 460], height: 8, radius: 4.0 },
    { id: 't22', positionPx: [300, 500], height: 8, radius: 4.2 },
  ];

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x9c7b5a, roughness: 0.9 });
  const leafMatBase = new THREE.MeshStandardMaterial({ color: 0x7eaa6b, roughness: 0.85 });

  for (const t of data) {
    const [x, z] = pxToWorld(t.positionPx[0], t.positionPx[1]);
    const height = pxToUnits(t.height);
    const radius = pxToUnits(t.radius);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, height * 0.45, 6), trunkMat);
    trunk.position.set(x, height * 0.225, z);
    trunk.castShadow = true;
    group.add(trunk);

    const leafMat = leafMatBase.clone();
    leafMat.userData.themeKey = 'green';
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 0), leafMat);
    leaf.position.set(x, height * 0.72, z);
    leaf.castShadow = true;
    leaf.scale.set(1, 1.25, 1);
    group.add(leaf);
  }

  return group;
}
