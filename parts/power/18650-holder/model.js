// Single 18650 holder, black plastic, along X: a spring (−) at one end, a flat
// contact (+) at the other, a solder tab out of each end. Option `cell`: empty
// (default) or one of the cells of power/18650-cell, put in the holder.
import { MAT, mesh, box, textPlane, anchor } from '../../common.js';
import * as THREE from 'three';

class Helix extends THREE.Curve {
  constructor(r, len, turns) { super(); this.r = r; this.len = len; this.turns = turns; }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(t * this.len - this.len / 2, Math.cos(a) * this.r, Math.sin(a) * this.r);
  }
}

export function build({ cell = 'none' } = {}, lib) {
  const g = new THREE.Group();
  const L = 77, W = 21;
  g.add(box(L, 1.5, W, MAT.holder, 0, 0.75, 0));
  for (const s of [-1, 1]) g.add(box(L, 9, 1.5, MAT.holder, 0, 4.5, s * (W / 2 - 0.75)));
  for (const s of [-1, 1]) g.add(box(2.5, 16, W, MAT.holder, s * (L / 2 - 1.25), 8, 0));
  const cy = 10.5; // axis of the cell
  g.add(mesh(new THREE.TubeGeometry(new Helix(4, 6, 5), 120, 0.45, 8, false), MAT.silver, -L / 2 + 2.5 + 3, cy, 0));
  g.add(box(0.6, 9, 9, MAT.silver, L / 2 - 2.5 - 0.3, cy, 0));
  if (cell !== 'none' && lib) {
    // the + end against the plate; a longer (protected) cell squeezes the spring
    const c = lib.build('power/18650-cell', { model: cell });
    c.group.position.set(2.5 - (c.length - 65) / 2, cy - 9, 0);
    g.add(c.group);
  }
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
