// Toggle switch, ON-OFF.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// body, the nut. Estimated: the heights. The red cover it had in the photos is left out.
import { THREE, MAT, mesh, box, rbox, cyl, anchor } from '../../common.js';

export function build() {
  const g = new THREE.Group(), anchors = {};
  g.add(rbox(17, 14, 29, 1.2, MAT.plastic, 0, 12, 0)); // the body, under the panel
  for (const s of [-1, 1]) for (const x of [-5, 5]) g.add(box(3, 2.5, 0.8, MAT.silver, s * 8.4, 17, x)); // the crimped frame
  for (const [p, s] of [['a', -1], ['b', 1]]) {
    g.add(box(6.5, 0.8, 7, MAT.silver, 0, 4.6, s * 11), cyl(2.6, 2.2, MAT.silver, 0, 3.1, s * 11, 18), box(4, 0.4, 0.7, MAT.hole, 0, 1.9, s * 11));
    anchors[p] = { ...anchor(0, 4, s * 14.6, 0, 0, s), housing: false };
  }
  g.add(cyl(5.8, 12, MAT.silver, 0, 24, 0, 24)); // the threaded neck
  g.add(mesh(new THREE.CylinderGeometry(8, 8, 2.2, 6), MAT.silver, 0, 26.5, 0)); // nut
  const lever = new THREE.Group();
  lever.position.set(0, 29, 0);
  lever.add(mesh(new THREE.CylinderGeometry(2.7, 1.7, 13, 20), MAT.silver, 0, 6.5, 0), mesh(new THREE.SphereGeometry(2.7, 20, 12), MAT.silver, 0, 13, 0));
  g.add(lever);
  const setOn = (v) => { lever.rotation.x = v ? -0.4 : 0.4; }; // on: towards the back
  setOn(false);
  return { group: g, anchors, setOn };
}
