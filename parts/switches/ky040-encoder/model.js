// KY-040 rotary encoder module.
// From listings: the board (19 × 26 mm, 30 mm high; makers give 18 to 19 mm wide). On a photo:
// the bare D shaft, the nut. Estimated: the position of the encoder on the board.
import { THREE, MAT, PITCH, mesh, box, rbox, cyl, anchor, textPlane } from '../../common.js';

export function build() {
  const g = new THREE.Group(), anchors = {}, y = 3;
  g.add(box(19, 1.6, 26, MAT.pcbBlack, 0, y + 0.8, 0));
  for (const x of [-7, 7]) g.add(cyl(1.6, 1.64, MAT.hole, x, y + 0.8, 5.5, 18));
  g.add(rbox(12, 6.5, 12, 0.4, MAT.silver, 0, y + 4.85, -4), box(12.4, 2.6, 12.4, MAT.plastic, 0, y + 2.9, -4));
  g.add(cyl(3.5, 7, MAT.silver, 0, y + 11.6, -4, 24));
  g.add(mesh(new THREE.CylinderGeometry(5.7, 5.7, 2, 6), MAT.silver, 0, y + 12.6, -4)); // nut
  const shaft = new THREE.Group(); // it turns and goes down
  shaft.position.set(0, y, -4);
  shaft.add(cyl(3, 6, MAT.silver, 0, 18, 0, 24), box(5.9, 7, 3.6, MAT.silver, 0, 24.4, -0.7)); // round, then its flat
  g.add(shaft);
  ['CLK', 'DT', 'SW', '+', 'GND'].forEach((p, k) => {
    const x = (k - 2) * PITCH;
    g.add(box(2.5, 2.5, 2.5, MAT.plastic, x, y + 2.85, 11), box(0.64, 0.64, 9, MAT.gold, x, y + 2.85, 16));
    const t = textPlane([p], 2.5, 1.6, { size: 1 });
    t.position.set(x, y + 1.63, 8.6);
    g.add(t);
    anchors[p] = anchor(x, y + 2.85, 14, 0, 0, 1);
  });
  for (const [x, z] of [[-8, 1], [8, 1]]) g.add(box(0.5, y, 0.5, MAT.tin, x, y / 2, z)); // solder tails under the board
  const setShaft = (steps, down) => { shaft.rotation.y = (-steps * Math.PI) / 10; shaft.position.y = y - (down ? 0.8 : 0); };
  return { group: g, anchors, setShaft };
}
