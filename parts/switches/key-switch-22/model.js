// Key switch, 22 mm, 1 NO, with its LED.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// bezel, the contact block, the distance to the LED (31 mm). Estimated: the heights, the key.
import { THREE, MAT, std, mesh, box, rbox, cyl, anchor } from '../../common.js';
import { contactBlock, NC } from '../contact-block.js';

const LENS = new THREE.MeshStandardMaterial({ color: 0xf2efdc, roughness: 0.2, transparent: true, opacity: 0.8 });

export function build() {
  const g = new THREE.Group(), anchors = {};
  contactBlock(g, anchors, 'no', 9, ['1', '2']);
  g.add(rbox(34, 8, 32, 1.5, MAT.plastic, 0, 24, 0));
  g.add(cyl(8.5, 1, std(0xc9762a), 0, 19.6, -7, 32), cyl(6, 1.4, MAT.plastic, 0, 19.4, -7, 28)); // the orange cam, seen from below
  g.add(rbox(4, 5, 20, 0.8, NC, -18.5, 23.5, 0)); // the red-brown side
  g.add(cyl(11, 14, MAT.plastic, 0, 35, 0, 32)); // through the panel
  g.add(mesh(new THREE.CylinderGeometry(13, 14.6, 5, 48), MAT.plastic, 0, 44.5, 0));
  const lock = new THREE.Group(); // what turns
  g.add(lock, cyl(7.2, 0.8, MAT.silver, 0, 47.2, 0, 36));
  lock.add(box(1.4, 0.1, 8, MAT.hole, 0, 47.65, 0));
  // the key, standing in the lock, and its ring
  lock.add(box(1.8, 7, 7, MAT.silver, 0, 51, 0), rbox(2, 15, 22, 0.9, MAT.silver, 0, 61, 0));
  const ring = mesh(new THREE.TorusGeometry(8, 0.6, 8, 36), MAT.silver, 0, 62, 15);
  ring.rotation.set(0.5, 0.5, 0);
  lock.add(ring);
  // the LED, at the height of the panel, on its own legs
  const z = 31, flat = 1.27;
  g.add(cyl(2.9, 1, LENS, 0, 38, z, 24), cyl(2.5, 5, LENS, 0, 41, z, 24));
  g.add(mesh(new THREE.SphereGeometry(2.5, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), LENS, 0, 43.5, z));
  for (const [p, x] of [['LED A', -flat], ['LED K', flat]]) {
    g.add(box(0.5, 37.5, 0.5, MAT.tin, x, 18.75, z));
    anchors[p] = { ...anchor(x, 2, z, 0, 0, 1), housing: false };
  }
  const setOn = (v) => { lock.rotation.y = v ? -Math.PI / 2 : 0; };
  return { group: g, anchors, setOn };
}
