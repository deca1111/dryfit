// ESP32-CAM (AI-Thinker), camera up, antenna toward +X. Sold with its two rows
// of pins soldered on the other face, the one of the ESP32-S module (option
// `header`: down, or none for bare holes).
// From the datasheets and the KiCad footprint listed in part.json: 40.5 × 27
// board, rows 22.86 apart starting 4.6 from the edge, camera 8.6 square; 4.5 thick
// without the camera and the pins, taken as 1.2 of PCB and 3.3 of ESP32-S module.
// From photos of a real one (V1071, OV3660 camera), straightened on its pins: the
// place of the camera, the microSD slot, the card in it, the FPC connector and
// the flash LED. The camera is only taped on the slot: its place varies a little.
// Its camera (option `camera`) is the head of sensors/ov2640-camera, 6.3 high.
// Estimated: the height of the slot (1.9): measure it before a tight fit.
// Origin: centre of the PCB, on what the board stands on (its pins, or the
// module when it has none); the 5V row at +z, the 3V3 row at -z.
import { MAT, PITCH, box, rbox, cyl, led, anchor, textPlane } from '../../common.js';
import { cameraHead } from '../../sensors/ov2640-camera/model.js';
import * as THREE from 'three';

export const ROWS = [
  { z: 11.43, pins: ['5V', 'GND', 'IO12', 'IO13', 'IO15', 'IO14', 'IO2', 'IO4'] },
  { z: -11.43, pins: ['3V3', 'IO16', 'IO0', 'GND_2', 'VCC', 'U0R', 'U0T', 'GND_3'] },
];
const T = 1.2; // PCB thickness
const MODULE = 3.3; // the ESP32-S module, under the board
const X0 = -15.65; // first pin of the rows
const PIN = 6; // pin length out of the plastic
const PLASTIC = 2.5;
const SLOT = 1.9; // microSD slot
const CAM = -11.9; // centre of the lens

export function build({ header = 'down', camera = 'on', card = 'none' } = {}) {
  const g = new THREE.Group();
  const pcb = header === 'down' ? PLASTIC + PIN : MODULE, top = pcb + T; // PCB bottom and top
  const over = (w, h, d, mat, x, z, y = top) => { const m = box(w, h, d, mat, x, y + h / 2, z); g.add(m); return m; };
  const under = (w, h, d, mat, x, z, y = pcb) => { const m = box(w, h, d, mat, x, y - h / 2, z); g.add(m); return m; };
  g.add(rbox(40.5, T, 27, 0.6, MAT.pcbBlack, 0, pcb + T / 2, 0));

  // the camera side
  over(14.6, SLOT, 14.8, MAT.silver, -13.1, 0.3); // microSD slot, the card comes in from -X
  if (card === 'in') over(4, 0.7, 11, MAT.plastic, -21.45, -0.7, top + 0.6); // what sticks out of the card
  if (camera === 'on') {
    const head = cameraHead();
    head.position.set(CAM, top + SLOT, 0);
    g.add(head);
    over(10.2, 0.2, 6.6, MAT.kapton, -2.5, 0, top + SLOT); // its flat cable, over the slot
  }
  over(5.2, 2, 16.9, MAT.white, 4.9, -0.4); // FPC connector
  const flash = over(3.2, 0.9, 3.2, led(0xfff4d8), 9.1, -11.7);
  const name = textPlane(['ESP32-CAM'], 12, 2.6, { size: 2 });
  name.position.set(15.5, top + 0.02, 0);
  name.rotation.z = Math.PI / 2;
  g.add(name);

  // the module side
  under(25.5, 0.8, 18, MAT.pcbBlack, 7.5, 0); // ESP32-S: its PCB, then its shield
  under(17.6, MODULE - 0.8, 16, MAT.silver, 4.15, 0, pcb - 0.8);
  under(3.5, 1.6, 6.5, MAT.chip, -16.1, 1.3); // 3.3 V regulator
  under(4, 1.6, 5, MAT.chip, -15.8, -6.6); // PSRAM
  under(3.5, 1.9, 2.8, MAT.kapton, -11, 7.8); // tantalum capacitor
  under(3.6, 1.9, 3.6, MAT.silver, -17.6, 8.2); // reset button

  const anchors = {};
  for (const { z, pins } of ROWS) {
    if (header === 'down') g.add(box(8 * PITCH, PLASTIC, PITCH, MAT.plastic, X0 + 3.5 * PITCH, PIN + PLASTIC / 2, z));
    pins.forEach((pin, k) => {
      const x = X0 + k * PITCH;
      if (header === 'down') {
        g.add(box(0.64, top + 0.8, 0.64, MAT.gold, x, (top + 0.8) / 2, z));
        // male pins: whatever the cable, its end on this board is a Dupont plug
        anchors[pin] = { ...anchor(x, PIN, z, 0, -1, 0), housing: true };
      } else {
        g.add(cyl(0.85, T + 0.04, MAT.gold, x, pcb + T / 2, z, 16));
        g.add(cyl(0.5, T + 0.08, MAT.hole, x, pcb + T / 2, z, 12));
        anchors[pin] = { ...anchor(x, top, z, 0, 1, 0), housing: false };
      }
      const t = textPlane([pin.replace(/_\d+$/, '')], 2.4, 1.2, { size: 0.85 });
      t.position.set(x, top + 0.02, z - Math.sign(z) * 1.75);
      g.add(t);
    });
  }
  // bare, it stands on its module; with its pins, on their tips (see part.json)
  return { group: g, anchors, flash, seatMm: [header === 'down' ? PIN : pcb, top], flushMm: pcb - MODULE };
}
