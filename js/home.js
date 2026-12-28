// The home screen: new project, open a project, recent projects, examples,
// and the parts library.
import { loadLibrary } from '../parts/library.js';
import { getSession, openProject, createProject, saveThumb } from './storage.js';
import { libraryView, openPartSheet, esc } from './library-ui.js';
import { projectDialog, chooseFolder } from './project-dialog.js';
import { tr } from './i18n.js';

// links from before the home screen: /?project=… opened the workspace
if (new URLSearchParams(location.search).has('project')) location.replace(`workspace.html${location.search}`);

const $ = (id) => document.getElementById(id);
const workspace = (path) => `workspace.html?project=${encodeURIComponent(path)}`;
const session = await getSession(); // null: served by a plain static server

function message(text) {
  $('h-msg').textContent = text;
  $('h-msg').hidden = !text;
}

// ---- the ruler along the top of the mat: a number every 5 cm ----
function drawRuler() {
  const cm = 30, n = Math.ceil(innerWidth / (5 * cm));
  document.querySelector('.ruler').innerHTML = Array.from({ length: n }, (_, i) => `<span style="left:${(i + 1) * 5 * cm}px">${(i + 1) * 5}</span>`).join('');
}
drawRuler();
addEventListener('resize', drawRuler);

// ---- projects ----
const projectItem = (p, about) => `<li><a href="${esc(workspace(p.path))}"><b>${esc(p.name)}</b>${about ? `<span>${esc(about)}</span>` : `<span class="mono" title="${esc(p.path)}">${esc(p.path)}</span>`}</a></li>`;
if (session) {
  $('h-recent').innerHTML = session.recent.length
    ? session.recent.map((p) => projectItem(p)).join('')
    : `<li class="empty">${tr('The projects you open show up here.')}</li>`;
  $('h-examples').innerHTML = session.examples.map((p) => projectItem(p, p.description)).join('');
  $('h-examples-title').hidden = $('h-examples').hidden = !session.examples.length;
} else {
  // a plain static server: nothing can be created or saved
  $('h-new').disabled = $('h-open').disabled = true;
  message(tr('Read-only: this page is served without dryfit.py, so projects cannot be created or saved. Start it with python dryfit.py.'));
  $('h-recent').innerHTML = `<li class="empty">${tr('Start dryfit with python dryfit.py to keep a list of your projects.')}</li>`;
  $('h-examples-title').hidden = $('h-examples').hidden = true;
}

$('h-new').addEventListener('click', async () => {
  message('');
  const made = await projectDialog({
    title: tr('New project'), action: tr('Create project'), location: session.recent[0] && !session.recent[0].path.startsWith(session.root) ? session.recent[0].path.replace(/[\\/][^\\/]+$/, '') : session.home, about: true,
    submit: createProject,
  });
  if (made) location.href = workspace(made.path);
});

$('h-open').addEventListener('click', async () => {
  message('');
  const last = session.recent[0]?.path.replace(/[\\/][^\\/]+$/, '');
  const path = await chooseFolder(tr('Open a dryfit project (a folder with a dryfit.json)'), last || session.home);
  if (!path) return;
  try {
    const p = await openProject(path);
    location.href = workspace(p.path);
  } catch (err) {
    message(tr("{error}. Choose the folder that holds the project's dryfit.json, or create a new project.", { error: err.message }));
  }
});

// ---- the library ----
const lib = await loadLibrary();
const view = libraryView($('h-library'), lib, {
  pxPerMm: 3, // 1 cm = 30 px, the squares of the mat
  save: session ? saveThumb : null,
  onOpen: (id) => openPartSheet(lib, id),
});
$('h-search').addEventListener('input', (e) => view.filter(e.target.value));
if (session && new URLSearchParams(location.search).has('redraw')) { // for who draws the models: ?redraw
  $('h-redraw').hidden = false;
  $('h-redraw').addEventListener('click', async () => {
    $('h-redraw').disabled = true;
    try { await view.redraw(); } finally { $('h-redraw').disabled = false; }
  });
}
await view.ready;
drawRuler();
