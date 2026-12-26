// The clip-on contact block of 22 mm panel controls (emergency stop, key switch): a
// helper for their models, not a part. Screws on its underside, wires in at both ends.
import { MAT, std, box, cyl, anchor } from '../common.js';

export const BLOCK = { L: 39, W: 11, H: 20 };
export const NC = std(0x7d3f31, { roughness: 0.6 }), NO = std(0x33383b, { roughness: 0.6 });
const PLUNGER = { nc: std(0xb5301a), no: std(0x1c6b48) };

// along x, standing on y = 0, centred on z; pins: the names of its two screws, x- then x+
export function contactBlock(g, anchors, kind, z, pins = []) {
  const { L, W, H } = BLOCK, body = kind === 'nc' ? NC : NO;
  g.add(box(L, H - 1.5, W, body, 0, 1.5 + (H - 1.5) / 2, z));
  for (const s of [-1, 1]) g.add(box(6, 1.5, W, body, s * (L / 2 - 3), 0.75, z)); // the ends stand proud
  g.add(box(5, 0.8, 7, PLUNGER[kind], 0, 1.1, z));
  [-1, 1].forEach((s, i) => {
    g.add(cyl(3.6, 0.3, MAT.hole, s * 11.5, 1.4, z, 20), cyl(2.7, 0.6, MAT.silver, s * 11.5, 1.1, z, 20));
    g.add(box(2.4, 0.3, 0.6, MAT.hole, s * 11.5, 0.75, z));
    if (!pins[i]) return;
    g.add(box(0.4, 4, 4, MAT.hole, s * (L / 2 + 0.05), 7, z));
    anchors[pins[i]] = { ...anchor(s * (L / 2 + 0.3), 7, z, s, 0, 0), housing: false };
  });
}
