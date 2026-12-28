// Project and variant formats, and the migration of the old inkstation configs.
// See docs/ARCHITECTURE.md ("A project on disk").
//
// A variant (variants/<name>.json) is a whole save: the circuit, and how it is arranged:
//   { format: 'dryfit-variant', version: 1, name, savedAt,
//     circuit?: { parts, wires, sheet?, library? },   (as in dryfit.json; missing in the variants
//               saved before: they are arranged with the parts the project has)
//     board?: { cols, rows, mm?, standoff?: {len, side},   (the project's perfboard, if any)
//               items: { <item>: { at: [col, row], rot?, mount?|conn? } },
//               runs?: [[end, end], …] },   (wires under the board drawn by hand)
//     parts:  { <id>: { p: [x, y, z], r: [rx, ry, rz] (degrees), ...options } },
//     shapes: [ { id, type, name, dims, p, r (degrees), wall?, profile?, color, opacity, ... } ],
//     enclosure?: { script, args } }
import { tr } from './i18n.js';

export const PROJECT_FORMAT = 'dryfit-project';
export const VARIANT_FORMAT = 'dryfit-variant';
const LEGACY_FORMAT = 'inkstation-sim';

const clone = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));

// ---- the circuit: what dryfit.json says of the parts, the board, the connections
// and the blueprint. dryfit.json holds the one on the bench, a variant its own.
// Of the stand-ins (library), only those it uses.
export function circuitOf(project) {
  const parts = clone(project.parts || {});
  const used = new Set(Object.values(parts).flatMap((p) => [p.part, ...Object.values(p.items || {}).map((it) => it.part)]));
  const library = Object.entries(project.library || {}).filter(([id]) => used.has(id));
  return {
    parts, wires: clone(project.wires || []),
    ...(project.sheet ? { sheet: clone(project.sheet) } : {}),
    ...(library.length ? { library: clone(Object.fromEntries(library)) } : {}),
  };
}
// the project with that circuit; its name, its other stand-ins… stay
export function withCircuit(project, circuit) {
  const next = { ...clone(project), parts: clone(circuit.parts || {}), wires: clone(circuit.wires || []) };
  if (circuit.sheet) next.sheet = clone(circuit.sheet); else delete next.sheet;
  if (circuit.library) next.library = { ...next.library, ...clone(circuit.library) };
  return next;
}
const sorted = (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
export const sameCircuit = (a, b) => JSON.stringify(circuitOf(a), sorted) === JSON.stringify(circuitOf(b), sorted);

const DEG = 180 / Math.PI;
export const toDeg = (r = [0, 0, 0]) => r.map((a) => Math.round(a * DEG * 1e6) / 1e6 + 0); // + 0: no -0
export const toRad = (r = [0, 0, 0]) => r.map((a) => a / DEG);

// The old inkstation configs kept one mount option per item at the top of the
// board layout; these are the items and the option each one read.
const LEGACY_OPTIONS = { espMount: ['esp', 'mount'], screenConn: ['screen', 'conn'], sensorConn: ['sensor', 'conn'] };

// Apply a change to a board: new-style keys (cols, rows, mm, standoff, items)
// and, for old scripts and configs, the legacy ones (blocks, espMount,
// screenConn, sensorConn). screenMount is an option of the screen, not of the
// board: it is returned apart. → { board, screenMount }
export function patchBoard(board, patch = {}) {
  const b = clone(board || { cols: 20, rows: 12, items: {} });
  b.items ||= {};
  for (const k of ['cols', 'rows', 'mm', 'pcb']) if (patch[k] !== undefined) b[k] = clone(patch[k]);
  if (patch.mm === null) delete b.mm;
  if (patch.runs !== undefined) { if (patch.runs?.length) b.runs = clone(patch.runs); else delete b.runs; }
  if (patch.standoff) b.standoff = { len: 6, side: 'under', ...(b.standoff || {}), ...patch.standoff };
  for (const [id, at] of Object.entries(patch.blocks || {})) b.items[id] = { ...(b.items[id] || {}), at: [...at] };
  for (const [key, [id, opt]] of Object.entries(LEGACY_OPTIONS)) {
    if (patch[key] !== undefined) b.items[id] = { ...(b.items[id] || {}), [opt]: patch[key] };
  }
  for (const [id, it] of Object.entries(patch.items || {})) b.items[id] = { ...(b.items[id] || {}), ...clone(it) };
  return { board: b, screenMount: patch.screenMount };
}

// An old board layout → the variant board (and the screen mount it carried).
export function migrateBoard(old) {
  if (!old) return { board: null, screenMount: undefined };
  if (old.items && !old.blocks) return { board: clone(old), screenMount: undefined };
  const { board: b } = patchBoard({ cols: old.cols, rows: old.rows, items: {} }, {
    mm: old.mm, standoff: old.standoff, blocks: old.blocks,
    espMount: old.espMount, screenConn: old.screenConn, sensorConn: old.sensorConn,
  });
  if (old.mm === undefined) delete b.mm;
  if (old.standoff === undefined) delete b.standoff;
  return { board: b, screenMount: old.screenMount };
}

// Any saved scene (variant, or old inkstation config) → a variant.
export function migrateConfig(cfg) {
  if (!cfg || typeof cfg !== 'object') throw new Error(tr('not a dryfit file'));
  if (cfg.format === VARIANT_FORMAT) {
    if (cfg.board && !cfg.board.items) throw new Error(tr('variant board without items'));
    if (cfg.circuit && (typeof cfg.circuit.parts !== 'object' || !cfg.circuit.parts)) throw new Error(tr('variant circuit without parts'));
    return cfg;
  }
  if (cfg.format !== LEGACY_FORMAT || !cfg.board?.blocks) throw new Error(tr('not a dryfit file'));
  const { board, screenMount } = migrateBoard(cfg.board);
  const parts = {};
  for (const [id, v] of Object.entries(cfg.layout || {})) {
    parts[id] = v.p ? { p: [...v.p], r: toDeg(v.r) } : { p: [v.x, v.y ?? 0, v.z], r: toDeg([0, v.ry || 0, 0]) };
  }
  if (screenMount && screenMount !== 'standoffs') parts.screen = { ...(parts.screen || {}), mount: screenMount };
  const shapes = (cfg.shapes || []).map((s) => ({ ...clone(s), r: toDeg(s.r) }));
  const out = { format: VARIANT_FORMAT, version: 1, name: cfg.name, savedAt: cfg.savedAt, board, parts, shapes };
  if (out.savedAt === undefined) delete out.savedAt;
  return out;
}
