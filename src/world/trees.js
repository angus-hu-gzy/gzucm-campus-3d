import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

/** 概览级简化树木：球/锥体 + 细杆，低开销，不计入阴影贴图（可选） */
export function buildTrees(layout) {
  const group = new THREE.Group();
  group.name = 'trees';

  const data = layout.trees || [
    { id: 't1', positionPx: [200, 180], height: 9, radius: 4.5 },
    { id: 't2', positionPx: [230, 200], height: 8, radius: 4.0 },
    { id: 't3', positionPx: [300, 220], height: 10, radius: 5.0 },
    { id: 't4', positionPx: [338, 236], height: 9, radius: 4.6 },
    { id: 't5', positionPx: [400, 220], height: 8, radius: 4.2 },
    { id: 't6', positionPx: [478, 250], height: 7, radius: 3.8 },
    { id: 't7', positionPx: [690, 300], height: 9, radius: 4.5 },
    { id: 't8', positionPx: [670, 382], height: 8, radius: 4.2 },
    { id: 't9', positionPx: [270, 480], height: 9, radius: 4.6 },
    { id: 't10', positionPx: [470, 500], height: 10, radius: 5.0 },
    { id: 't11', positionPx: [520, 470], height: 9, radius: 4.5 },
    { id: 't12', positionPx: [380, 430], height: 8, radius: 4.0 },
    { id: 't13', positionPx: [420, 400], height: 9, radius: 4.4 },
    { id: 't14', positionPx: [620, 250], height: 10, radius: 5.2 },
    { id: 't15', positionPx: [700, 430], height: 9, radius: 4.5 },
    { id: 't16', positionPx: [300, 540], height: 8, radius: 4.2 },
    { id: 't17', positionPx: [580, 420], height: 9, radius: 4.6 },
    { id: 't18', positionPx: [560, 460], height: 8, radius: 4.0 },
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
