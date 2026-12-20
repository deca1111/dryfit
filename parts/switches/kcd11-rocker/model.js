// KCD11 rocker switch, standing on its two solder tabs.
import { MAT, std, mesh, box, rbox, anchor } from '../../common.js';
import * as THREE from 'three';

export function build() {
  const g = new THREE.Group();
  for (const x of [-3.5, 3.5]) g.add(box(0.5, 6, 4.8, MAT.silver, x, 3, 0));
  g.add(box(12.6, 9, 8, MAT.plastic, 0, 10.5, 0));
  g.add(rbox(15, 2, 10, 0.6, MAT.plastic, 0, 16, 0));
  const rocker = new THREE.Group();
  rocker.position.y = 17;
  rocker.add(rbox(11, 3, 6.8, 0.8, std(0x0e0e0f, { roughness: 0.3 }), 0, 1.3, 0));
  const on = box(0.8, 0.1, 3.4, MAT.white, 3, 2.85, 0);
  const off = mesh(new THREE.TorusGeometry(1.3, 0.3, 8, 20), MAT.white, -3, 2.85, 0);
  off.rotation.x = Math.PI / 2;
  rocker.add(on, off);
  g.add(rocker);
  const setOn = (v) => { rocker.rotation.z = v ? -0.2 : 0.2; };
  setOn(true);
  const anchors = { 1: anchor(-3.5, 1.5, 0, -1, 0, 0), 2: anchor(3.5, 1.5, 0, 1, 0, 0) };
  return { group: g, anchors, setOn };
}
