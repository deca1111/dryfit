// 18650 cell in a standard black single holder, along X.
import { MAT, mesh, box, cyl, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

class Helix extends THREE.Curve {
  constructor(r, len, turns) { super(); this.r = r; this.len = len; this.turns = turns; }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(t * this.len - this.len / 2, Math.cos(a) * this.r, Math.sin(a) * this.r);
  }
}

function cellTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d');
  const grd = ctx.createLinearGradient(0, 0, 512, 0);
  grd.addColorStop(0, '#16857d'); grd.addColorStop(0.5, '#22a99f'); grd.addColorStop(1, '#16857d');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 512, 1024);
  ctx.fillStyle = '#0f5f59';
  ctx.fillRect(0, 0, 512, 60);
  ctx.save();
  ctx.translate(256, 512);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = 'bold 120px system-ui, Arial';
  ctx.fillText('LiitoKala', 0, -10);
  ctx.font = 'bold 56px system-ui, Arial';
  ctx.fillText('34B · 3400 mAh · 3.7 V', 0, 80);
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

export function build() {
  const g = new THREE.Group();
  const L = 77, W = 21;
  g.add(box(L, 1.5, W, MAT.holder, 0, 0.75, 0));
  for (const s of [-1, 1]) g.add(box(L, 9, 1.5, MAT.holder, 0, 4.5, s * (W / 2 - 0.75)));
  for (const s of [-1, 1]) g.add(box(2.5, 16, W, MAT.holder, s * (L / 2 - 1.25), 8, 0));
  const cy = 10.5;
  const spring = mesh(new THREE.TubeGeometry(new Helix(4, 6, 5), 120, 0.45, 8, false), MAT.silver, -L / 2 + 2.5 + 3, cy, 0);
  g.add(spring);
  g.add(box(0.6, 9, 9, MAT.silver, L / 2 - 2.5 - 0.3, cy, 0));
  const cell = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(9, 9, 65, 48, 1, true),
    new THREE.MeshStandardMaterial({ map: cellTexture(), roughness: 0.35 }));
  cell.add(body);
  cell.add(cyl(9, 0.4, MAT.silver, 0, -32.6, 0, 48));
  cell.add(cyl(8.6, 0.4, MAT.white, 0, 32.5, 0, 48));
  cell.add(cyl(3.6, 1.4, MAT.silver, 0, 33.2, 0, 32));
  cell.rotation.z = -Math.PI / 2; // +Y of the cylinder → +X
  cell.position.set(2.5, cy, 0);
  g.add(cell);
  for (const [s, txt] of [[1, '+'], [-1, '−']]) {
    const t = textPlane([txt], 4, 4, { size: 3.5, color: '#bdbdbd' });
    t.position.set(s * (L / 2 - 1.25), 16.02, 0);
    g.add(t);
  }
  const anchors = {
    '+': anchor(L / 2, 3, 4, 1, 0, 0),
    '-': anchor(-L / 2, 3, 4, -1, 0, 0),
  };
  return { group: g, anchors };
}
