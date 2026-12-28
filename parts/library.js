// The parts library: loads every part listed in parts/index.json.
//
//   const lib = await loadLibrary();
//   const built = lib.build('sensors/aht20-bmp280');   // { group, anchors, ... }
//   lib.meta('sensors/aht20-bmp280').pins              // from its part.json
//
// A part is a folder parts/<category>/<name>/ with:
//   part.json   metadata: name, category, tags, pins, license, references
//   model.js    export function build(params, lib) → { group, anchors, ... }
//               anchors are keyed by pin name (see part.json)
//   behavior.js optional ("behavior": true in part.json): the part's physics in
//               the simulation, export function create(ctx) (see js/sim.js);
//               loaded by lib.loadBehaviors(), only in the workspace
import { tr, lang } from '../js/i18n.js';

const BASE = new URL('./', import.meta.url);

// the texts of a part.json, in the language of the page; what identifies
// something (ids, pins, values, tags) is left as it is
function translated(m) {
  if (lang === 'en') return m;
  const f = m.footprint;
  return {
    ...m, name: tr(m.name), english: m.name, // the search finds it by both
    ...Object.fromEntries(['description', 'offGrid', 'through'].filter((k) => typeof m[k] === 'string').map((k) => [k, tr(m[k])])),
    ...(m.options ? { options: Object.fromEntries(Object.entries(m.options).map(([k, o]) => [k, {
      ...o, ...(o.help ? { help: tr(o.help) } : {}), ...(o.labels ? { labels: Object.fromEntries(Object.entries(o.labels).map(([v, x]) => [v, tr(x)])) } : {}),
    }])) } : {}),
    ...(m.item?.name ? { item: { ...m.item, name: tr(m.item.name) } } : {}),
    ...(f ? { footprint: { ...f, ...(f.note ? { note: tr(f.note) } : {}), ...(f.faces ? { faces: f.faces.map(([v, x]) => [v, tr(x)]) } : {}) } } : {}),
  };
}

export async function loadLibrary() {
  const ids = await (await fetch(new URL('index.json', BASE), { cache: 'no-store' })).json();
  const parts = {};
  await Promise.all(ids.map(async (id) => {
    const [meta, mod] = await Promise.all([
      fetch(new URL(`${id}/part.json`, BASE), { cache: 'no-store' }).then((r) => {
        if (!r.ok) throw new Error(`part ${id}: part.json not found`);
        return r.json();
      }).then(translated),
      import(new URL(`${id}/model.js`, BASE).href),
    ]);
    parts[id] = { id, meta, mod };
  }));
  const need = (id) => {
    if (!parts[id]) throw new Error(`unknown part: ${id} (library: ${ids.join(', ')})`);
    return parts[id];
  };
  const lib = {
    ids,
    parts,
    meta: (id) => need(id).meta,
    module: (id) => need(id).mod,
    build: (id, params = {}) => need(id).mod.build(params, lib),
    behaviors: {},
    // import the behaviour modules once; lib.behavior(id) is then synchronous
    async loadBehaviors() {
      await Promise.all(ids.filter((id) => parts[id].meta.behavior).map(async (id) => {
        lib.behaviors[id] = await import(new URL(`${id}/behavior.js`, BASE).href);
      }));
    },
    behavior: (id) => lib.behaviors[id] || null,
  };
  return lib;
}
