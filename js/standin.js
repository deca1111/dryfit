// The model of a stand-in (js/standin-plan.js), and the stand-ins of a project
// in the parts library: once there, they are parts like the others.
import { THREE, MAT, std, box, cyl, anchor, textPlane } from '../parts/common.js';
import { metaOf, pinsOf, isOwn, PITCH } from './standin-plan.js';

const BODY = std(0x59606b, { roughness: 0.75 }), PCB = std(0x39424f, { roughness: 0.5 });

export function buildStandin(def) {
  const g = new THREE.Group(), anchors = {}, [W, D, H] = def.size, { front, back, zFront, zBack } = pinsOf(def);
  const pins = [...front.map(([p, x]) => [p, x, zFront]), ...back.map(([p, x]) => [p, x, zBack])];
  if (!pins.length) g.add(box(W, H, D, BODY, 0, H / 2, 0));
  else {
    g.add(box(W, 1.6, D, PCB, 0, 0.8, 0));
    // the components: everything between the rows of pins, up to its height
    const z0 = back.length ? zBack + PITCH / 2 + 0.3 : -D / 2 + 0.5, z1 = front.length ? zFront - PITCH / 2 - 0.3 : D / 2 - 0.5;
    if (H > 1.7 && z1 - z0 > 0.8) g.add(box(Math.max(1, W - 1), H - 1.6, z1 - z0, BODY, 0, 1.6 + (H - 1.6) / 2, (z0 + z1) / 2));
    for (const [p, x, z] of pins) {
      g.add(cyl(0.75, 1.64, MAT.gold, x, 0.8, z, 16));
      anchors[p] = { ...anchor(x, 1.6, z, 0, 1, 0), housing: false };
    }
  }
  const size = Math.min(2.6, (W - 1) / Math.max(4, def.name.length) * 1.7, D * 0.4);
  if (size > 0.7) {
    const t = textPlane([def.name], W - 0.6, size * 1.6, { size, color: '#e9ecf0' });
    t.position.set(0, H + 0.03, pins.length && !back.length ? -1.2 : 0); // the row of pins is not under it
    g.add(t);
  }
  return { group: g, anchors };
}

// the parts library holds the stand-ins of the open project, as they are now
export function registerStandins(lib, project) {
  for (const id of lib.ids.filter(isOwn)) { lib.ids.splice(lib.ids.indexOf(id), 1); delete lib.parts[id]; }
  for (const [id, def] of Object.entries(project.library || {})) {
    lib.parts[id] = { id, meta: metaOf(id, def), mod: { build: () => buildStandin(def) } };
    lib.ids.push(id);
  }
}
