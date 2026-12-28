// DPDT toggle switch, ON-OFF-ON, screw lugs.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// body, the lugs and their spacing. Estimated: the heights.
import { THREE, MAT, mesh, box, rbox, cyl, anchor } from '../../common.js';

const LUG = MAT.tin;

export function build() {
  const g = new THREE.Group(), anchors = {};
  g.add(rbox(29, 15, 18, 0.8, MAT.plastic, 0, 13, 0));
  g.add(box(28, 0.3, 0.8, MAT.hole, 0, 5.4, 0)); // the line between the two poles
  g.add(box(30, 1, 18.6, MAT.silver, 0, 20.8, 0));
  for (const [pole, z] of [['P1', -4.6], ['P2', 4.6]]) {
    for (const [pos, x] of [['A', -10.5], ['COM', 0], ['B', 10.5]]) {
      g.add(box(4.6, 0.8, 6.5, LUG, x, 5, z), cyl(1.3, 0.5, MAT.brass, x, 4.4, z, 16), box(4, 4.2, 0.8, LUG, x, 2.9, z + Math.sign(z) * 3.3));
      anchors[`${pole} ${pos}`] = { ...anchor(x, 1.6, z + Math.sign(z) * 3.8, 0, 0, Math.sign(z)), housing: false };
    }
  }
  g.add(cyl(5.8, 11, MAT.silver, 0, 26.5, 0, 24));
  g.add(mesh(new THREE.CylinderGeometry(8.1, 8.1, 2.4, 6), MAT.silver, 0, 29.2, 0));
  g.add(cyl(4.2, 0.2, MAT.hole, 0, 32.05, 0, 24));
  const lever = new THREE.Group(); // it turns around the top of its neck
  lever.position.y = 32;
  lever.add(mesh(new THREE.CylinderGeometry(2.8, 1.8, 13, 20), MAT.silver, 0, 6.5, 0), mesh(new THREE.SphereGeometry(2.8, 20, 12), MAT.silver, 0, 13, 0));
  g.add(lever);
  // named after the lugs in contact, on the side opposite the lever
  const setPosition = (at) => { lever.rotation.z = 0.4 * at; }; // -1: A, 0: off, 1: B, and between
  return { group: g, anchors, setPosition };
}
