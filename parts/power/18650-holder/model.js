// Single 18650 holder, black plastic, along X: a spring (−) at one end, a domed
// contact (+) at the other, a wire out of the foot of each end. Option `cell`: empty
// (default) or one of the cells of power/18650-cell, put in the holder.
// Measured on two photos of the real one (from above and from the side) on a cutting
// mat with a 10 mm grid, perspective corrected: within about 0.5 mm.
import { MAT, mesh, box, cyl, textPlane, anchor } from '../../common.js';
import * as THREE from 'three';

const L = 75.5, W = 20.3; // over the two end plates
const END = 1.7, H = 19.6; // the end plates: thickness, height
const BODY = 20, WALL = 11.2, LIP = 17.5; // the trough: width, its low walls, its four tongues
const AXIS = 10.4, BORE = 9.35; // the cell in it
const PLUS = L / 2 - 3.2; // tip of the domed contact
const SPRING = 12; // the spring at rest, from its end plate

class Helix extends THREE.Curve {
  constructor(r, len, turns) { super(); this.r = r; this.len = len; this.turns = turns; }
  getPoint(t, target = new THREE.Vector3()) {
    const a = t * this.turns * Math.PI * 2;
    return target.set(t * this.len, Math.cos(a) * this.r, Math.sin(a) * this.r);
  }
}
// a section (z, y), drawn out along X between two points
function along(shape, x0, x1) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, curveSegments: 20 });
  return mesh(geo.rotateY(Math.PI / 2), MAT.holder, x0, 0, 0);
}
const angle = (y) => Math.asin((y - AXIS) / BORE);

export function build({ cell = 'none' } = {}, lib) {
  const g = new THREE.Group();
  const inner = L / 2 - END;
  // the trough: flat outside, round inside
  const trough = new THREE.Shape();
  trough.moveTo(-BODY / 2, 0).lineTo(BODY / 2, 0).lineTo(BODY / 2, WALL);
  trough.absarc(0, AXIS, BORE, angle(WALL), Math.PI - angle(WALL), true);
  trough.lineTo(-BODY / 2, WALL);
  g.add(along(trough, -inner, inner));
  // four tongues close over the cell; the gap in the middle is for the fingers
  for (const s of [-1, 1]) {
    const a0 = angle(WALL), a1 = angle(LIP), tongue = new THREE.Shape();
    if (s > 0) tongue.absarc(0, AXIS, BORE, a0, a1, false); else tongue.absarc(0, AXIS, BORE, Math.PI - a0, Math.PI - a1, true);
    tongue.lineTo(s * 7.4, LIP).quadraticCurveTo(s * BODY / 2, 16.6, s * BODY / 2, 14).lineTo(s * BODY / 2, WALL);
    for (const x of [-32.2, 8.8]) g.add(along(tongue, x, x + 23.4));
  }
  for (const s of [-1, 1]) {
    const plate = new THREE.Shape(), w = W / 2, r = 3;
    plate.moveTo(-w, 0).lineTo(w, 0).lineTo(w, H - r).quadraticCurveTo(w, H, w - r, H).lineTo(r - w, H).quadraticCurveTo(-w, H, -w, H - r);
    g.add(along(plate, s > 0 ? inner : -L / 2, s > 0 ? L / 2 : -inner));
    g.add(box(2.4, 0.04, 8.6, MAT.hole, s * (inner - 1.4), AXIS - BORE + 0.05, 0)); // slot in the floor, at the foot of the contact
  }
  g.add(cyl(1.35, 0.04, MAT.hole, 0, AXIS - BORE + 0.05, 0)); // the hole for a screw
  const dome = cyl(3.8, PLUS < inner ? inner - PLUS : 0.5, MAT.gold, (inner + PLUS) / 2, AXIS, 0, 32);
  dome.rotation.z = Math.PI / 2;
  g.add(dome);
  let spring = SPRING;
  if (cell !== 'none' && lib) {
    // the + end against the contact: the longer the cell, the more it squeezes the spring
    const c = lib.build('power/18650-cell', { model: cell }), x = PLUS - 1.4 - c.length / 2;
    c.group.position.set(x, AXIS - 9, 0);
    spring = Math.max(0.6, x - c.length / 2 + inner - 0.3);
    g.add(c.group);
  }
  g.add(mesh(new THREE.TubeGeometry(new Helix(4, spring, 6), 144, 0.35, 8, false), MAT.silver, -inner, AXIS, 0));
  for (const [s, txt] of [[1, '+'], [-1, '−']]) {
    const t = textPlane([txt], 5, 5, { size: 4, color: '#77777c' }); // moulded in the floor
    t.position.set(s * 18, AXIS - BORE + 0.06, 0);
    g.add(t);
  }
  const anchors = {
    '+': anchor(L / 2, 3, 5, 1, 0, 0),
    '-': anchor(-L / 2, 3, 5, -1, 0, 0),
  };
  return { group: g, anchors };
}
