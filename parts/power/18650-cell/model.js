// An 18650 Li-ion cell lying along X, + terminal towards +X, on the mat.
// Ø 18 mm; 65 mm long, or about 69 mm for a protected cell (the protection
// board sits under the wrap at the − end, and the + end has a button top).
// Option `model` picks one of a few real cells (see part.json).
import { MAT, mesh, cyl, anchor } from '../../common.js';
import * as THREE from 'three';

export const MODELS = {
  'liitokala-34b': { length: 65, wrap: ['#16857d', '#22a99f', '#0f5f59'], text: ['LiitoKala', '34B · 3400 mAh · 3.7 V'], capacity: 3400 },
  'generic-2600': { length: 65, wrap: ['#24508f', '#3570c4', '#1b3a69'], text: ['18650', '2600 mAh · 3.7 V'], capacity: 2600 },
  'protected-3400': { length: 69, wrap: ['#26262b', '#3d3d46', '#111114'], text: ['PROTECTED', '3400 mAh · 3.7 V'], capacity: 3400 },
};
export const R = 9;

function wrapTexture({ wrap: [edge, mid, band], text }) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 512, 0);
  grd.addColorStop(0, edge); grd.addColorStop(0.5, mid); grd.addColorStop(1, edge);
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, 512, 60);
  ctx.save();
  ctx.translate(256, 512);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = `bold ${text[0].length > 9 ? 100 : 120}px system-ui, Arial`;
  ctx.fillText(text[0], 0, -10);
  ctx.font = 'bold 56px system-ui, Arial';
  ctx.fillText(text[1], 0, 80);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function build({ model = 'liitokala-34b' } = {}) {
  const m = MODELS[model] || MODELS['liitokala-34b'];
  const L = m.length, h = L / 2;
  const g = new THREE.Group();
  const cell = new THREE.Group();
  cell.add(mesh(new THREE.CylinderGeometry(R, R, L, 48, 1, true), new THREE.MeshStandardMaterial({ map: wrapTexture(m), roughness: 0.35 })));
  cell.add(cyl(R, 0.4, MAT.silver, 0, -h - 0.1, 0, 48)); // − end
  cell.add(cyl(R - 0.4, 0.4, MAT.white, 0, h, 0, 48)); // insulating ring
  cell.add(cyl(3.6, 1.4, MAT.silver, 0, h + 0.7, 0, 32)); // + button
  cell.rotation.z = -Math.PI / 2; // +Y of the cylinder → +X
  cell.position.y = R;
  g.add(cell);
  const anchors = {
    '+': { ...anchor(h + 1.4, R, 0, 1, 0, 0), housing: false },
    '-': { ...anchor(-h - 0.3, R, 0, -1, 0, 0), housing: false },
  };
  return { group: g, anchors, length: L, capacity: m.capacity };
}
