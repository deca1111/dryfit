// A 1S LiPo pouch cell lying flat along X, its wires at the +X end.
// Length, width, tape and wires scaled from a photo of the real one on a
// graduated cutting mat, corrected for its height above the mat (within about
// 1 mm). Its size was matched to an 801350 cell (8 × 13 × 50, 500 mAh): the
// thickness and the capacity come from there, they were not read on the cell.
// Origin: centre of the cell, on the face it lies on.
import { MAT, std, box, rbox, cyl, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

export const CAPACITY = 500; // mAh
const L = 52, W = 13.3, H = 8; // with the protection board, under the tape
const TAPE = 9;
const POUCH = std(0xc4c7cc, { metalness: 0.35, roughness: 0.45 });
const RED = std(0xb3201c), BLACK = std(0x18181a);

export function build() {
  const g = new THREE.Group();
  g.add(rbox(L - TAPE + 2, H, W - 0.2, 2.6, POUCH, -TAPE / 2 + 1, H / 2, 0));
  g.add(rbox(TAPE, H, W, 1.2, MAT.kapton, (L - TAPE) / 2, H / 2, 0));
  const t = textPlane(['LiPo 801350', '3.7 V · 500 mAh'], 26, 6, { size: 2.2, color: '#4a4d52' });
  t.position.set(-4, H + 0.02, 0);
  g.add(t);
  const anchors = {};
  for (const [pin, x, mat] of [['+', L / 2 - 3, RED], ['-', L / 2 - 1.3, BLACK]]) { // where the wires leave
    const w = cyl(0.7, 1.6, mat, x, H / 2, W / 2 + 0.6, 12);
    w.rotation.x = Math.PI / 2;
    g.add(w);
    anchors[pin] = { ...anchor(x, H / 2, W / 2 + 1.4, 0, 0, 1), housing: false };
  }
  // the end of the pouch, folded
  g.add(box(0.6, H * 0.5, W * 0.8, POUCH, -L / 2 + 0.3, H / 2, 0));
  return { group: g, anchors, length: L, capacity: CAPACITY };
}
