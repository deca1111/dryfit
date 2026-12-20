// Storage: everything the app reads or writes in a project goes through here,
// so the backend can change (dryfit.py today; a desktop shell or the browser's
// File System Access API later) without touching the engine.
//
//   const store = await openStorage(new URLSearchParams(location.search).get('project'));
//   store.path, store.name                the open project (absolute folder)
//   await store.readProject()             dryfit.json
//   await store.writeProject(data)
//   await store.listVariants()            variants/index.json ([] when missing)
//   await store.readVariant(file) · await store.writeVariant(cfg) → file name
//   await store.readText('enclosures/compact-cube.js')   null when missing
//   await store.recent() → [{path, name}]
//   await openProject(path) · createProject(path, name) · saveProjectAs(project, to, name) → {path, name}
//   await writeVariantIn(project, cfg)    a variant into another project (save as)
//
// Served by a plain static server (no dryfit.py), the app still opens the
// project given by ?project= (a folder below the site, default the inkstation)
// read-only: saving falls back to the browser and to exported files.

async function get(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `${url}: ${r.status}`);
  return r.json();
}
async function send(url, body, method = 'POST') {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || `${url}: ${r.status}`);
  return data;
}

export const openProject = (path) => send('api/open', { path });
export const createProject = (path, name) => send('api/new', { path, name });
export const saveProjectAs = (project, to, name) => send('api/saveas', { project, to, name });
export const writeVariantIn = async (project, cfg) => (await send('api/configs', { project, config: cfg })).file;

export async function openStorage(requested) {
  let session;
  try { session = await get('api/session'); } catch { return staticStorage(requested); }
  const { path, name } = await openProject(requested || session.current);
  const file = (rel) => `api/file?project=${encodeURIComponent(path)}&path=${encodeURIComponent(rel)}`;
  // project folders named before step 4 were relative to the app ('projects/inkstation/')
  const abs = (d) => {
    if (!d) return session.default;
    if (/^([A-Za-z]:[\\/]|\/)/.test(d)) return d.replace(/[\\/]+$/, '');
    const sep = session.root.includes('\\') ? '\\' : '/';
    return `${session.root}${sep}${d.replace(/[\\/]+$/, '').replace(/[\\/]/g, sep)}`;
  };
  return {
    server: true, path, name, session,
    isDefault: path === session.default,
    sameProject: (d) => abs(d) === path,
    readProject: () => get(file('dryfit.json')),
    writeProject: (data) => send('api/project', { project: path, data }, 'PUT'),
    listVariants: () => get(file('variants/index.json')).catch(() => []),
    readVariant: (f) => get(file(`variants/${f}`)),
    writeVariant: (cfg) => writeVariantIn(path, cfg),
    readText: async (rel) => {
      const r = await fetch(`${file(rel)}&optional=1`, { cache: 'no-store' });
      return r.ok && r.status !== 204 ? r.text() : null;
    },
    recent: async () => (await get('api/session')).recent,
  };
}

function staticStorage(requested) {
  const dir = `${(requested || 'projects/inkstation').replace(/^\/+|\/+$/g, '')}/`;
  const nope = () => Promise.reject(new Error('read-only: start the app with python dryfit.py'));
  return {
    server: false, path: dir, name: dir, session: null,
    isDefault: dir === 'projects/inkstation/',
    sameProject: (d) => (d || 'projects/inkstation/') === dir,
    readProject: () => get(`${dir}dryfit.json`),
    writeProject: nope,
    listVariants: () => get(`${dir}variants/index.json`).catch(() => []),
    readVariant: (f) => get(`${dir}variants/${f}`),
    writeVariant: nope,
    readText: async (rel) => {
      const r = await fetch(`${dir}${rel}`, { cache: 'no-store' });
      return r.ok ? r.text() : null;
    },
    recent: async () => [],
  };
}
