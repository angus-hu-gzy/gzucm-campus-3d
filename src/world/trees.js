import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

/** 概览级简化树木：树冠用多面体，树干细杆，低开销 */
export function buildTrees(layout) {
  const group = new THREE.Group();
  group.name = 'trees';

  // 名单按正射图绿化密集区逐点读图（像素坐标，全部位于新校园轮廓内的绿地上）
  const data = layout.trees || [
    // 药王山
    { id: 't1', positionPx: [470, 265], height: 9, radius: 4.5 },
    { id: 't2', positionPx: [495, 255], height: 8, radius: 4.0 },
    { id: 't3', positionPx: [520, 260], height: 10, radius: 5.0 },
    { id: 't4', positionPx: [540, 280], height: 9, radius: 4.6 },
    { id: 't5', positionPx: [530, 305], height: 8, radius: 4.2 },
    { id: 't6', positionPx: [500, 315], height: 9, radius: 4.4 },
    { id: 't7', positionPx: [475, 315], height: 8, radius: 4.0 },
    { id: 't8', positionPx: [460, 290], height: 8, radius: 4.2 },
    { id: 't9', positionPx: [485, 285], height: 9, radius: 4.5 },
    { id: 't10', positionPx: [510, 290], height: 8, radius: 4.0 },
    // 教学楼A栋东侧绿地
    { id: 't11', positionPx: [600, 215], height: 9, radius: 4.4 },
    { id: 't12', positionPx: [625, 205], height: 8, radius: 4.0 },
    { id: 't13', positionPx: [645, 225], height: 9, radius: 4.4 },
    { id: 't14', positionPx: [635, 250], height: 8, radius: 4.2 },
    { id: 't15', positionPx: [610, 255], height: 8, radius: 4.0 },
    // 大会堂南草坪
    { id: 't16', positionPx: [485, 350], height: 8, radius: 4.0 },
    { id: 't17', positionPx: [505, 350], height: 9, radius: 4.4 },
    { id: 't18', positionPx: [515, 370], height: 8, radius: 4.0 },
    { id: 't19', positionPx: [495, 378], height: 9, radius: 4.4 },
    // 红棉路北侧绿地
    { id: 't20', positionPx: [540, 75], height: 8, radius: 4.0 },
    { id: 't21', positionPx: [565, 65], height: 8, radius: 4.2 },
    { id: 't22', positionPx: [590, 70], height: 9, radius: 4.2 },
    { id: 't23', positionPx: [600, 85], height: 8, radius: 4.0 },
    { id: 't24', positionPx: [555, 90], height: 8, radius: 4.0 },
  ];

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x9c7b5a, roughness: 0.9 });
  trunkMat.userData.themeKey = 'wood';
  const leafMatBase = new THREE.MeshStandardMaterial({ color: 0x7eaa6b, roughness: 0.85 });

  for (const t of data) {
    const [x, z] = pxToWorld(t.positionPx[0], t.positionPx[1]);
    const height = pxToUnits(t.height);
    const radius = pxToUnits(t.radius);

    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, height * 0.45, 6), trunkMat);
    trunk.position.set(x, height * 0.225, z);
    trunk.castShadow = true;
    trunk.userData.themeKey = 'wood';
    group.add(trunk);

    const leafMat = leafMatBase.clone();
    leafMat.userData.themeKey = 'green';
    const leaf = new THREE.Mesh(new THREE.IcosahedronGeometry(radius, 0), leafMat);
    leaf.position.set(x, height * 0.72, z);
    leaf.castShadow = true;
    leaf.scale.set(1, 1.25, 1);
    leaf.userData.themeKey = 'green';
    group.add(leaf);
  }

  return group;
}
