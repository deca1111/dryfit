// WeAct 2.9" e-paper module, face up, on 6 mm bench standoffs (option mount).
// params.texture: the canvas texture shown on the active area (the e-paper
// simulation draws into it); a blank panel when missing.
// Board, holes, panel, connector and pads from the drawing of the maker (see
// part.json). Estimated: the heights of the connector and of its plug.
import { MAT, std, mesh, box, rbox, cyl, anchor } from '../../common.js';
import * as THREE from 'three';

// order of the 8 wires of the side-entry connector, from +z to -z (the drawing
// shows the back of the board: BUSY at the top there is at +z here)
export const PINS = ['BUSY', 'RES', 'D/C', 'CS', 'SCL', 'SDA', 'GND', 'VCC'];

export function build({ texture } = {}) {
  const g = new THREE.Group();
  const H0 = 6;
  const W = 91.8, D = 37.5;
  g.add(rbox(W, 1.2, D, 0.8, MAT.pcbBlack, 0, H0 + 0.6, 0));
  const standoffs = []; // only for the bench: in a case, the module is screwed by its corner holes
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * (W / 2 - 2.8), z = sz * (D / 2 - 2.8);
    const so = mesh(new THREE.CylinderGeometry(1.9, 1.9, H0, 6), MAT.brass, x, H0 / 2, z);
    standoffs.push(so);
    g.add(so);
    g.add(cyl(2.1, 1.0, MAT.silver, x, H0 + 1.7, z, 16));
  }
  g.add(rbox(79, 1.0, 36.7, 0.5, MAT.glass, 0, H0 + 1.2 + 0.5, 0)); // panel stops before the 2 × 4 pads
  const active = new THREE.Mesh(
    new THREE.PlaneGeometry(66.9, 29.1),
    texture
      ? new THREE.MeshStandardMaterial({ map: texture, roughness: 0.9, emissive: 0xffffff, emissiveMap: texture, emissiveIntensity: 0.28 })
      : new THREE.MeshStandardMaterial({ color: 0xe9e7df, roughness: 0.9 })
  );
  active.rotation.x = -Math.PI / 2;
  active.position.set(-3.5, H0 + 2.21, 0);
  active.receiveShadow = true;
  // paper, not a screen: it goes dark with the room (js/room-light.js)
  if (texture) active.onBeforeRender = (_, scene) => { active.material.emissiveIntensity = 0.28 * (scene.userData.light ?? 1); };
  g.add(active);
  g.add(box(3, 0.25, 15, MAT.kapton, 41, H0 + 1.35, 0)); // flex tail of the panel
  // back side, at the end opposite the panel flex (as on the real module):
  // 8-pin side-entry connector (1.25 mm pitch) whose wires leave flat along the
  // back toward the middle, and the 2 × 4 through-hole pads (2.54 mm) at the very end
  const x0 = -W / 2, white = std(0xf2efe6, { roughness: 0.6 });
  g.add(box(5, 4.5, 14, white, x0 + 21.5, H0 - 2.25, 0)); // connector body
  g.add(box(6, 3.6, 11.5, white, x0 + 27, H0 - 2.1, 0)); // plug, wires out toward +x
  const anchors = {};
  PINS.forEach((pin, k) => { anchors[pin] = { ...anchor(x0 + 30, H0 - 2.1, (3.5 - k) * 1.25, 1, 0, 0), housing: false }; });
  for (let c = 0; c < 2; c++) for (let r = 0; r < 4; r++) {
    g.add(cyl(0.85, 1.3, MAT.tin, x0 + 1.93 + c * 2.54, H0 + 0.6, (r - 1.5) * 2.54, 12));
  }
  // options a variant can set on this part: mount 'standoffs' (bench, default)
  // or 'screws' (screwed by its corner holes in a case: no standoffs)
  const options = { mount: (v) => standoffs.forEach((m) => { m.visible = v !== 'screws'; }) };
  return { group: g, anchors, standoffs, options };
}
