// PBS-110 7 mm momentary push button (panel mount).
import { MAT, mesh, cyl, box, anchor } from '../../common.js';
import * as THREE from 'three';

export function build() {
  const g = new THREE.Group();
  for (const x of [-2, 2]) g.add(box(0.5, 5, 2.4, MAT.silver, x, 2.5, 0));
  g.add(cyl(3.5, 8, MAT.plastic, 0, 9, 0, 24));
  for (let k = 0; k < 6; k++) g.add(cyl(3.62, 0.35, MAT.plastic, 0, 6 + k * 1.1, 0, 24)); // thread
  g.add(mesh(new THREE.CylinderGeometry(5.6, 5.6, 2, 6), MAT.silver, 0, 10.2, 0));
  g.add(cyl(4.6, 1.2, MAT.plastic, 0, 13.6, 0, 24));
  const cap = cyl(2.9, 3.4, MAT.redCap, 0, 15.9, 0, 24);
  g.add(cap);
  const anchors = { 1: anchor(-2, 1, 0, -1, 0, 0), 2: anchor(2, 1, 0, 1, 0, 0) };
  return { group: g, anchors, cap };
}
