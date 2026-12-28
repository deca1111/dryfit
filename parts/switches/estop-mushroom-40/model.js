// Emergency stop, 40 mm mushroom, 2 NC.
// Measured on two photos of the assembled panel, scaled on its LCD window (taken as 71 mm): the
// button (40 mm), the contact blocks. Estimated: the heights, the neck.
import { THREE, MAT, std, mesh, rbox, cyl, anchor } from '../../common.js';
import { contactBlock, NC } from '../contact-block.js';

const RED = std(0xc9392b, { roughness: 0.5 }), MARK = std(0x9c261b, { roughness: 0.6 });

export function build() {
  const g = new THREE.Group(), anchors = {};
  contactBlock(g, anchors, 'nc', -8.5, ['1a', '1b']);
  contactBlock(g, anchors, 'nc', 8.5, ['2a', '2b']);
  g.add(rbox(34, 8, 30, 1.5, MAT.plastic, 0, 24, 0)); // the base the blocks clip on
  g.add(rbox(4, 4, 18, 0.8, NC, -18.5, 24, 0)); // its release latch
  g.add(cyl(11, 14, MAT.plastic, 0, 35, 0, 32)); // through the panel
  g.add(cyl(14.5, 5, MAT.plastic, 0, 44, 0, 40)); // collar on the panel
  const head = new THREE.Group(); // what moves
  g.add(head);
  head.add(cyl(10, 4, RED, 0, 48, 0, 32));
  head.add(cyl(20, 7, RED, 0, 53, 0, 56));
  for (let k = 0; k < 24; k++) { // the grip around the rim
    if (k % 6 === 0) continue;
    const a = (k / 24) * Math.PI * 2, rib = rbox(1, 5.5, 3, 0.4, RED, Math.cos(a) * 20, 52.8, Math.sin(a) * 20);
    rib.rotation.y = -a;
    head.add(rib);
  }
  head.add(mesh(new THREE.CylinderGeometry(17.5, 20, 2.5, 56), RED, 0, 57.75, 0));
  const ring = (r, from, arc) => {
    const m = mesh(new THREE.RingGeometry(r - 0.3, r + 0.3, 48, 1, from, arc), MARK, 0, 59.03, 0);
    m.rotation.x = -Math.PI / 2;
    head.add(m);
  };
  ring(9, 0, Math.PI * 2);
  for (const a of [0.35, 0.35 + Math.PI]) { // "turn to release" arrows
    ring(14.5, a, 2.2);
    const tip = mesh(new THREE.CircleGeometry(1.7, 3), MARK, Math.cos(a) * 14.5, 59.03, -Math.sin(a) * 14.5);
    tip.rotation.set(-Math.PI / 2, 0, a - Math.PI / 2);
    head.add(tip);
  }
  // v: 1 latched down; turn: 0 to 1 while it is released, a twist of the wrist and back
  const setOn = (v, turn = 0) => { head.position.y = -4 * v; head.rotation.y = -0.6 * Math.sin(Math.PI * Math.min(1, turn) ** 0.8); };
  return { group: g, anchors, setOn };
}
