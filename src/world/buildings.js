import * as THREE from 'three';
import { pxToWorld, pxToUnits } from '../utils/coord.js';

const KIND_KEYS = {
  teaching: 'teaching',
  library: 'library',
  museum: 'museum',
  stadium: 'stadium',
  scenic: 'scenic',
};

/** 概览级建筑体块：主盒 + 屋顶压条 + 基座 + 楼层窗带；材质带 themeKey 以便主题换色 */
function makeBlock({ width, depth, height, kind }) {
  const g = new THREE.Group();
  const kindKey = KIND_KEYS[kind] || 'default';
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0 })
  );
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  body.userData.themeKey = kindKey;
  g.add(body);

  const capH = Math.max(1.2, height * 0.05);
  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.97, capH, depth * 0.97),
    new THREE.MeshStandardMaterial({ color: 0xb9b2a4, roughness: 0.9 })
  );
  cap.position.y = height + capH / 2;
  cap.castShadow = true;
  cap.userData.themeKey = 'roof';
  g.add(cap);

  const base = new THREE.Mesh(
    new THREE.BoxGeometry(width * 1.04, 2.5, depth * 1.04),
    new THREE.MeshStandardMaterial({ color: 0xc9c3b6, roughness: 0.95 })
  );
  base.position.y = 1.25;
  base.receiveShadow = true;
  base.userData.themeKey = 'base';
  g.add(base);

  const floors = Math.max(1, Math.floor(height / 14));
  if (floors >= 2) {
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x9aa7ae, roughness: 0.6, metalness: 0.1 });
    for (let i = 1; i < floors; i++) {
      const y = (height / floors) * i;
      const band = new THREE.Mesh(
        new THREE.BoxGeometry(width * 1.005, Math.max(1.4, height * 0.045), depth * 1.005),
        bandMat.clone()
      );
      band.position.y = y;
      band.userData.themeKey = 'band';
      g.add(band);
    }
  }
  return g;
}

export function buildBuildings(layout) {
  const group = new THREE.Group();
  group.name = 'buildings';
  for (const b of layout.buildings || []) {
    const [x, z] = pxToWorld(b.centerPx[0], b.centerPx[1]);
    const width = pxToUnits(b.sizePx[0]);
    const depth = pxToUnits(b.sizePx[1]);
    const height = b.height ?? 40;
    const block = makeBlock({ width, depth, height, kind: b.kind });
    block.position.set(x, 0, z);
    block.rotation.y = (-(b.rotation ?? 0) * Math.PI) / 180;
    block.name = b.id;
    block.userData = { kind: 'building', id: b.id, label: b.label };
    group.add(block);
  }
  return group;
}
