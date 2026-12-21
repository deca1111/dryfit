// Two solder pads on a scrap of perfboard: on a board they are an item of it
// (parts/prototyping/perfboard), this model is their picture in the library.
import { THREE, MAT, PITCH, std, box, cyl, anchor, solderBlob } from '../../common.js';

const GREEN = std(0x2d6a45, { roughness: 0.55 });
export function build() {
  const g = new THREE.Group(), anchors = {};
  g.add(box(3 * PITCH, 1.6, 5 * PITCH, GREEN, 0, 0.8, 0));
  for (let i = -1; i <= 1; i++) for (let j = -2; j <= 2; j++) {
    const pad = i === 0 && Math.abs(j) === 1;
    g.add(pad ? solderBlob(0, 1.6, j * PITCH) : cyl(0.85, 0.04, MAT.tin, i * PITCH, 1.62, j * PITCH, 16));
    if (pad) anchors[j < 0 ? 1 : 2] = anchor(0, 2.4, j * PITCH, 0, 1, 0);
  }
  return { group: g, anchors };
}
