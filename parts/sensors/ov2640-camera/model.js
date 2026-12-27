// OV2640 camera on its 24-pin flex, lying flat, lens up, its connector toward -X.
// Measured from: the Kai Lap JAL-KA4-OV2640 sheet (head 8.0 × 8.0, connector end
// 12.5 wide, f = 3.6 mm, 66.4°), the Handson Technology ESP32-CAM sheet (head 8.6),
// and the measured model of NopSCADlib (base 2.4 high, barrel Ø 8 up to 4.2, lens
// Ø 7 up to 6.3). The head is drawn 8.5: near the larger one, to be safe in a fit.
// The width of the flex is read off the photos.
// Origin: the centre of the whole length (of the head when folded), on the back of the flex.
import { MAT, box, rbox, cyl } from '../../common.js';
import * as THREE from 'three';

export const HEAD = { w: 8.5, h: 6.3 };
export const FLEX = { w: 6.5, t: 0.2, end: [3.5, 12.5] }; // end: length and width of the connector end

// the head alone, standing on y = 0, lens up (also on boards/esp32-cam)
export function cameraHead() {
  const g = new THREE.Group();
  g.add(rbox(HEAD.w, 2.4, HEAD.w, 0.3, MAT.plastic, 0, 1.2, 0));
  g.add(cyl(4, 1.8, MAT.plastic, 0, 3.3, 0, 32));
  g.add(cyl(3.5, 2.1, MAT.plastic, 0, 5.25, 0, 32));
  g.add(cyl(1, 0.04, MAT.hole, 0, HEAD.h, 0, 24)); // the lens
  return g;
}

export function build({ flex = '21' } = {}) {
  if (flex === 'folded') return { group: new THREE.Group().add(cameraHead()), anchors: {} }; // a rigid model cannot bend
  const g = new THREE.Group(), L = Number(flex) || 21, [el, ew] = FLEX.end;
  const head = cameraHead(), x0 = -L / 2 + el, x1 = L / 2 - HEAD.w;
  head.position.x = L / 2 - HEAD.w / 2;
  g.add(head);
  g.add(box(x1 - x0, FLEX.t, FLEX.w, MAT.kapton, (x0 + x1) / 2, FLEX.t / 2, 0));
  g.add(box(el, 0.3, ew, MAT.plastic, -L / 2 + el / 2, 0.15, 0));
  return { group: g, anchors: {} };
}
