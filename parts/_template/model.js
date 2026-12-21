// The starting point for a new part: copy this folder to
// parts/<category>/<part-name>/, then follow CONTRIBUTING.md.
//
// Say here what the model is measured from (photos with a ruler, datasheet),
// and where its origin is: by convention the centre of its footprint, on the
// surface it stands on (y = 0), x = its length, z = its depth.
import { MAT, PITCH, box, rbox, cyl, anchor, textPlane } from '../../common.js';
import * as THREE from 'three';

export const PINS = ['VCC', 'GND', 'SDA', 'SCL']; // the keys of "pins" in part.json

// build(params, lib): params holds the part's options (part.json "options")
// and its parameters; lib builds other library parts (lib.build(id, params)).
export function build({ header = 'none' } = {}) {
  const g = new THREE.Group();
  // several simple primitives rather than one merged mesh: each mesh is one
  // collision box, so the collisions match what is drawn
  g.add(rbox(20, 1.6, 15, 0.8, MAT.pcbBlue, 0, 0.8, 0)); // the PCB, 20 × 15 mm
  g.add(box(5, 1, 5, MAT.chip, -3, 2.1, 0)); // a chip on top
  const label = textPlane(['PART'], 8, 3, { size: 1 });
  label.position.set(5, 1.61, 0);
  g.add(label);

  // one anchor per pin: where a wire attaches and the direction it leaves in
  const anchors = {};
  PINS.forEach((pin, k) => {
    const x = (k - 1.5) * PITCH, z = 6;
    g.add(cyl(0.5, 1.7, MAT.gold, x, 0.8, z, 12)); // plated hole
    if (header === 'up') {
      g.add(box(PITCH, 2.5, PITCH, MAT.plastic, x, 2.85, z));
      g.add(box(0.64, 8, 0.64, MAT.gold, x, 4, z));
      anchors[pin] = anchor(x, 8, z, 0, 1, 0);
    } else {
      anchors[pin] = anchor(x, 1.6, z, 0, 1, 0);
    }
  });
  return { group: g, anchors };
}
