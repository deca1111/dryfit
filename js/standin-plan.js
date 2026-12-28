// A stand-in: a part that is not in the library, made from its name, its size
// and its pin names. It is a plain block with its pins in place: enough to
// connect it, route its cables and see whether it fits, until someone models
// the real one (CONTRIBUTING.md). It belongs to the project: dryfit.json holds
//
//   library: { 'own/mpu6050': { name, size: [W, D, H] mm, pins: ['VCC', …], pins2: […], grid, sound } }
//
//   pins   along the front edge, left to right, 2.54 mm apart; pins2 along the back
//   grid   true: its pins fit the holes of a perfboard
//   sound  the noise it makes in the simulation (js/sounds.js)
//
// Pure logic, no scene (tests/standin.test.mjs); the model is in js/standin.js.
import { tr } from './i18n.js';
import { readSound } from './sounds.js';
export const PITCH = 2.54;
const EDGE = 1.6; // mm from a row of pins to the edge of the part

const slug = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
export const isOwn = (id) => /^own\//.test(id || '');
export function ownId(name, taken = {}) {
  const base = `own/${slug(name) || 'part'}`;
  let id = base, n = 2;
  while (taken[id]) id = `${base}-${n++}`;
  return id;
}

// "GND, VCC SDA" → ['GND', 'VCC', 'SDA']; a name given twice gets a number
export function pinNames(text) {
  const seen = {};
  return (Array.isArray(text) ? text : String(text || '').split(/[\s,;]+/)).map((p) => String(p).trim().replace(/\./g, '_')).filter(Boolean)
    .map((p) => { seen[p] = (seen[p] || 0) + 1; return seen[p] > 1 ? `${p}_${seen[p]}` : p; });
}

// what a pin does, from its usual name
export function roleOf(pin) {
  const p = pin.toUpperCase().replace(/_\d+$/, '');
  if (/^(GND|VSS|G|0V)$/.test(p)) return 'ground';
  if (/^(B|BAT|BATT|VBAT)\+$|^VBAT$|^BAT$|^\+$/.test(p)) return 'battery+';
  if (/^(B|BAT|BATT|VBAT)-$|^-$/.test(p)) return 'battery-';
  if (/^(V?OUT\+|VOUT)$/.test(p)) return 'power-out';
  if (/^(VCC|VDD|VIN|VUSB|V\+|VM|VS|\d+V\d*|\d+_\dV|3V3|VCC_?\d*|VDD_?\w*)$/.test(p)) return 'power';
  if (p === 'SDA') return 'i2c-sda';
  if (p === 'SCL') return 'i2c-scl';
  if (/^(SCK|SCLK|CLK)$/.test(p)) return 'spi-sck';
  if (/^(MOSI|SDI|DI|DIN)$/.test(p)) return 'spi-mosi';
  if (/^(MISO|SDO|DO|DOUT)$/.test(p)) return 'spi-miso';
  if (/^(CS|SS|NCS|CSN|CSB)$/.test(p)) return 'spi-cs';
  return 'gpio';
}

// what is wrong with it, in words, or null; the def tidied up
export function checkStandin({ name, size, pins, pins2, grid, sound } = {}) {
  const def = { name: String(name || '').trim(), size: (size || []).map(Number), pins: pinNames(pins) };
  const back = pinNames(pins2).map((p) => (def.pins.includes(p) ? `${p}_2` : p));
  if (back.length) def.pins2 = back;
  if (def.pins.length + back.length && grid !== false) def.grid = true;
  const heard = readSound(sound);
  if (heard.sound) def.sound = sound;
  const [W, D, H] = def.size, most = Math.max(def.pins.length, back.length);
  const r1 = (v) => Math.round(v * 10) / 10;
  if (!def.name) return { def, error: tr('It needs a name.') };
  if (def.size.length !== 3 || def.size.some((v) => !(v > 0 && v <= 400))) return { def, error: tr('Its width, depth and height are in mm, up to 400.') };
  if (new Set([...def.pins, ...back]).size !== def.pins.length + back.length) return { def, error: tr('Two pins have the same name.') };
  if (most * PITCH > W + 0.6) return { def, error: tr('{most} pins in a row, 2.54 mm apart, take {r1} mm: it is {r12} mm wide.', { most, r1: r1(most * PITCH), r12: r1(W) }) };
  if (back.length && D < PITCH + 2 * EDGE - 0.4) return { def, error: tr('Two rows of pins need a depth of at least {r1} mm.', { r1: r1(PITCH + 2 * EDGE - 0.4) }) };
  if (H < 1.6) return { def, error: tr('It is at least 1.6 mm high: the thickness of a circuit board.') };
  if (heard.error) return { def, error: heard.error };
  return { def, error: null };
}

// where the pins are: { front: [[pin, x], …], back, zFront, zBack } in mm from the centre
export function pinsOf(def) {
  const D = def.size[1], back = def.pins2 || [], n = Math.max(def.pins.length, back.length);
  // the longer row is centred; the other one stays on its grid
  const row = (list) => list.map((p, k) => [p, (k + Math.floor((n - list.length) / 2) - (n - 1) / 2) * PITCH]);
  let zFront = D / 2 - EDGE, zBack = -zFront;
  if (back.length) { // on the grid: a whole number of holes between the two rows
    const n = Math.max(1, Math.floor((D - 2 * EDGE + 0.4) / PITCH));
    zFront = (n * PITCH) / 2;
    zBack = -zFront;
  }
  return { front: row(def.pins), back: row(back), zFront, zBack };
}

// its part.json
export function metaOf(id, def) {
  const { front, back, zFront, zBack } = pinsOf(def), all = [...front, ...back];
  const [W, D] = def.size;
  const meta = {
    id, name: def.name, category: 'own', standin: true, tags: ['stand-in'],
    description: tr('A stand-in: a block of the right size with its pins, until the real part is modelled.'),
    pins: Object.fromEntries(all.map(([p]) => [p, { role: roleOf(p) }])),
    ...(def.sound ? { sound: def.sound } : {}),
  };
  if (!def.grid || !all.length) return meta;
  // its holes: those its body covers around the longest row
  const n = Math.max(front.length, back.length), side = Math.max(0, Math.floor(((W - (n - 1) * PITCH) / 2) / PITCH));
  const zf = front.length ? zFront : zBack, behind = front.length ? Math.floor((zf + D / 2) / PITCH) : 0;
  const between = back.length && front.length ? Math.round((zFront - zBack) / PITCH) : 0;
  const top = front.length ? behind : 0, last = front.length ? top : Math.floor((D / 2 - zBack) / PITCH); // the row of the front pins; the last row
  const at = (list, j) => ({ at: [side + Math.floor((n - list.length) / 2), j], dir: 'x', pins: list.map(([p]) => p) });
  const rows = [];
  if (front.length) rows.push(at(front, top));
  if (back.length) rows.push(at(back, front.length ? top - between : 0));
  meta.footprint = {
    size: [n + 2 * side, last + 1], rows,
    body: { at: [side + (n - 1) / 2, front.length ? top : 0], offsetMm: [0, -zf], seatMm: [0, 1.6] },
  };
  return meta;
}
