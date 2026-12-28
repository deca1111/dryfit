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
//   await store.listScripts()             the .js files of enclosures/
//   await store.recent() → [{path, name}]
//   await openProject(path) · createProject(path, name, description) · saveProjectAs(project, to, name) → {path, name}
//   await writeVariantIn(project, cfg)    a variant into another project (save as)
//   await getSession() → {root, current, recent, examples, home} or null (static server)
//   await pickFolder(title, initial) → path, null if cancelled; throws when no dialog
//   await saveThumb(partId, dataUrl)      parts/<id>/thumb.png
//
// Served by a plain static server (no dryfit.py), the app still opens the
// project given by ?project= (a folder below the site)
// read-only: saving falls back to the browser and to exported files.

import { tr, mark } from './i18n.js';

// what dryfit.py answers when it refuses, in the language of the page: some of
// its sentences end with a folder
const REFUSALS = [mark('the folder is not empty: '), mark('not a dryfit project: no dryfit.json in '), mark('no folder dialog available (tkinter): '),
  mark('no project given'), mark('not a dryfit project'), mark('outside the project'), mark('not a dryfit variant'), mark('not found'), mark('bad request')];
function said(error) {
  const start = REFUSALS.find((x) => error?.startsWith(x));
  return start ? tr(start) + error.slice(start.length) : error;
}

async function get(url) {
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(said((await r.json().catch(() => ({}))).error) || `${url}: ${r.status}`);
  return r.json();
}
async function send(url, body, method = 'POST') {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(said(data.error) || `${url}: ${r.status}`);
  return data;
}

export const openProject = (path) => send('api/open', { path });
export const createProject = (path, name, description = '') => send('api/new', { path, name, description });
export const saveProjectAs = (project, to, name) => send('api/saveas', { project, to, name });
export const writeVariantIn = async (project, cfg) => (await send('api/configs', { project, config: cfg })).file;
export const getSession = () => get('api/session').catch(() => null);
export const pickFolder = async (title, initial) => (await send('api/pick', { title, initial })).path;
export const saveThumb = (id, png) => send('api/thumb', { id, png }, 'PUT');
// the folder of a new project: <location>/<name as a folder name>
export function projectFolder(location, name) {
  const sep = location.includes('\\') ? '\\' : '/';
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase();
  return `${location.replace(/[\\/]+$/, '')}${sep}${slug || 'project'}`;
}

// null when there is no project to open (no ?project= and dryfit.py started
// without a folder): the page goes to the home screen
export async function openStorage(requested) {
  const session = await getSession();
  if (!session) return staticStorage(requested);
  if (!requested && !session.current) return null;
  const { path, name } = await openProject(requested || session.current);
  const file = (rel) => `api/file?project=${encodeURIComponent(path)}&path=${encodeURIComponent(rel)}`;
  // project folders named before step 4 were relative to the app; scenes with
  // no project at all are from before projects existed: they match none
  const abs = (d) => {
    if (!d) return null;
    if (/^([A-Za-z]:[\\/]|\/)/.test(d)) return d.replace(/[\\/]+$/, '');
    const sep = session.root.includes('\\') ? '\\' : '/';
    return `${session.root}${sep}${d.replace(/[\\/]+$/, '').replace(/[\\/]/g, sep)}`;
  };
  return {
    server: true, path, name, session,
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
    listScripts: () => get(`api/scripts?project=${encodeURIComponent(path)}`),
    recent: async () => (await get('api/session')).recent,
  };
}

function staticStorage(requested) {
  if (!requested) return null; // no project named: the home screen
  const dir = `${requested.replace(/^\/+|\/+$/g, '')}/`;
  const nope = () => Promise.reject(new Error(tr('read-only: start the app with python dryfit.py')));
  return {
    server: false, path: dir, name: dir, session: null,
    sameProject: (d) => !!d && `${d.replace(/^\/+|\/+$/g, '')}/` === dir,
    readProject: () => get(`${dir}dryfit.json`),
    writeProject: nope,
    listVariants: () => get(`${dir}variants/index.json`).catch(() => []),
    readVariant: (f) => get(`${dir}variants/${f}`),
    writeVariant: nope,
    readText: async (rel) => {
      const r = await fetch(`${dir}${rel}`, { cache: 'no-store' });
      return r.ok ? r.text() : null;
    },
    listScripts: async () => [],
    recent: async () => [],
  };
}
