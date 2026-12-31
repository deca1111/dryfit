// dryfit workspace: scene, parts, wires, drag & drop, panels, simulation loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadLibrary } from '../parts/library.js';
import { MAT } from '../parts/common.js';
import { migrateConfig, migrateBoard, patchBoard, toDeg, toRad, VARIANT_FORMAT, circuitOf, withCircuit, sameCircuit } from './project.js';
import { Simulation, loadFirmware } from './sim.js';
import { simPanel, readoutText, mountPart } from './sim-panel.js';
import { buildShape, dimsText, SHAPE_COLORS, SHAPE_TYPES, DESK_PROFILE } from './shapes.js';
import { installAgent } from './agent.js';
import { installLive } from './live.js';
import { openStorage, getSession, openProject, createProject, saveProjectAs, writeVariantIn } from './storage.js';
import { libraryView, openPartSheet, closePartSheet } from './library-ui.js';
import { deskClock as makeDeskClock } from './desk-clock.js';
import { roomLight } from './room-light.js';
import { readSound, partWithSound } from './sounds.js';
import { soundBox } from './sound-box.js';
import { hintBubble, knownGestures } from './hint.js';
import { cuttingMat } from './mat.js';
import { MAT_LIMITS, matOf, setMat, fitMat, sizeOf } from './mat-size.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { projectDialog, chooseFolder, confirmDialog } from './project-dialog.js';
import { wiringSheet } from './sheet.js';
import { buildGuide } from './guide.js';
import { perfboardBench } from './bench.js';
import { inspectionTools } from './tools.js';
import { renderSteps, ready as buildReady } from './steps.js';
import { claudePanel, runInk } from './claude.js';
import { thumbnail } from './thumbs.js';
import { registerStandins } from './standin.js';
import { standinDialog, swapDialog } from './standin-dialog.js';
import { checkStandin, ownId, isOwn } from './standin-plan.js';
import { STARTERS, partsOf } from './starters.js';
import * as G from './groups.js';
import { placeMissing, freeHoles, connect, connectAll, setLabel, carryLabels, disconnect, disconnectPart, removeItem, setPins, mountPart as mountOnBoard, unmountPart, resolvePin, resolveEnd, netlist, checks as wiringChecks } from './wiring.js';
import { tr, trn, mark, inText, locale } from './i18n.js';

const lib = await loadLibrary();
const PB = lib.module('prototyping/perfboard');
// the open project: ?project=<folder anywhere on disk>, or the one dryfit.py
// was started on (js/storage.js reads and writes its files)
const store = await openStorage(new URLSearchParams(location.search).get('project'));
if (!store) { // no project to open: the home screen
  location.replace('./');
  await new Promise(() => {});
}
const PROJECT_DIR = store.path; // its absolute folder: also its identity in the live sync
let project = await store.readProject();
if (project.format !== 'dryfit-project') throw new Error(tr('{folder}: dryfit.json is not a dryfit project', { folder: PROJECT_DIR }));
document.title = `${project.name} · dryfit`;
registerStandins(lib, project); // the parts of the project that are not in the library
// browser storage is per project: dryfit-<name>@<project folder>. Older keys
// are read once and renamed: inkstation-sim-<name>@<folder>, and the bare
// dryfit-<name> / inkstation-sim-<name> of the inkstation, dryfit's default
// project until it moved to its own repo (they go to the first project named
// inkstation that has none of its own).
function skey(name) {
  const key = `dryfit-${name}@${PROJECT_DIR}`;
  const olds = [`inkstation-sim-${name}@${PROJECT_DIR}`];
  if (project.name === 'inkstation') olds.push(`dryfit-${name}`, `inkstation-sim-${name}`);
  try {
    if (localStorage.getItem(key) === null) {
      const old = olds.find((k) => localStorage.getItem(k) !== null);
      if (old) { localStorage.setItem(key, localStorage.getItem(old)); localStorage.removeItem(old); }
    }
  } catch { /* storage unavailable */ }
  return key;
}
const inProject = (rel) => `${PROJECT_DIR}${PROJECT_DIR.includes('\\') ? '\\' : '/'}${rel}`.replace(/([\\/])[\\/]+/g, '$1');
// the project's perfboard, if it has one: the part that carries board items
const boardIn = (pr) => Object.keys(pr.parts).find((id) => pr.parts[id].items) ?? null;
let BOARD_ID = boardIn(project);
let BOARD_DEF = BOARD_ID ? project.parts[BOARD_ID] : null;
// the simulation: the behaviours of the parts (parts/<part>/behavior.js) and
// the project's firmware stub (firmware/stub.js); none when it has neither
await lib.loadBehaviors();
const firmwareFactory = await loadFirmware(store).catch((err) => { console.warn('firmware/stub.js:', err); return null; });
let SIM = false;
if (!BOARD_ID) document.body.classList.add('noboard');
const D2R = Math.PI / 180;
let matSides = matOf(project); // the cutting mat: left, back, right, front, in mm (js/mat-size.js)
let matPicked = false; // clicked: it shows the frame its sides are pulled by
// parts can leave the mat for the desk around it, up to here, but not at the back (see the wall)
const deskX = () => [matSides[0] - 360, matSides[2] + 360], deskZ = () => [matSides[1], matSides[3] + 230];
const $ = (id) => document.getElementById(id);
const fr = (x, d = 1) => x.toFixed(d);
const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

// =====================================================================
// Renderer, scene, camera
// =====================================================================
const container = $('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
container.appendChild(renderer.domElement);

const labelRenderer = new CSS2DRenderer();
labelRenderer.setSize(innerWidth, innerHeight);
labelRenderer.domElement.className = 'labels';
container.appendChild(labelRenderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x16181c);
scene.fog = new THREE.Fog(0x16181c, 900, 1800);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 1, 4000);
const VIEW_3D = { pos: new THREE.Vector3(30, 300, 330), target: new THREE.Vector3(0, 0, 5) };
const VIEW_TOP = { pos: new THREE.Vector3(0, 560, 0.01), target: new THREE.Vector3(0, 0, 0) };
camera.position.copy(VIEW_3D.pos);

const sky = new THREE.HemisphereLight(0xfff6ea, 0x30343a, 0.7);
scene.add(sky);
const sun = new THREE.DirectionalLight(0xfff0dd, 2.4);
sun.position.set(140, 320, 180);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -420, right: 420, top: 330, bottom: -330, near: 50, far: 1000 });
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.4;
scene.add(sun);

// ---------- table and cutting mat ----------
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  return t;
}
const mat = cuttingMat({ canvasTex, title: `${project.name} · ${tr('1 square = 1 cm')}` });
scene.add(mat.group);

// a bedside clock on the desk, behind the mat: the time of the simulation
const deskClock = makeDeskClock(renderer.capabilities.getMaxAnisotropy());
deskClock.group.position.set(-200, -1, -204);
deskClock.group.rotation.y = 0.3;
scene.add(deskClock.group);

// the dimmer of the room, beside it: a click goes down a notch, a drag turns the knob
const room = roomLight({ scene, sun, sky, anisotropy: renderer.capabilities.getMaxAnisotropy() });
room.group.position.set(-102, -1, -190);
room.group.rotation.y = 0.12;
room.group.scale.setScalar(0.8);
scene.add(room.group);
// its name, as the blueprint beside it has one: a click on it is a click on the knob
const roomTag = document.createElement('div');
roomTag.className = 'label';
roomTag.textContent = tr('Light');
roomTag.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.button === 0) setLight(room.next()); });
const roomTagObj = new CSS2DObject(roomTag);
roomTagObj.position.set(0, 0, 40);
room.group.add(roomTagObj);
// what the mouse does with what is under it (js/hint.js)
const hint = hintBubble($('hint'));
const gestures = knownGestures(localStorage);
let resting = null; // { timer, id, x, y }: the mouse stays on a part
const _top = new THREE.Vector3();
function hintRoom(on = true) {
  room.lift(on);
  if (!on) return;
  const r = canvas.getBoundingClientRect(), p = room.group.localToWorld(_top.set(0, 30, 0)).project(camera);
  hint.show({
    title: room.level ? tr('Room light: {n} %', { n: Math.round(room.level * 100) }) : tr('Room light: off'),
    lines: [room.level ? tr('<b>Click</b>: a notch less') : tr('<b>Click</b>: full light'), tr('<b>Drag</b> or <b>wheel</b>: turn the knob'), tr('<b>N</b>: on or off')],
  }, { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height });
}
// building: a part says how it is handled once the mouse rests on it, and only what
// one has not done yet (two lines at most)
function hintPart(id, at) {
  const unit = unitOf(id), group = isGroup(unit), boards = !!BOARD_ID && comps[id].dragRoot === BOARD_ID;
  const lines = [
    ['move', tr('<b>Drag</b>: move it')],
    ...(group || boards ? [['open', group ? tr('<b>Double-click</b>: the group alone on screen') : tr('<b>Double-click</b>: open the perfboard')]] : []),
    ['many', tr('<b>Shift + click</b>: select several')],
  ].filter(([g]) => !gestures.knows(g)).slice(0, 2).map(([, text]) => text);
  if (lines.length) hint.show({ title: group ? nameOf(unit) : partLabel(id), lines }, at);
}
function restOn(id = null, at = null) {
  if (id && resting?.id === id && Math.hypot(at.x - resting.x, at.y - resting.y) < 5) return;
  clearTimeout(resting?.timer);
  hint.hide();
  resting = id && { id, ...at, timer: setTimeout(() => { if (comps[id] && !drag && mode === 'design') hintPart(id, at); }, 900) };
}
function hintFor(e, hit, knob, sides) {
  if (knob || sides.length || !hit?.compId || mode !== 'design' || comps[hit.compId].shape || onBench()) { clearTimeout(resting?.timer); resting = null; }
  hintRoom(knob);
  if (knob) return;
  const at = { x: e.clientX, y: e.clientY - 6 };
  if (sides.length) hint.show({ title: tr('Cutting mat, {size} cm', { size: matSize().map((v) => v / 10).join(' × ') }), lines: [tr('<b>Drag</b>: change its size')] }, at);
  else if (!hit && sheet?.hit(raycaster)) hint.show({ title: tr('Blueprint'), lines: [tr('<b>Click</b>: open it, to connect the parts')] }, at);
  else if (mode !== 'design' && SIM && hit?.compId && sim.parts[hit.compId]?.click) hint.show({ title: partLabel(hit.compId), lines: [tr('<b>Click</b>: use it')] }, at);
  else if (mode === 'design' && hit?.compId && !comps[hit.compId].shape && !onBench()) restOn(hit.compId, at);
  else hint.hide();
}
function setLight(v) {
  const level = v === undefined ? room.toggle() : room.set(v);
  litShow('light', level > 0);
  savePrefs();
  return level;
}

// =====================================================================
// Parts
// =====================================================================
const sim = new Simulation({ log: (msg, kind) => log(tr(msg), kind) });
const sounds = soundBox();
sim.on((type, d) => { if (type === 'sound') sounds.play(d.id, sim.parts[d.id]?.sound, d.what); });
function setSound(on) {
  sounds.on = on;
  litShow('sound', sounds.on);
  savePrefs();
}
let panel = null; // the simulation panel, built once the firmware is in place

const comps = {};
const pickRoots = [];
const wires = [];
let selected = null; // the part or volume that is picked alone (null for several, or a group)
let picked = []; // everything that is picked: ids of parts, volumes and groups
let groups = []; // js/groups.js, saved with the variant
let openId = null; // the group (or the perfboard) that is open: alone on screen
let openIds = null; // the parts and volumes shown then
const onBench = () => !!openId && openId === BOARD_ID; // both are null in a project without a perfboard
const folded = new Set(); // the groups whose members are hidden in the list
let volumesOpen = null; // the loose volumes in the list: shown or folded; null: folded when there are many
const pivot = new THREE.Object3D(); // what the 3D handle holds when several things are picked
let flipPose = null; // the board's pose in the layout, while it lies on the bench alone (see layBoard)
let showWires = true;
let showRefs = true; // reference objects (a mug…), for scale
// undo / redo: snapshots of the whole configuration (see "Configurations" below)
const hist = { list: [], idx: -1, timer: 0, restoring: false };
const liveBus = { publish() {}, publishConfig() {} }; // filled in by live.js when dryfit.py is running
let mode = 'design'; // 'design' = building (the bench is off), 'proto' = running (Run)
// display preferences (mode, cables, mug, labels, open panels, camera…) survive a reload
const PREFS_KEY = skey('prefs-v1');
let prefsReady = false;
let ready = false; // set once the whole scene exists

function tag(obj, id) {
  obj.traverse((o) => { if (o.isMesh || o.isLine) o.userData.compId = id; });
}

function addComp(id, built, { pos = [0, 0], ry = 0, dragRoot = null, label, labelY = 20, labelZ = 0 } = {}) {
  const c = { id, ...built, dragRoot: dragRoot || id, home: { x: pos[0], z: pos[1], ry, y: built.group.position.y } };
  if (!dragRoot) {
    scene.add(built.group);
    built.group.position.x = pos[0];
    built.group.position.z = pos[1];
    built.group.rotation.y = ry;
    pickRoots.push(built.group);
  }
  tag(built.group, id);
  comps[id] = c;
  placeInView(c);
  if (label) {
    const el = document.createElement('div');
    el.className = 'label';
    el.textContent = label;
    el.addEventListener('pointerdown', (e) => { e.stopPropagation(); if (e.button === 0) clickThing(id, adds(e)); });
    el.addEventListener('dblclick', (e) => { e.stopPropagation(); openFrom(id); });
    const obj = new CSS2DObject(el);
    obj.position.set(0, labelY, labelZ);
    built.group.add(obj);
    c.labelEl = el;
  }
  return c;
}

// ---------- the perfboard is rebuilt whenever its layout changes ----------
const BOARD_KEY = skey('board-v1');
const OPTIONS_KEY = skey('options-v1');
const homeOf = (h = {}) => ({ x: h.p?.[0] ?? 0, z: h.p?.[2] ?? 0, ry: (h.r?.[1] ?? 0) * D2R, y: h.p?.[1] ?? 0 });
let BOARD_HOME = homeOf(BOARD_DEF?.home);
// options a variant sets on a part (e.g. the screen's mount), applied by the part itself
const partOptions = (() => {
  try { return JSON.parse(localStorage.getItem(OPTIONS_KEY) || '{}') || {}; } catch { return {}; }
})();
// the perfboard layout (variant side): null when the project has no perfboard
const NEW_BOARD = { cols: 20, rows: 12, items: {} };
const defaultLayout = () => {
  const first = Object.values(BOARD_DEF.presets || {})[0]?.board;
  return PB.cloneLayout(first || { ...NEW_BOARD, items: Object.fromEntries(Object.keys(BOARD_DEF.items).map((id, k) => [id, { at: [0, k * 2] }])) });
};
let layout = !BOARD_ID ? null : (() => {
  try {
    const { board: b, screenMount } = migrateBoard(JSON.parse(localStorage.getItem(BOARD_KEY) || 'null'));
    if (screenMount && screenMount !== 'standoffs') partOptions.screen = { ...(partOptions.screen || {}), mount: screenMount };
    if (b?.items) return b;
  } catch { /* ignore */ }
  return defaultLayout();
})();
let board = null;
let bench = null; // the perfboard bench (js/bench.js), once the scene is there
let claude = null; // the panel that asks Claude (js/claude.js)
let guide = null; // the build guide (js/guide.js)
let guideShown = null; // assembling with the guide: what is in place already (a Set), or everything
let guideBack = null; // the camera to come back to when the guide closes
let tools = null; // check, section, measure… (js/tools.js)
// An option's value: the variant's, else the project's (dryfit.json), else the
// part's own default. A model applies an option either live (a function in its
// `options`, e.g. the screen's mount) or when it is built (e.g. the sensor's
// header): the part is then built again.
function optionsOf(id) {
  return { ...((project.parts[id] || BOARD_DEF?.items?.[id])?.options || {}), ...(partOptions[id] || {}) };
}
function buildOptions(id, partId) {
  const declared = lib.meta(partId).options || {};
  const eff = optionsOf(id);
  return Object.fromEntries(Object.keys(declared).filter((k) => eff[k] !== undefined).map((k) => [k, eff[k]]));
}
function applyPartOptions() {
  for (const c of Object.values(comps)) {
    const eff = optionsOf(c.id);
    if (c.options) for (const [k, fn] of Object.entries(c.options)) fn(eff[k]);
    if (c.part && c.builtWith !== undefined) {
      const now = buildOptions(c.id, c.part);
      for (const k of Object.keys(c.options || {})) delete now[k];
      if (JSON.stringify(now) !== c.builtWith) rebuildPart(c.id);
    }
  }
}
function setPartOptions(id, opts) {
  partOptions[id] = { ...(partOptions[id] || {}), ...opts };
  applyPartOptions();
  saveLayout();
}
let xray = false;
const sharedMats = new Set(Object.values(MAT));
function disposeTree(obj) {
  obj.traverse((o) => {
    if (o.isCSS2DObject) o.element.remove();
    if (!o.isMesh && !o.isLine) return;
    o.geometry.dispose();
    for (const m of [].concat(o.material)) if (!sharedMats.has(m)) { m.map?.dispose(); m.dispose(); }
  });
}
const describeItems = (items) => PB.describeItems(items, lib, layout);
// what js/wiring.js needs to know about the project's surroundings
const wiringEnv = () => ({ boardId: BOARD_ID, meta: (id) => lib.parts[id]?.meta, layout, describe: describeItems, options: optionsOf });
function mountBoard() {
  if (!BOARD_ID) return;
  // connectors dryfit made after this layout was saved: they get a place on it
  const full = placeMissing(BOARD_DEF, layout, describeItems);
  if (full.length && ready) { const names = full.map((id) => inText(itemName(id))).join(', '); flash(tr('No free holes left on the perfboard for {names}: make it bigger, or move its blocks.', { names })); }
  let prev = null;
  if (board) {
    const g = board.group;
    prev = { x: g.position.x, z: g.position.z, ry: g.rotation.y, rx: g.rotation.x, rz: g.rotation.z, y: g.position.y };
    scene.remove(g);
    pickRoots.splice(pickRoots.indexOf(g), 1);
    disposeTree(g);
  }
  for (const c of Object.values(comps)) if (c.dragRoot === BOARD_ID && c.id !== BOARD_ID) delete comps[c.id];
  board = lib.build(BOARD_DEF.part, { layout, items: BOARD_DEF.items, nets: BOARD_DEF.nets, netColors: BOARD_DEF.netColors });
  addComp(BOARD_ID, board, {
    pos: prev ? [prev.x, prev.z] : [BOARD_HOME.x, BOARD_HOME.z], ry: prev ? prev.ry : BOARD_HOME.ry,
    label: BOARD_DEF.label, labelY: BOARD_DEF.labelY ?? 2, labelZ: board.report.d / 2 + 5,
  });
  comps[BOARD_ID].home = BOARD_HOME;
  if (prev) { board.group.rotation.x = prev.rx; board.group.rotation.z = prev.rz; board.group.position.y = prev.y; }
  if (ready && picked.length) attachGizmo();
  // what is mounted on the board can be picked too (modules, passives); it moves with the board
  for (const [id, it] of Object.entries(BOARD_DEF.items)) {
    if (board.modules[id]) {
      addComp(id, board.modules[id], { dragRoot: BOARD_ID, label: it.label, labelY: it.labelY ?? 12 });
      if (it.part) attachBehavior(id, it.part, it);
    }
    else if (it.kind === 'passives' && board.blocks[id]) addComp(id, { group: board.blocks[id], anchors: {} }, { dragRoot: BOARD_ID });
  }
  for (const id of Object.keys(sim.parts)) if (!comps[id] && !project.parts[id]) sim.remove(id); // a module that left the board
  board.xray.traverse((o) => { if (o.isMesh) o.userData.compId = BOARD_ID; });
  board.setXray(xray);
  applyPartOptions();
  if (!ready) return;
  rebuildWiresFor(BOARD_ID);
  markLabels();
  updateFootprint();
  updateDesignUi();
  bench?.draw();
}
// the project has no perfboard any more
function dropBoard() {
  if (openId === BOARD_ID) openThing(null);
  const id = BOARD_ID;
  unpick(id);
  for (const c of Object.values(comps)) if (c.dragRoot === id) { if (c.id !== id) unpick(c.id); delete comps[c.id]; }
  if (tc.object === board.group) tc.detach();
  scene.remove(board.group);
  pickRoots.splice(pickRoots.indexOf(board.group), 1);
  disposeTree(board.group);
  board = layout = BOARD_DEF = BOARD_ID = null;
  dimHelper.visible = dimLabel.visible = false;
  localStorage.removeItem(BOARD_KEY);
  document.body.classList.add('noboard');
}
function saveBoard() { if (layout) localStorage.setItem(BOARD_KEY, JSON.stringify(layout)); recordHistory(); }
mountBoard();

// a part's behaviour in the simulation, if its library part has one; kept when
// the part is only built again with the same options (it keeps its state)
function attachBehavior(id, partId, def = {}) {
  const declared = lib.meta(partId).options || {};
  const options = { ...Object.fromEntries(Object.entries(declared).map(([k, o]) => [k, o.default])), ...optionsOf(id) };
  const { sound, error } = readSound(options.sound ?? lib.meta(partId).sound);
  if (error) console.warn(`${partId}: ${error}`);
  const mod = lib.behavior(partId) || (sound && partWithSound(sound));
  const key = JSON.stringify([partId, options, def.params || {}, sound]);
  const old = sim.parts[id];
  if (old && old.key === key) return old;
  if (!mod) { if (old) sim.remove(id); return null; }
  const inst = mod.create({ id, part: partId, options, params: def.params || {}, sim, label: def.label ?? lib.meta(partId).name, comp: () => comps[id] });
  if (!inst) { if (old) sim.remove(id); return null; }
  inst.key = key;
  inst.sound = sound;
  sim.add(id, inst);
  return inst;
}
// the project's parts, at their home position
function addPart(id, def) {
  if (!lib.parts[def.part]) throw new Error(`unknown part ${def.part} (see ink.library())`);
  const h = homeOf(def.home);
  const opts = buildOptions(id, def.part);
  const inst = attachBehavior(id, def.part, def);
  const c = addComp(id, lib.build(def.part, { ...(def.params || {}), ...opts, ...(inst?.texture ? { texture: inst.texture } : {}) }), {
    pos: [h.x, h.z], ry: h.ry, label: def.label ?? lib.meta(def.part).name, labelY: def.labelY ?? 20,
  });
  for (const k of Object.keys(c.options || {})) delete opts[k];
  c.builtWith = JSON.stringify(opts); // the build-time options, to know when to build again
  if (def.home?.p?.[1]) c.group.position.y = def.home.p[1];
  c.home.y = c.group.position.y;
  c.part = def.part;
  // reference objects (a mug…) give a sense of scale: not counted in the measures
  c.reference = lib.meta(def.part).category === 'reference';
  placeInView(c);
  return c;
}
function removePart(id) {
  const c = comps[id];
  if (!c) return;
  if (tc.object === c.group) tc.detach();
  unpick(id);
  scene.remove(c.group);
  pickRoots.splice(pickRoots.indexOf(c.group), 1);
  c.labelEl?.remove();
  disposeTree(c.group);
  delete comps[id];
  delete partOptions[id];
  sim.remove(id);
  panel?.build();
}
// the same part built again (an option changed), where it stands
function rebuildPart(id) {
  const old = comps[id];
  const was = pickedRoots().includes(old);
  if (tc.object === old.group) tc.detach();
  scene.remove(old.group);
  pickRoots.splice(pickRoots.indexOf(old.group), 1);
  old.labelEl?.remove();
  disposeTree(old.group);
  delete comps[id];
  const c = addPart(id, project.parts[id]);
  c.group.position.copy(old.group.position);
  c.group.rotation.copy(old.group.rotation);
  if (c.labelEl && old.labelEl) c.labelEl.style.display = old.labelEl.style.display;
  rebuildWiresFor(id);
  updateFootprint();
  panel?.build();
  if (was) select(picked);
}
for (const [id, def] of Object.entries(project.parts)) if (id !== BOARD_ID) addPart(id, def);
applyPartOptions();
SIM = Object.keys(sim.parts).length > 0 || !!firmwareFactory;
document.body.classList.toggle('nosim', !SIM);

// =====================================================================
// Wires
// =====================================================================
const wireMats = new Map();
const wireMat = (color) => {
  if (!wireMats.has(color)) wireMats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.42 }));
  return wireMats.get(color);
};
const housingGeo = new THREE.BoxGeometry(2.5, 14, 2.5);
const housingMat = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.5 });

function addWire(def) {
  const w = { radius: 0.6, lead: 5, style: 'arc', ...def };
  if (typeof w.color === 'string') w.color = parseInt(w.color.replace('#', ''), 16);
  w.mesh = new THREE.Mesh(new THREE.BufferGeometry(), wireMat(w.color));
  w.mesh.castShadow = true;
  w.mesh.userData.wireId = wires.length;
  w.housings = [];
  for (let k = 0; k < 2; k++) {
    // Dupont housings exist on every cable end that may need one; buildWire shows or hides them
    if (w.kind !== 'ribbon' && w.kind !== 'dupont') { w.housings.push(null); continue; }
    const h = new THREE.Mesh(housingGeo, housingMat);
    h.castShadow = true;
    h.userData.wireId = wires.length;
    scene.add(h);
    w.housings.push(h);
  }
  scene.add(w.mesh);
  wires.push(w);
  return w;
}

// a wire end must name a part of the scene and one of its anchors
function checkEnd(ref, what) {
  const c = ref && comps[ref[0]];
  if (!c) throw new Error(`${what}: unknown part ${ref?.[0]}`);
  if (!c.anchors[ref[1]]) throw new Error(`${what}: ${ref[0]} has no anchor ${ref[1]} (anchors: ${Object.keys(c.anchors).join(', ')})`);
}
function addProjectWires() {
  for (const def of project.wires || []) {
    try {
      checkEnd(def.from, 'wire');
      if (def.to || def.kind !== 'usb') checkEnd(def.to, 'wire');
      addWire(def);
    } catch (err) { console.warn(`dryfit.json: ${err.message}`, def); }
  }
}
function clearWires() {
  for (const w of wires) {
    scene.remove(w.mesh);
    w.mesh.geometry.dispose();
    for (const h of w.housings) if (h) scene.remove(h);
  }
  wires.length = 0;
  hovered = null;
}
addProjectWires();
const wireById = (id) => wires.find((w) => w.id === id);
// the board item a wire plugs into ('<item>.<pin>' anchors of the perfboard), or null
const boardItemOf = (w) => [w.from, w.to].find((r) => r && r[0] === BOARD_ID)?.[1].split('.')[0] ?? null;
const usbPlug = new THREE.Group();
usbPlug.add(new THREE.Mesh(new THREE.BoxGeometry(14, 5.5, 11), new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.5 })));
const plugMetal = new THREE.Mesh(new THREE.BoxGeometry(6.5, 2.4, 8.2), MAT.silver);
plugMetal.position.x = 10;
usbPlug.add(plugMetal);
usbPlug.traverse((o) => { o.castShadow = true; });
usbPlug.visible = false;
scene.add(usbPlug);

function endPoint(ref) {
  const c = comps[ref[0]];
  const a = c.anchors[ref[1]];
  c.group.updateMatrixWorld(true);
  return { p: a.p.clone().applyMatrix4(c.group.matrixWorld), d: a.d.clone().transformDirection(c.group.matrixWorld), housing: a.housing };
}

const UP = new THREE.Vector3(0, 1, 0);
// set by window.ink: returns a test "is this point inside the enclosure?" (or null)
let wireGuard = null;
function buildWire(w) {
  if (w.kind !== 'usb') w.mesh.visible = showWires && wireInView(w); // the USB cable shows while it is plugged in
  const A = endPoint(w.from);
  let B;
  if (w.kind === 'usb') {
    A.p.addScaledVector(A.d, 4);
    const far = A.p.clone().add(new THREE.Vector3(-90, 0, 40));
    far.y = 2;
    B = { p: far, d: new THREE.Vector3(1, 0, 0) };
    usbPlug.traverse((o) => { o.userData.wireId = wires.indexOf(w); });
    usbPlug.position.copy(A.p).addScaledVector(A.d, 3);
    usbPlug.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), A.d.clone().negate());
    A.p.addScaledVector(A.d, 10);
  } else {
    B = endPoint(w.to);
  }
  [A, B].forEach((E, i) => {
    const h = w.housings[i];
    if (!h) return;
    h.userData.needed = E.housing ?? !!(i === 0 ? w.housingA : w.housingB);
    h.visible = h.userData.needed && showWires && wireInView(w);
    if (!h.userData.needed) return;
    h.position.copy(E.p).addScaledVector(E.d, 7);
    h.quaternion.setFromUnitVectors(UP, E.d);
    E.p = E.p.clone().addScaledVector(E.d, 14);
  });
  const a1 = A.p.clone().addScaledVector(A.d, w.lead);
  const b1 = B.p.clone().addScaledVector(B.d, w.lead);
  const dist = a1.distanceTo(b1);
  // inside an enclosure, the cable must stay inside it: lower the arc (or lift
  // a floor wire off the case floor) until every point of it is inside
  // a path computed by the router (window.ink) wins while the ends haven't moved
  const key = `${A.p.toArray().map(Math.round)}|${B.p.toArray().map(Math.round)}`;
  if (w.route && w.route.key === key) {
    w.curve = new THREE.CatmullRomCurve3([A.p, a1, ...w.route.pts, b1, B.p], false, 'centripetal');
    w.endKey = key;
    w.mesh.geometry.dispose();
    w.mesh.geometry = new THREE.TubeGeometry(w.curve, 96, w.radius, 8, false);
    return;
  }
  w.endKey = key;
  w.ends = { a: A.p.clone(), a1: a1.clone(), b: B.p.clone(), b1: b1.clone() };
  const inside = wireGuard?.();
  const boxed = inside && inside(a1) && inside(b1);
  const curveFor = (h) => {
    const m1 = a1.clone().lerp(b1, 0.3), m2 = a1.clone().lerp(b1, 0.7);
    m1.y = m2.y = h;
    return new THREE.CatmullRomCurve3([A.p, a1, m1, m2, b1, B.p], false, 'centripetal');
  };
  const fitsIn = (c) => c.getPoints(40).every((p) => inside(p));
  let h0, h1, step;
  if (w.style === 'floor') { h0 = w.radius + 0.05; h1 = h0 + 25; step = 0.5; }
  else { h0 = Math.max(a1.y, b1.y) + w.lift + dist * w.sag; h1 = Math.min(a1.y, b1.y); step = -1; }
  w.curve = curveFor(h0);
  w.boxed = !!boxed;
  w.escapes = false;
  if (boxed && !fitsIn(w.curve)) {
    let ok = false;
    for (let h = h0 + step; step > 0 ? h <= h1 : h >= h1; h += step) {
      const c = curveFor(h);
      if (fitsIn(c)) { w.curve = c; ok = true; break; }
    }
    w.escapes = !ok;
  }
  w.mesh.geometry.dispose();
  w.mesh.geometry = new THREE.TubeGeometry(w.curve, 64, w.radius, 8, false);
}

function wireRoots(w) {
  const r = new Set([comps[w.from[0]].dragRoot]);
  if (w.to) r.add(comps[w.to[0]].dragRoot);
  return r;
}
function rebuildWiresFor(rootId) {
  for (const w of wires) if (!rootId || wireRoots(w).has(rootId)) buildWire(w);
}

// ---------- current flow: little sparks on the red power wires ----------
const sparkGeo = new THREE.SphereGeometry(0.9, 10, 8);
const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe27a, transparent: true, toneMapped: false });
// the wires that carry the current: on the battery's + (it flows back while
// charging) and through a switch (the rail), six sparks each, made when needed
const sparksByWire = new Map();
function flowOf(w) {
  const ends = [w.from, w.to].filter(Boolean);
  if (ends.some(([id, pin]) => sim.parts[id]?.role === 'battery' && pin === '+')) return 'battery';
  if (ends.some(([id]) => sim.parts[id]?.role === 'switch')) return 'rail';
  return null;
}
function sparksOf(w) {
  const k = JSON.stringify([w.from, w.to]);
  if (!sparksByWire.has(k)) {
    const sparks = [];
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(sparkGeo, sparkMat);
      s.userData.u = i / 6;
      s.visible = false;
      scene.add(s);
      sparks.push(s);
    }
    sparksByWire.set(k, sparks);
  }
  return sparksByWire.get(k);
}

// =====================================================================
// Selection footprint and layout persistence
// =====================================================================
// the selection, in both modes: corner brackets around it, drawn over
// everything; a selected volume also lights up its edges (shapes.js)
const bracketMat = new LineMaterial({ color: 0xff7a5c, linewidth: 3, depthTest: false, transparent: true });
bracketMat.resolution.set(innerWidth, innerHeight);
addEventListener('resize', () => bracketMat.resolution.set(innerWidth, innerHeight));
const brackets = new LineSegments2(new LineSegmentsGeometry(), bracketMat);
brackets.renderOrder = 20;
brackets.visible = false;
scene.add(brackets);
let litShapes = new Set();
function bracketPoints(box, pts) {
  box.expandByScalar(3);
  const size = box.getSize(new THREE.Vector3());
  const len = [size.x, size.y, size.z].map((v) => Math.min(Math.max(v * 0.3, 5), v / 2, 22));
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const sx = x === box.min.x ? 1 : -1, sy = y === box.min.y ? 1 : -1, sz = z === box.min.z ? 1 : -1;
    pts.push(x, y, z, x + sx * len[0], y, z, x, y, z, x, y + sy * len[1], z, x, y, z, x, y, z + sz * len[2]);
  }
}
function updateFootprint() {
  const lit = new Set(pickedRoots().filter((c) => c.shape));
  for (const c of litShapes) if (!lit.has(c)) c.setSelected?.(false);
  for (const c of lit) if (!litShapes.has(c)) c.setSelected?.(true);
  litShapes = lit;
  const pts = []; // one set of brackets for each thing, one for a whole group
  for (const u of flipPose ? [] : picked) { // on its bench, the board needs none
    const box = comps[u] ? new THREE.Box3().setFromObject(comps[u].group) : boxOf(pickedRoots([u]));
    if (!box.isEmpty()) bracketPoints(box, pts);
  }
  brackets.visible = pts.length > 0;
  if (pts.length) {
    brackets.geometry.dispose();
    brackets.geometry = new LineSegmentsGeometry().setPositions(pts);
  }
  if (tc?.object === pivot && !tc.dragging) placePivot();
  updatePose();
}

const LAYOUT_KEY = skey('layout-v1');
function saveLayout() {
  localStorage.setItem(LAYOUT_KEY, JSON.stringify(layoutData()));
  localStorage.setItem(OPTIONS_KEY, JSON.stringify(partOptions));
  recordHistory();
}
function layoutData() {
  const data = {};
  for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape) {
    const g = c.group;
    const { y, r } = c.id === BOARD_ID && flipPose ? flipPose : { y: g.position.y, r: g.rotation }; // not the pose of the underside view
    data[c.id] = { p: [g.position.x, y, g.position.z], r: [r.x, r.y, r.z] };
  }
  return data;
}
function applyLayout(data) {
  for (const [id, v] of Object.entries(data)) {
    const c = comps[id];
    if (!c || c.dragRoot !== id) continue; // on the perfboard now: its holes say where it is
    const g = c.group;
    if (v.p) {
      g.position.fromArray(v.p);
      g.rotation.set(v.r[0], v.r[1], v.r[2]);
    } else {
      g.position.set(v.x, v.y ?? g.position.y, v.z);
      g.rotation.set(0, v.ry, 0);
    }
  }
  rebuildWiresFor(null);
  updateFootprint();
}
ready = true;
let hadScene = false; // a scene was there before this visit (this browser, or the live sync)
try {
  const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) || 'null');
  hadScene = !!saved;
  if (saved) applyLayout(saved); else rebuildWiresFor(null);
} catch { rebuildWiresFor(null); }

// =====================================================================
// Picking, drag & drop (registered BEFORE OrbitControls so we can
// disable the camera when a part is grabbed)
// =====================================================================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
let drag = null;

function visibleChain(o) {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
}
// not on the half that Section hides
const shown = (h) => visibleChain(h.object) && [].concat(h.object.material || []).every((m) => (m.clippingPlanes || []).every((p) => p.distanceToPoint(h.point) >= -0.01));
function pick(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const targets = [...pickRoots, ...wires.map((w) => w.mesh), ...wires.flatMap((w) => w.housings.filter(Boolean)), usbPlug];
  const hits = raycaster.intersectObjects(targets, true).filter(shown);
  let shapeHit = null;
  for (const h of hits) {
    const o = h.object;
    if (o.userData.compId) {
      const hit = { compId: o.userData.compId, point: h.point, object: o };
      if (comps[o.userData.compId]?.shape) { shapeHit ??= hit; continue; }
      return hit;
    }
    if (o.userData.wireId !== undefined) return { wireId: o.userData.wireId, point: h.point };
  }
  return shapeHit;
}
function boardPoint(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  board.group.updateMatrixWorld(true);
  const n = new THREE.Vector3(0, 1, 0).transformDirection(board.group.matrixWorld);
  const o = new THREE.Vector3(0, flipTarget ? 0 : PB.BOARD_T, 0).applyMatrix4(board.group.matrixWorld);
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, o);
  const p = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  return p ? board.group.worldToLocal(p) : null;
}
function floorPoint(e) {
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  return raycaster.ray.intersectPlane(floor, new THREE.Vector3());
}

const canvas = renderer.domElement;
const adds = (e) => mode === 'design' && (e.shiftKey || e.ctrlKey || e.metaKey); // adds to what is picked
canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || sheet?.open || guide?.open) return; // in the guide the scene is only looked at
  if (tools?.measuring) { drag = { tape: true, x: e.clientX, y: e.clientY }; return; } // a drag still turns the camera
  if (bench?.down(e)) { controls.enabled = false; canvas.setPointerCapture(e.pointerId); drag = { bench: true }; return; }
  if (tc.object && tc.axis !== null) { controls.enabled = false; drag = { gizmo: true }; return; }
  const hit = pick(e);
  if (!hit && room.hit(raycaster)) {
    controls.enabled = false;
    canvas.setPointerCapture(e.pointerId);
    hintRoom();
    drag = { dimmer: true, x: e.clientX, y: e.clientY, from: room.level };
    return;
  }
  const sides = hit || adds(e) ? [] : matSidesAt(e);
  if (sides.length) {
    controls.enabled = false;
    canvas.setPointerCapture(e.pointerId);
    if (!matPicked) { select(null); pickMat(true, { see: false }); }
    hint.hide(); // the size shows on the mat
    drag = { mat: sides, home: [...matSides], from: floorPoint(e), stop: backStop() };
    litMat(sides);
    return;
  }
  if (!hit) {
    drag = { empty: true, x: e.clientX, y: e.clientY, add: adds(e) };
    if (mode === 'design' && e.shiftKey) { drag.box = true; controls.enabled = false; canvas.setPointerCapture(e.pointerId); }
    return;
  }
  controls.enabled = false;
  canvas.setPointerCapture(e.pointerId);
  if (hit.wireId !== undefined) { drag = { wire: hit.wireId, x: e.clientX, y: e.clientY }; return; }
  const root = comps[comps[hit.compId].dragRoot], unit = unitOf(hit.compId);
  const many = picked.length > 1 && pickedRoots().includes(root);
  const blockId = hit.object.userData.blockId;
  if (mode === 'design' && blockId && flipT === 0 && !many && !isGroup(unit) && !adds(e)) {
    const lp = boardPoint(e);
    const [hi, hj] = lp ? PB.holeAt(layout, lp.x, lp.z) : layout.items[blockId].at;
    const [bi, bj] = layout.items[blockId].at;
    drag = { block: blockId, grab: [hi - bi, hj - bj], hit, x: e.clientX, y: e.clientY, moved: false };
    return;
  }
  if (onBench()) { drag = { hit, x: e.clientX, y: e.clientY, still: true }; return; } // on the bench the board itself stays put
  // everything that is picked moves together, and so does a group
  const roots = many ? pickedRoots() : pickedRoots([unit]);
  const home = roots.map((c) => c.group.position.clone());
  const span = (k, [lo, hi]) => [Math.min(0, Math.max(...home.map((h) => lo - h[k]))), Math.max(0, Math.min(...home.map((h) => hi - h[k])))]; // never pushed by the grab itself
  drag = {
    hit, roots, home, add: adds(e), x: e.clientX, y: e.clientY, moved: false,
    from: (floorPoint(e) || hit.point).clone(), dx: span('x', deskX()), dz: [Math.min(0, matSides[1] - backOf(roots)), span('z', deskZ())[1]],
  };
});
canvas.addEventListener('pointermove', (e) => {
  if (guide?.open) return;
  if (tools?.measuring && !drag) { tools.tapeMove(e); return; }
  if (!drag || drag.bench) {
    const on = bench?.move(e);
    if (drag) return;
    if (on) { canvas.style.cursor = 'crosshair'; hoverWire(null); return; }
  }
  if (drag?.dimmer) { // right or up: more light
    const by = e.clientX - drag.x - (e.clientY - drag.y);
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
    room.set(drag.from + by / 220);
    hintRoom();
    return;
  }
  if (drag?.mat) { pullMat(drag, e); return; }
  if (drag && drag.block) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
    const lp = boardPoint(e);
    if (!lp) return;
    const [hi, hj] = PB.holeAt(layout, lp.x, lp.z);
    const ni = hi - drag.grab[0], nj = hj - drag.grab[1];
    const cur = layout.items[drag.block].at;
    if (ni !== cur[0] || nj !== cur[1]) {
      layout.items[drag.block].at = [ni, nj];
      mountBoard();
    }
    return;
  }
  if (drag && drag.roots) {
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.moved = true;
    canvas.style.cursor = 'grabbing';
    const fp = floorPoint(e);
    if (!fp) return;
    const dx = THREE.MathUtils.clamp(fp.x - drag.from.x, ...drag.dx), dz = THREE.MathUtils.clamp(fp.z - drag.from.z, ...drag.dz);
    drag.roots.forEach((c, i) => { c.group.position.x = drag.home[i].x + dx; c.group.position.z = drag.home[i].z + dz; });
    rebuildWiresFor(drag.roots.length === 1 ? drag.roots[0].id : null);
    updateFootprint();
    if (mode === 'design') updateDesignUi();
    return;
  }
  if (drag?.box) { drawBox(drag, e); return; }
  if (drag) return;
  const hit = pick(e), knob = !hit && room.hit(raycaster);
  const sides = hit || knob ? [] : matSidesAt(e);
  litMat(sides);
  hintFor(e, hit, knob, sides);
  canvas.style.cursor = sides.length ? matCursor(sides) : !hit ? (knob || sheet?.hit(raycaster) ? 'pointer' : 'default')
    : mode === 'design' && hit.object?.userData.blockId && flipT === 0 ? 'move'
    : hit.compId ? 'grab' : 'pointer';
  hoverWire(hit && hit.wireId !== undefined ? hit.wireId : null);
});
canvas.addEventListener('pointerup', (e) => {
  if (!drag) return;
  const d = drag;
  drag = null;
  controls.enabled = true;
  canvas.style.cursor = 'default';
  if (d.gizmo) return;
  if (d.dimmer) { setLight(d.moved ? room.level : room.next()); hintRoom(); return; }
  hint.hide();
  if (d.mat) { litMat(); labelMat(); resizeMat(matSides); return; }
  if (d.bench) { bench.up(e); return; }
  if (d.tape) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) tools.tapeClick(e); return; }
  $('marquee').hidden = true;
  if (d.empty) {
    if (d.box && Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) { pickBox(d, e); return; }
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) >= 4) return;
    pick(e);
    if (sheet?.hit(raycaster)) sheet.setOpen(true);
    else if (!d.add) { // the first click lets go of what is picked, the next one picks the mat
      const free = mode === 'design' && !openId && !matPicked && !picked.length && $('info-body').matches(':empty'), p = free && floorPoint(e);
      select(null);
      if (p && p.x > matSides[0] && p.x < matSides[2] && p.z > matSides[1] && p.z < matSides[3]) pickMat(true);
    }
    return;
  }
  if (d.wire !== undefined) { selectWire(d.wire); return; }
  if (d.block && d.moved) { saveBoard(); if (onBench()) selectBlock(d.block); return; }
  if (d.moved) { gestures.did('move'); saveMoved(d.roots); return; }
  if (d.hit.object.userData.underside) { selectUnderside(d.hit.object); return; }
  if (onBench()) { const b = d.block || d.hit.object.userData.blockId; if (b) selectBlock(b); else select(BOARD_ID); return; }
  const id = d.hit.compId;
  if (d.add) gestures.did('many');
  clickThing(id, d.add);
  if (mode === 'design' || !SIM) return;
  sim.parts[id]?.click?.(sim);
});

// the wheel turns the knob under the mouse; a zoom that brings the knob there goes on zooming
let zoomedAt = -Infinity, wheeled = 0;
function wheelRoom(e) {
  e.preventDefault();
  e.stopImmediatePropagation();
  if (Math.sign(e.deltaY) !== Math.sign(wheeled)) wheeled = 0;
  wheeled += e.deltaY * (e.deltaMode ? 33 : 1); // lines on some mice, pixels on the others
  if (Math.abs(wheeled) < 60) return; // a touchpad sends many small steps
  setLight(room.level - Math.sign(wheeled) * room.notch);
  wheeled = 0;
  hintRoom();
}
canvas.addEventListener('wheel', (e) => {
  const free = !drag && !sheet?.open && !guide?.open && !tools?.measuring && !e.ctrlKey;
  if (free && e.timeStamp - zoomedAt > 300 && !pick(e) && room.hit(raycaster)) wheelRoom(e);
  else zoomedAt = e.timeStamp;
}, { capture: true, passive: false }); // before the camera
roomTag.addEventListener('wheel', wheelRoom, { passive: false });
for (const type of ['pointerdown', 'wheel']) canvas.addEventListener(type, () => restOn(), { capture: true, passive: true });
canvas.addEventListener('pointerleave', () => { if (!drag) { restOn(); room.lift(false); litMat(); } });

canvas.addEventListener('dblclick', (e) => {
  if (mode !== 'design' || sheet?.open || guide?.open || tools?.measuring || onBench()) return;
  const hit = pick(e);
  if (hit?.compId) openFrom(hit.compId);
});

const controls = new OrbitControls(camera, canvas);
controls.target.copy(VIEW_3D.target);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2 - 0.08;
controls.minDistance = 60;
controls.maxDistance = 1100;
controls.update();

// Planet-Coaster-style handle: move / rotate / stretch on 3 axes, local or world frame
const tc = new TransformControls(camera, canvas);
tc.size = 0.9;
tc.setSpace('world');
tc.setTranslationSnap(1);
tc.setRotationSnap(THREE.MathUtils.degToRad(15));
scene.add(tc.getHelper ? tc.getHelper() : tc);
tc.addEventListener('dragging-changed', (e) => { controls.enabled = !e.value; });
// several things, or a group: the handle holds a pivot at their common centre,
// and they follow it
let hold = null; // where everything was when the handle was grabbed
const setPose = (c, m) => m.decompose(c.group.position, c.group.quaternion, new THREE.Vector3());
function placePivot() {
  boxOf(pickedRoots()).getCenter(pivot.position).round(); // whole mm: the 1 mm steps stay 1 mm
  pivot.rotation.set(0, 0, 0);
  pivot.updateMatrixWorld();
}
scene.add(pivot);
let heldBack = 0; // how far back they were then: see the wall
tc.addEventListener('mouseDown', () => {
  heldBack = backOf(tc.object === pivot ? pickedRoots() : [gizmoRoot()].filter(Boolean));
  if (tc.object !== pivot) return;
  pivot.updateMatrix();
  hold = { inv: pivot.matrix.clone().invert(), from: pickedRoots().map((c) => { c.group.updateMatrix(); return [c, c.group.matrix.clone()]; }) };
});
function gizmoRoot() { return Object.values(comps).find((c) => c.group === tc.object); }
tc.addEventListener('objectChange', () => {
  if (tc.object === pivot) {
    if (!hold) return;
    pivot.updateMatrix();
    const by = pivot.matrix.clone().multiply(hold.inv);
    for (const [c, m] of hold.from) setPose(c, by.clone().multiply(m));
    pivot.position.z += holdBack(hold.from.map(([c]) => c), heldBack);
    rebuildWiresFor(null);
    updateFootprint();
    updateDesignUi();
    return;
  }
  const root = gizmoRoot();
  if (!root) return;
  if (root.shape) root.live();
  holdBack([root], heldBack);
  rebuildWiresFor(root.id);
  updateFootprint();
  updateDesignUi();
});
tc.addEventListener('mouseUp', () => {
  if (tc.object === pivot && hold) {
    const roots = hold.from.map(([c]) => c);
    hold = null;
    settle(roots);
    return;
  }
  const root = gizmoRoot();
  if (!root) return;
  if (root.shape) {
    root.bake();
    if (root.shape.type === 'cylinder') { root.shape.dims.z = root.shape.dims.x; root.refresh(); }
    saveShapes();
    if (selected === root.id) shapeEditor(root.id);
  } else saveLayout();
  updateFootprint();
  updateDesignUi();
});

let hovered = null;
function hoverWire(id) {
  if (hovered === id) return;
  if (hovered !== null) wires[hovered].mesh.material = wireMat(wires[hovered].color);
  hovered = id;
  if (id !== null) {
    const m = wireMat(wires[id].color).clone();
    m.emissive = new THREE.Color(0xffaa66);
    m.emissiveIntensity = 0.5;
    wires[id].mesh.material = m;
  }
}

// =====================================================================
// Simulation
// =====================================================================
let speed = 60;
const logItems = [];

const stamp = () => new Date().toLocaleString('sv-SE').slice(0, 16); // 2026-12-28 10:30
function simClock(t, withDate = true) {
  const d = new Date(t * 1000);
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return withDate ? `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${hm}` : hm;
}
function log(msg, kind = '') {
  logItems.unshift({ t: sim.t, msg, kind });
  if (logItems.length > 60) logItems.pop();
  $('log-list').innerHTML = logItems
    .map((i) => `<li class="${i.kind}"><span class="mono">${simClock(i.t)}</span>${i.msg}</li>`)
    .join('');
  // the latest message, shown while the log is folded
  const tmp = document.createElement('div');
  tmp.innerHTML = msg;
  $('log-last').textContent = tmp.textContent;
}

// =====================================================================
// UI panels
// =====================================================================
// the speed of the clock while running (simulated seconds per second); 0 = paused
const SPEEDS = [[1, '×1', tr('Real time')], [60, '1 min/s', tr('One minute per second')], [3600, '1 h/s', tr('One hour per second')], [86400, tr('1 day/s'), tr('One day per second')]];
$('speed').innerHTML = SPEEDS.map(([s, l, t]) => `<option value="${s}" title="${t}">${l}</option>`).join('');
let lastSpeed = 60; // the speed a pause comes back to
function setSpeed(s) {
  speed = s;
  sim.speed = s;
  if (s) lastSpeed = s;
  if (mode !== 'design') $('speed').value = lastSpeed;
  const paused = s === 0;
  $('sim-pause').querySelector('use').setAttribute('href', paused ? '#i-play' : '#i-pause');
  $('sim-pause').title = paused ? tr('Resume (Space)') : tr('Pause (Space)');
  $('sim-pause').setAttribute('aria-label', paused ? tr('Resume') : tr('Pause'));
  document.body.classList.toggle('paused', paused && mode !== 'design');
  savePrefs();
}
// while building, the speed is the one the next Run starts at
$('speed').addEventListener('change', (e) => {
  const s = Number(e.target.value);
  if (mode === 'design') { speedBeforeDesign = lastSpeed = s; savePrefs(); } else setSpeed(s);
  e.target.blur(); // Space pauses again
});
$('sim-pause').addEventListener('click', () => setSpeed(speed === 0 ? lastSpeed : 0));
setSpeed(0); // building: the clock waits for Run

// ---------- properties panel (right): the selection, else the overview ----------
// what the panel shows: a part, a volume, a wire, a perfboard wire, or nothing (overview)
function showProperties(what) {
  if (what !== 'check') tools?.closeCheck();
  if (what === 'overview' && ready) updateSteps();
  $('overview').hidden = what !== 'overview';
  $('board-card').hidden = !(what === 'part' && selected === BOARD_ID && BOARD_ID);
  $('item-opts').hidden = $('item-opts-title').hidden = onBench() || !$('item-opts').children.length; // on the bench, each block has its card
  if (what !== 'part') inspector = null;
  if (what === 'overview') $('info-body').innerHTML = '';
  $('info-scroll').scrollTop = 0;
  renderPartList();
}
// Selection. A click in the scene picks the whole group a thing is in; from
// the inside (the group is open) or from the lists, it picks the thing itself.
const isGroup = (id) => !!id && !comps[id] && !!G.find(groups, id);
function leavesOf(u) { return comps[u] ? [comps[u].dragRoot] : G.leaves(groups, u).filter((id) => comps[id]); }
function pickedRoots(units = picked) { return [...new Set(units.flatMap(leavesOf))].map((id) => comps[id]); }
function boxOf(roots) {
  const b = new THREE.Box3();
  for (const c of roots) b.expandByObject(c.group);
  return b;
}
const nameOf = (u) => (isGroup(u) ? G.find(groups, u).name : comps[u]?.shape ? comps[u].shape.name : partLabel(u));
function unitOf(id) {
  if (mode !== 'design') return id;
  const root = comps[id].dragRoot, u = G.topOf(groups, root, openId);
  return u === root ? id : u;
}
function select(what) {
  let list = [...new Set([].concat(what ?? []))].filter((u) => comps[u] || isGroup(u)); // ids that are not in the scene: left out
  if (list.length > 1) {
    list = [...new Set(list.map((u) => comps[u]?.dragRoot ?? u))]; // what sits on the board goes with it
    list = list.filter((u) => !G.pathTo(groups, G.parentOf(groups, u)?.id).some((g) => list.includes(g.id))); // a group brings its members
  }
  if (!list.length && openId && openId === BOARD_ID) list = [BOARD_ID]; // on its bench: nothing else than the board
  if (list.length) $('toast').classList.add('hide');
  pickMat(false);
  picked = list;
  selected = list.length === 1 && comps[list[0]] ? list[0] : null;
  bench?.pickBlock(null);
  markLabels();
  updateFootprint();
  attachGizmo();
  renderPartList();
  if (!list.length) { showProperties('overview'); return; }
  if (!selected) { showProperties('many'); renderMany(); return; }
  if (comps[selected].shape) { showProperties('shape'); shapeEditor(selected); return; }
  showProperties('part');
  renderInspector(selected);
}
function markLabels() {
  const on = new Set([...picked, ...picked.filter(isGroup).flatMap(leavesOf)]);
  for (const c of Object.values(comps)) {
    c.labelEl?.classList.toggle('sel', on.has(c.id));
    c.tag?.classList.toggle('named', picked.includes(c.id)); // a volume says its name when it is picked: an enclosure has dozens
  }
}
function unpick(id) { if (picked.includes(id)) select(picked.filter((u) => u !== id)); }
function clickThing(id, add = false) { if (add) toggle(unitOf(id)); else select(unitOf(id)); }
function toggle(u) {
  const id = comps[u]?.dragRoot ?? u;
  const now = picked.map((x) => comps[x]?.dragRoot ?? x);
  select(now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
}
// Shift + drag on empty space: everything that is entirely inside the rectangle
function drawBox(d, e) {
  const m = $('marquee');
  m.hidden = false;
  Object.assign(m.style, { left: `${Math.min(d.x, e.clientX)}px`, top: `${Math.min(d.y, e.clientY)}px`, width: `${Math.abs(e.clientX - d.x)}px`, height: `${Math.abs(e.clientY - d.y)}px` });
}
function pickBox(d, e) {
  const [x0, x1] = [d.x, e.clientX].sort((a, b) => a - b), [y0, y1] = [d.y, e.clientY].sort((a, b) => a - b);
  const inside = (c) => {
    const b = boxOf([c]), p = new THREE.Vector3();
    if (b.isEmpty() || !c.group.visible) return false;
    for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
      p.set(x, y, z).project(camera);
      const px = (p.x + 1) / 2 * innerWidth, py = (1 - p.y) / 2 * innerHeight;
      if (p.z > 1 || px < x0 || px > x1 || py < y0 || py > y1) return false;
    }
    return true;
  };
  const got = new Set(Object.values(comps).filter((c) => c.dragRoot === c.id && inside(c)).map((c) => c.id));
  const units = [...new Set([...got].map(unitOf))].filter((u) => leavesOf(u).every((id) => got.has(id)));
  if (units.length) select([...picked, ...units]);
}

// ---- several things, or a group ----
function renderMany() {
  const g = picked.length === 1 ? G.find(groups, picked[0]) : null;
  const roots = pickedRoots(), volumes = roots.filter((c) => c.shape).length;
  const count = G.countText(roots.length - volumes, volumes);
  const size = boxOf(roots).getSize(new THREE.Vector3());
  const ico = (u) => (isGroup(u) ? 'group' : comps[u]?.shape ? 'cube' : CATEGORY_ICON[(comps[u]?.part && lib.meta(comps[u].part).category) || 'prototyping'] || 'chip');
  const rows = (g ? g.members : picked).filter((u) => comps[u] || isGroup(u)).map((u) => `<li data-pick="${esc(u)}" tabindex="0"><svg class="ico"><use href="#i-${ico(u)}"/></svg><span>${esc(nameOf(u))}</span>
      <button class="del" data-out="${esc(u)}" title="${g ? tr('Take it out of the group (it stays where it is)') : tr('Leave it out of the selection')}" aria-label="${tr('Leave out {name}', { name: esc(nameOf(u)) })}"><svg class="ico"><use href="#i-close"/></svg></button></li>`);
  const act = (a, icon, text, title, key = '') => `<button data-act="${a}" title="${title}"><svg class="ico"><use href="#i-${icon}"/></svg><span>${text}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  const host = picked.filter(isGroup);
  $('info-body').innerHTML = `
    <header class="insp-head">
      <span class="sec-ico groups"><svg class="ico"><use href="#i-group"/></svg></span>
      <div>${g ? `<input class="title-input" data-group-name value="${esc(g.name)}" aria-label="${tr('Name of the group')}" spellcheck="false">` : `<h2>${trn(picked.length, '{n} thing', '{n} things')}</h2>`}
        <p class="sub">${g ? tr('Group of {count}', { count }) : count}</p></div>
    </header>
    <ul class="tree many">${rows.join('')}</ul>
    <dl><dt>${tr('Size together (W × D × H)')}</dt><dd class="num-t">${mm(size.x)} × ${mm(size.z)} × ${mm(size.y)} mm</dd></dl>
    <div class="actions">${g ? act('open', 'alone', tr('Open'), tr('Alone on screen, to work on what is inside (Enter, or a double-click)'), 'Enter')
      : act('group', 'group', tr('Group'), tr('Make them one thing, with a name'), 'Ctrl+G')}
      ${!g && host.length === 1 ? act('add-to', 'plus', tr('Add to {name}', { name: esc(nameOf(host[0])) }), tr('Put the others in this group')) : ''}
      ${act('rotate', 'turn', tr('Turn 90°'), tr('Turn them together, a quarter turn'))}
      ${act('duplicate', 'copy', tr('Duplicate'), tr('A copy beside it, without its connections (Ctrl+D)'))}
      ${g ? act('ungroup', 'ungroup', tr('Ungroup'), tr('Its members stay where they are (Ctrl+Shift+G)')) : ''}
      ${act('remove', 'trash', tr('Remove'), tr('Take them out of the project (Delete)'))}</div>`;
}
const taken = (id) => !!comps[id] || !!project.parts[id] || !!G.find(groups, id);
const GROUPS_KEY = skey('groups-v1');
function setGroups(next) { putGroups(next); recordHistory(); }
function putGroups(next) { // checks them too: a part or a volume may be gone
  groups = G.clean(next, (id) => !!comps[id]);
  localStorage.setItem(GROUPS_KEY, JSON.stringify(groups));
  if (openId && openId !== BOARD_ID && !G.find(groups, openId)) openThing(null);
  refreshView();
  renderCrumb();
  renderPartList();
}
function makeGroup(units = picked, name = null) {
  units = [...new Set(units.map((u) => comps[u]?.dragRoot ?? u))];
  if (units.length < 2) throw new Error(tr('pick at least two things first: Shift + click them, or Shift + drag around them'));
  let n = 1;
  while (taken(`group-${n}`) || groups.some((g) => g.name === tr('Group {n}', { n }))) n++;
  const id = G.freshId(name || tr('Group {n}', { n }), taken);
  setGroups(G.make(groups, id, name || tr('Group {n}', { n }), units));
  select(id);
  return id;
}
function groupPicked() {
  try { makeGroup(); } catch (err) { flash(`${err.message[0].toUpperCase()}${err.message.slice(1)}.`); return; }
  $('info-body').querySelector('[data-group-name]')?.select(); // the name can be typed at once
}
function ungroup(ids = picked.filter(isGroup)) {
  if (!ids.length) return;
  const members = ids.flatMap((id) => G.find(groups, id).members);
  setGroups(ids.reduce((l, id) => G.ungroup(l, id), groups));
  select(members);
}

// ---- opening: a group, or the perfboard, alone on screen. Only a way to look:
// nothing moves, nothing is saved, the checks still see the whole scene ----
let openBack = null; // the camera to come back to
function inView(c) { return flipPose ? c.dragRoot === BOARD_ID : guideShown ? !!c.shape || guideShown.has(c.dragRoot) : !openIds || openIds.has(c.dragRoot); }
function wireInView(w) { return !flipPose && (!guideShown || [...wireRoots(w)].every((id) => guideShown.has(id))) && (!openIds || [...wireRoots(w)].every((id) => openIds.has(id))); }
function placeInView(c) {
  if (c.dragRoot !== c.id) return;
  const wanted = !c.reference || (showRefs && !guide?.open) || !!openIds?.has(c.id), on = inView(c);
  c.group.visible = wanted && on;
  c.group.userData.viewOff = wanted && !on; // hidden by the view only: still there for the checks (js/agent.js)
}
function refreshView() {
  openIds = openId ? new Set(leavesOf(openId)) : null;
  for (const c of Object.values(comps)) placeInView(c);
  const desk = !flipPose && !openIds && !guide?.open; // the guide shows the build, nothing around it
  deskClock.group.visible = room.group.visible = desk && showRefs;
  if (sheet) sheet.group.visible = desk;
  if (!desk) pickMat(false);
  litMat();
  for (const w of wires) {
    const on = showWires && wireInView(w);
    if (w.kind !== 'usb') w.mesh.visible = on;
    for (const h of w.housings) if (h) h.visible = on && !!h.userData.needed;
  }
}
function openThing(id, { fly = true } = {}) {
  id = id || null;
  if (id && !isGroup(id) && id !== BOARD_ID) throw new Error(`${id} is not a group (nor the perfboard)`);
  if (id === openId) return;
  if (flipPose) unlayBoard();
  if (id && !openId) openBack = { pos: camera.position.clone(), target: controls.target.clone() };
  const left = openId;
  openId = id;
  if (id && id === BOARD_ID) { if (mode !== 'design') setMode('design'); layBoard(); }
  refreshView();
  renderCrumb();
  select(!id && left && left !== BOARD_ID && mode === 'design' ? unitOfLeft(left) : null); // back outside: what was open is picked
  updateDesignUi();
  bench?.refresh();
  if (libOpen) filterLibrary();
  updatePlaces();
  if (id) { if (fly) goView(frameOf(pickedRoots([id]), id === BOARD_ID ? VIEW_TOP.pos.clone() : undefined)); }
  else if (openBack) {
    if (fly) goView(openBack); else { camAnim = null; camera.position.copy(openBack.pos); controls.target.copy(openBack.target); controls.update(); }
    openBack = null;
  }
}
const unitOfLeft = (id) => (comps[id] || isGroup(id) ? G.topOf(groups, id) : null);
const goUp = () => openThing(G.parentOf(groups, openId)?.id); // one level out
function openFrom(id) {
  const u = unitOf(id);
  if (isGroup(u)) openThing(u);
  else if (BOARD_ID && comps[id].dragRoot === BOARD_ID) openThing(BOARD_ID);
  else return;
  gestures.did('open');
}
// a new part or volume goes in the group that is open
function joinOpen(id) {
  if (openId && openId === BOARD_ID) openThing(null);
  else if (openId) setGroups(G.moveTo(groups, openId, [id]));
}
function frameOf(roots, dir = camera.position.clone().sub(controls.target)) {
  const ball = boxOf(roots).getBoundingSphere(new THREE.Sphere());
  const narrow = Math.max(1, 0.72 * innerHeight / Math.max(200, freeWidth)); // the panels leave little room: further away
  const d = THREE.MathUtils.clamp((ball.radius * 1.5 * narrow) / Math.sin(camera.fov * D2R / 2), controls.minDistance, controls.maxDistance);
  return { target: ball.center, pos: ball.center.clone().addScaledVector(dir.normalize(), d) };
}
function renderCrumb() {
  document.body.classList.toggle('opened', !!openId);
  $('crumb').hidden = !openId;
  if (!openId) return;
  const path = isGroup(openId) ? G.pathTo(groups, openId) : [...G.pathTo(groups, G.parentOf(groups, openId)?.id), { id: openId, name: partLabel(openId) }];
  const chev = '<svg class="ico"><use href="#i-chev-down"/></svg>';
  $('crumb').innerHTML = `<button data-open="" title="${tr('Back to the whole scene')}">${esc(project.name)}</button>${path.map((g, i) => chev + (i < path.length - 1 ? `<button data-open="${esc(g.id)}">${esc(g.name)}</button>` : `<b>${esc(g.name)}</b>`)).join('')}<button class="cap-icon" data-open="${esc(path.at(-2)?.id || '')}" title="${tr('Close it (Esc)')}" aria-label="${tr('Close')}"><svg class="ico"><use href="#i-close"/></svg></button>`;
}
$('crumb').addEventListener('click', (e) => { const b = e.target.closest('[data-open]'); if (b) openThing(b.dataset.open); });

// ---- one or several things: turn, copy, remove ----
function saveMoved(roots) {
  if (roots.some((c) => !c.shape)) saveLayout();
  if (roots.some((c) => c.shape)) saveShapes();
}
function settle(roots) { // things have moved: everything follows
  rebuildWiresFor(roots.length === 1 ? roots[0].id : null);
  updateFootprint();
  updateDesignUi();
  saveMoved(roots);
}
function turnAround(roots, axis, angle) { // around their common centre
  const c = boxOf(roots).getCenter(new THREE.Vector3()).round();
  const by = new THREE.Matrix4().makeTranslation(c).multiply(new THREE.Matrix4().makeRotationAxis(axis, angle)).multiply(new THREE.Matrix4().makeTranslation(c.clone().negate()));
  for (const r of roots) { r.group.updateMatrix(); setPose(r, by.clone().multiply(r.group.matrix)); }
  settle(roots);
}
// a part leaves the project with its connections; the perfboard, with its blocks
function removeFrom(pr, id) {
  const env = wiringEnv();
  if (id === BOARD_ID) for (const it of Object.keys(pr.parts[id].items)) { if (pr.parts[id].items[it]) removeItem(pr, env, it); }
  else disconnectPart(pr, env, id);
  delete pr.parts[id];
}
async function removeThings(units = picked) {
  if (units.length === 1 && units[0] !== BOARD_ID && BOARD_ID && comps[units[0]]?.dragRoot === BOARD_ID) { await takeOff(units[0]); return; } // the module, not the board under it
  const roots = pickedRoots(units);
  const parts = roots.filter((c) => !c.shape).map((c) => c.id), volumes = roots.filter((c) => c.shape).map((c) => c.id);
  if (!parts.length && !volumes.length) return;
  if (parts.includes(BOARD_ID) && Object.keys(BOARD_DEF.items).length) {
    const n = Object.keys(BOARD_DEF.items).length;
    if (await confirmDialog({ title: tr('Remove the perfboard?'), text: trn(n, 'What is mounted on it goes too ({n} block), with the connections that go through it.', 'What is mounted on it goes too ({n} blocks), with the connections that go through it.'), actions: [{ id: 'yes', label: tr('Remove it'), primary: true }] }) !== 'yes') return;
  }
  const what = units.length === 1 ? nameOf(units[0]) : trn(parts.length + volumes.length, '{n} thing', '{n} things');
  const drop = () => { volumes.forEach(dropShape); setGroups(groups); if (volumes.length) saveShapes(); };
  select(null);
  try {
    if (parts.length) await editProject((pr) => { for (const id of parts) removeFrom(pr, id); }, drop);
    else drop();
  } catch (err) { flash(tr('Cannot remove {what}: {error}.', { what, error: err.message })); return; }
  const one = parts.length + volumes.length === 1;
  flash(one ? tr('{what} removed. Ctrl+Z brings it back.', { what }) : tr('{what} removed. Ctrl+Z brings them back.', { what }), 'ok');
}
async function duplicateThings(units = picked) {
  const roots = pickedRoots(units).filter((c) => c.id !== BOARD_ID);
  if (!roots.length) { if (units.length) flash(units.length === 1 && units[0] !== BOARD_ID ? tr('What is mounted on the perfboard is not duplicated: add another one from the library (A).') : tr('A project has one perfboard at most: it cannot be duplicated.')); return []; }
  const ids = new Map(), used = new Set(), labels = new Set(Object.keys(project.parts).map(partLabel));
  const parts = roots.filter((c) => !c.shape), volumes = roots.filter((c) => c.shape), by = [15, 0, 15];
  for (const c of parts) {
    const base = c.id.replace(/-\d+$/, '');
    let n = 2;
    while (taken(`${base}-${n}`) || used.has(`${base}-${n}`)) n++;
    ids.set(c.id, `${base}-${n}`);
    used.add(`${base}-${n}`);
  }
  const nextLabel = (id) => {
    const base = partLabel(id).replace(/ \d+$/, '');
    let n = 2;
    while (labels.has(`${base} ${n}`)) n++;
    labels.add(`${base} ${n}`);
    return `${base} ${n}`;
  };
  const place = () => {
    for (const c of parts) if (partOptions[c.id]) partOptions[ids.get(c.id)] = structuredClone(partOptions[c.id]);
    applyPartOptions();
    for (const c of parts) {
      const g = comps[ids.get(c.id)].group;
      g.position.copy(c.group.position).add(new THREE.Vector3(...by));
      g.quaternion.copy(c.group.quaternion);
    }
    const all = shapesData();
    for (const c of volumes) {
      const { id, ...def } = structuredClone(all.find((d) => d.id === c.id));
      ids.set(id, addShape({ ...def, name: tr('{name} (copy)', { name: def.name }), p: def.p.map((v, i) => v + by[i]) }).id);
    }
    let next = groups;
    for (const u of units) {
      if (isGroup(u)) next = G.duplicate(next, u, ids, taken);
      const parent = G.parentOf(groups, comps[u]?.dragRoot ?? u);
      const copy = ids.get(comps[u]?.dragRoot ?? u);
      if (parent && copy) next = G.moveTo(next, parent.id, [copy]);
    }
    setGroups(next);
    if (volumes.length) saveShapes();
  };
  const r1 = (v) => Math.round(v * 10) / 10;
  try {
    if (parts.length) {
      await editProject((pr) => {
        for (const c of parts) {
          const g = c.group;
          pr.parts[ids.get(c.id)] = { ...structuredClone(pr.parts[c.id]), label: nextLabel(c.id),
            home: { p: g.position.toArray().map((v, i) => r1(v + by[i])), r: toDeg([g.rotation.x, g.rotation.y, g.rotation.z]).map(r1) } };
        }
      }, () => { place(); select(units.map((u) => ids.get(comps[u]?.dragRoot ?? u))); });
    } else { place(); select(units.map((u) => ids.get(u))); }
  } catch (err) { flash(tr('Cannot duplicate: {error}.', { error: err.message })); return []; }
  const added = picked.map((u) => esc(nameOf(u))).join(', ');
  log(parts.length ? tr('{added} added, without connections.', { added }) : tr('{added} added.', { added }), 'ok');
  return picked;
}

// ---- the pose, typed: millimetres and degrees, on the axes of the handle ----
function poseHtml(id) {
  if (mode !== 'design' || comps[id].dragRoot !== id || flipPose) return '';
  const row = (k, name, step, unit) => `<span>${name}</span>${['x', 'y', 'z'].map((a) => `<input type="number" step="${step}" data-pose="${k}${a}" aria-label="${name} ${a.toUpperCase()} (${unit})">`).join('')}`;
  return `<section class="insp-sec pose"><h3 title="${tr('Y is up, the mat is at 0. The point measured is the origin of the part, not always its centre.')}">${tr('Pose')} <small>${tr('mm and degrees')}</small></h3>
    <div class="pose-grid"><span></span><b class="ax-x">X</b><b class="ax-y">Y</b><b class="ax-z">Z</b>${row('p', tr('Position'), 1, 'mm')}${row('r', tr('Angle'), 15, '°')}</div></section>`;
}
function updatePose() {
  const g = selected && comps[selected]?.group;
  if (!g || flipPose) return;
  for (const i of $('info-body').querySelectorAll('[data-pose]')) {
    if (i === document.activeElement && tc && !tc.dragging && !drag) continue; // being typed
    const [k, a] = i.dataset.pose;
    i.value = +(k === 'p' ? g.position[a] : g.rotation[a] / D2R).toFixed(1) + 0;
  }
}
$('info').addEventListener('change', (e) => {
  const [k, a] = e.target.dataset?.pose || [];
  if (!k || !selected) return;
  const c = comps[selected], v = parseFloat(e.target.value);
  if (Number.isFinite(v)) {
    const was = backOf([c]);
    if (k === 'p') c.group.position[a] = v; else c.group.rotation[a] = v * D2R;
    if (holdBack([c], was)) e.target.blur(); // the field shows where it stopped
    settle([c]);
  } else { e.target.blur(); updatePose(); }
});
// which group it is in, for a single part or volume
function groupLine(id) {
  const g = mode === 'design' && G.parentOf(groups, id);
  return g ? `<p class="in-group"><svg class="ico"><use href="#i-group"/></svg><button class="link" data-act="pick-group" title="${tr('Pick the whole group')}">${esc(g.name)}</button><button class="link" data-act="leave" title="${tr('It stays where it is')}">${tr('Take it out')}</button></p>` : '';
}

// The inspector (right): what the part is, then what can be changed on it:
// its options (how the real part is made or mounted, saved with the variant)
// and its simulation (what happens to it: the mug's drink, the USB cable, a
// switch; readouts live), then the actions; the details fold under About.
const CATEGORY_ICON = { boards: 'chip', displays: 'screen', sensors: 'gauge', power: 'battery', switches: 'switch', reference: 'mug', prototyping: 'board' };
let inspector = null; // the simulation block of the inspector, refreshed with the clock
let aboutOpen = false;
function renderInspector(id) {
  inspector = null;
  const inf = projectInfo(id) || genericInfo(id);
  const meta = (comps[id].part && lib.meta(comps[id].part)) || {};
  const icon = CATEGORY_ICON[meta.category] || (id === BOARD_ID ? 'board' : 'chip');
  const actions = [];
  if (comps[id].dragRoot === id && !onBench()) actions.push(`<button data-act="rotate" title="${mode === 'design' ? tr('Turn it a quarter turn') : tr('Turn it a quarter turn (R)')}"><svg class="ico"><use href="#i-turn"/></svg><span>${tr('Turn 90°')}</span></button>`);
  if (project.parts[id] && id !== BOARD_ID && store.server && mode === 'design') actions.push(`<button data-act="duplicate" title="${tr('A copy beside it, without its connections (Ctrl+D)')}"><svg class="ico"><use href="#i-copy"/></svg><span>${tr('Duplicate')}</span></button>`);
  if (id === BOARD_ID && mode === 'design' && openId !== BOARD_ID) actions.push(`<button data-act="open" title="${tr('Alone on screen, to place its blocks and draw its wires (B, or a double-click)')}"><svg class="ico"><use href="#i-alone"/></svg><span>${tr('Open')}</span></button>`);
  if (id !== BOARD_ID && comps[id].dragRoot === BOARD_ID && mode === 'design') { // mounted on the board: that is where it is worked on
    actions.push(`<button data-act="on-board" title="${tr('Its holes, its wires, and taking it off')}"><svg class="ico"><use href="#i-board"/></svg><span>${tr('Show on the perfboard')}</span></button>`);
    if (store.server) actions.push(`<button data-act="remove" title="${tr('Off the board and out of the project, with its connections (Delete)')}"><svg class="ico"><use href="#i-trash"/></svg><span>${tr('Remove')}</span></button>`);
  }
  if (project.parts[id] && meta.footprint && store.server && mode === 'design') actions.push(`<button data-act="mount" title="${tr('In the holes of the perfboard, with the same connections')}"><svg class="ico"><use href="#i-board"/></svg><span>${tr('Put it on the perfboard')}</span></button>`);
  if (project.parts[id] && store.server && mode === 'design') actions.push(`<button data-act="remove-part" title="${tr('Take this part out of the project (dryfit.json), with its wires (Delete)')}"><svg class="ico"><use href="#i-trash"/></svg><span>${tr('Remove')}</span></button>`);
  const declared = meta.options || {};
  const eff = optionsOf(id);
  const optsHtml = Object.entries(declared).map(([k, o]) => `
    <label class="part-opt"><span title="${esc(o.help || '')}">${esc(tr(k.charAt(0).toUpperCase() + k.slice(1)))}</span>
      <select data-opt="${esc(k)}">${(o.values || []).map((v) => `<option value="${esc(v)}" ${v === (eff[k] ?? o.default) ? 'selected' : ''}>${esc(tr(o.labels?.[v] || v))}</option>`).join('')}</select></label>`).join('');
  const inst = sim.parts[id];
  // the e-paper's picture stays in the live readouts (a canvas is in one place only)
  const simulated = inst && (inst.controls?.length || (inst.readouts?.(sim) || []).some((r) => !r.canvas));
  const rows = inf.rows || [];
  $('info-body').innerHTML = `
    <header class="insp-head">
      <span class="sec-ico parts"><svg class="ico"><use href="#i-${icon}"/></svg></span>
      <div><h2>${inf.title}</h2><p class="sub">${inf.sub}</p></div>
    </header>
    ${groupLine(id)}
    ${optsHtml ? `<section class="insp-sec"><h3 title="${tr("How the real part is made or mounted. Saved with the variant; the project's choice is the default.")}">${tr('Options')}</h3>${optsHtml}</section>` : ''}
    ${simulated ? `<section class="insp-sec"><h3 title="${tr('What happens to the part in the simulation')}">${tr('Simulation')} ${mode === 'design' ? `<small>${tr('paused, press Run')}</small>` : `<small class="live">${tr('live')}</small>`}</h3><div class="insp-sim"></div></section>` : ''}
    ${meta.standin && store.server && mode === 'design' ? `<section class="insp-sec"><h3 title="${tr('A plain block of the right size, with its pins')}">${tr('Stand-in')}</h3><p class="muted small">${tr('It connects and it takes its room. The simulation and the pictures need the real part.')}</p>
      <div class="actions"><button data-act="standin" title="${tr('Its name, its size, its pins')}"><svg class="ico"><use href="#i-ruler"/></svg><span>${tr('Change it')}</span></button><button data-act="swap" title="${tr('A part of the library in its place, with the same connections')}"><svg class="ico"><use href="#i-revert"/></svg><span>${tr('Replace it')}</span></button></div></section>` : ''}
    ${poseHtml(id)}
    ${actions.length ? `<div class="actions">${actions.join('')}</div>` : ''}
    ${inf.tip ? `<p class="hint-line"><svg class="ico"><use href="#i-bulb"/></svg><span>${inf.tip}</span></p>` : ''}
    ${meta.offGrid && BOARD_ID && project.parts[id] && mode === 'design' ? `<p class="muted small">${esc(meta.offGrid)}</p>` : ''}
    ${rows.length ? `<details class="insp-about" ${aboutOpen ? 'open' : ''}><summary><span>${tr('About this part')}</span><svg class="ico chev"><use href="#i-chev-down"/></svg></summary>
      <dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></details>` : ''}`;
  if (simulated) inspector = mountPart($('info-body').querySelector('.insp-sim'), inst, sim, { canvas: false });
  $('info-body').querySelector('.insp-about')?.addEventListener('toggle', (e) => { aboutOpen = e.target.open; });
  updatePose();
}
// what the project says about a part or a board item (dryfit.json "info")
function projectInfo(id) {
  return project.parts[id]?.info || BOARD_DEF?.items?.[id]?.info || null;
}
// how a wire is made, as the info panel says it
const WIRE_KIND = {
  jst: tr('Wires crimped in a JST PH plug, on the connector of the board'),
  ribbon: tr('Screen ribbon: locking JST on the screen side, female Dupont on the board side.'),
  dupont: tr('Female-female Dupont wire: plugs onto a 2.54 mm male pin, no soldering.'),
  solder: tr('Flexible wire soldered at both ends: solid, it does not come loose.'),
  usb: tr('USB-C cable: powers the charger, which charges the cell.'),
  ribbonAngle: tr('Screen ribbon: JST on the screen side, female Dupont on the board side on a 90° header (the plugs lie flat).'),
  ribbonSolder: tr('Screen ribbon: JST on the screen side, wires soldered straight into the board (the lowest, but harder to take apart).'),
  dupontAngle: tr('Female-female Dupont wire on a 90° header: the plugs lie flat at the edge of the board.'),
};
// what the info panel says about a part that has no hand-written text: its library entry
function genericInfo(id) {
  const c = comps[id], it = BOARD_DEF?.items?.[id];
  const meta = (c?.part && lib.meta(c.part)) || (it?.part && lib.meta(it.part)) || {};
  const pins = Object.keys(meta.pins || {});
  return {
    title: c?.labelEl?.textContent || it?.label || it?.name || id,
    sub: (meta.standin && `${project.library[meta.id].size.join(' × ')} mm`) || meta.name || (it ? KIND_TEXT[it.kind] : ''),
    rows: [
      ...(meta.description ? [[tr('Description'), meta.description]] : []),
      ...(pins.length ? [[tr('Pins'), pins.join(' · ')]] : []),
      ...(meta.id ? [[tr('Library part'), meta.id]] : []),
    ],
  };
}
// how a cable is really made: a Dupont or ribbon cable ending on a board header
// becomes a right-angle plug or soldered wires, after that header's 'conn' option
function wireRealisation(w) {
  const item = boardItemOf(w);
  const conn = (item && layout?.items[item]?.conn) || 'dupont';
  if (conn === 'jst') return 'jst';
  if (w.kind === 'ribbon' && conn !== 'dupont') return conn === 'angle' ? 'ribbonAngle' : 'ribbonSolder';
  if (w.kind === 'dupont' && conn !== 'dupont') return conn === 'angle' ? 'dupontAngle' : 'solder';
  return w.kind;
}
const KINDS = { dupont: mark('Dupont wire'), ribbon: mark('Ribbon cable'), solder: mark('Soldered wire') }; // in English in the labels of dryfit.json
const CABLE_COLORS = ['#d62c1a', '#1d1d1f', '#f1c40f', '#2f80ed', '#27ae60', '#e67e22', '#8e44ad', '#f2f2f2'];
let cable = null; // the wire on screen: its index
function selectWire(i) {
  select(null);
  showProperties('wire');
  cable = i;
  const w = wires[i];
  const hex = `#${w.color.toString(16).padStart(6, '0')}`;
  const kind = wireRealisation(w);
  let label = w.label || `${w.from.join('.')} → ${w.to ? w.to.join('.') : ''}`;
  const cut = kind === 'solder' && w.kind === 'dupont'; // its plug on the board side is cut off, and the wire soldered there
  const can = w.to && store.server && mode === 'design' && KINDS[w.kind], mates = can ? harnessOf(i).length : 0;
  $('info-body').innerHTML = `
    <h2><span class="swatch" style="background:${hex}"></span>${esc(label)}</h2>
    <p class="sub">${cut ? tr('Dupont wire with one plug cut off: that end is soldered on the perfboard, the other one plugs on.') : WIRE_KIND[kind] || kind}</p>
    <dl><dt>${tr('From')}</dt><dd class="mono">${esc(w.from.join('.'))}</dd><dt>${tr('To')}</dt><dd class="mono">${esc(w.to ? w.to.join('.') : '—')}</dd>
    ${w.curve ? `<dt>${tr('Length')}</dt><dd class="mono">${fr(w.curve.getLength() / 10)} cm</dd>` : ''}</dl>
    ${can ? `<section class="insp-sec"><h3>${tr('Cable')}</h3>
      <label class="part-opt"><span>${tr('Kind')}</span><select data-cable-kind>${Object.entries(KINDS).map(([k, t]) => `<option value="${k}" ${k === w.kind ? 'selected' : ''}>${tr(t)}</option>`).join('')}</select></label>
      ${w.kind !== 'solder' && ['solder', 'ribbonSolder'].includes(kind) ? `<p class="muted small">${tr('Its connector on the perfboard is soldered, so this one is too: click the connector on the perfboard to plug it instead.')}</p>` : ''}
      ${mates > 1 ? `<p class="muted small">${tr('The {mates} wires between these two parts change together.', { mates })}</p>` : ''}
      <div class="swatches">${CABLE_COLORS.map((c) => `<button data-cable-color="${c}" aria-label="${tr('Colour {c}', { c })}" style="background:${c}" class="${c === hex ? 'on' : ''}"></button>`).join('')}</div></section>
      <div class="actions"><button data-act="cut-cable" title="${tr('On the blueprint too')}"><svg class="ico"><use href="#i-trash"/></svg><span>${tr('Remove this connection')}</span></button></div>` : ''}`;
}
// the wires that make one cable with this one: same kind, between the same two parts (and the same connector)
function harnessOf(i, list = project.wires) {
  const ends = (w) => [w.from, w.to].filter(Boolean).map(([id, a]) => (id === BOARD_ID ? `${id}.${a.split('.')[0]}` : id)).sort().join('|');
  return list.map((w, k) => k).filter((k) => list[k].kind === list[i].kind && ends(list[k]) === ends(list[i]));
}
// a wire on screen → its place in the project (a wire whose end is gone is not on screen)
const projectWire = (i) => project.wires.findIndex((w) => JSON.stringify([w.from, w.to]) === JSON.stringify([wires[i].from, wires[i].to]));
async function setWireKind(k, { kind, color }) { // k: in project.wires
  if (kind && !KINDS[kind]) throw new Error(`a cable is ${Object.keys(KINDS).join(', ')}`);
  await editProject((pr) => {
    if (color) pr.wires[k].color = color;
    if (!kind) return;
    for (const n of harnessOf(k, pr.wires)) {
      const { id, from, to, color: c, label } = pr.wires[n];
      pr.wires[n] = { ...(id ? { id } : {}), from, to, kind,
        ...(kind === 'solder' ? { style: 'floor' } : kind === 'ribbon' ? { radius: 0.48, housingB: true, lift: 4, sag: 0.1 } : { radius: 0.62, housingA: true, housingB: true, lift: 6, sag: 0.16 }),
        color: c, ...(label ? { label: label.replace(/^(Dupont F-F|Dupont wire|Ribbon cable|Screen ribbon|Soldered wire)/, KINDS[kind]) } : {}) };
    }
  });
}
async function editCable(what) {
  const i = cable;
  try { await setWireKind(projectWire(i), what); } catch (err) { flash(`${err.message}.`); }
  selectWire(i);
}

// ---- a wire under the board ----
let underWire = null;
function selectUnderside(o) {
  select(null);
  showProperties('wire');
  const nc = BOARD_DEF.netColors?.[o.userData.net] ?? '#c9cdd1';
  const hex = typeof nc === 'string' ? nc : `#${nc.toString(16).padStart(6, '0')}`;
  const run = underWire = o.userData.run, net = BOARD_DEF.nets?.[run.net], hand = board.under.hand.has(run.net);
  const can = store.server && mode === 'design' && net, two = net?.pins.length === 2;
  $('info-body').innerHTML = `
    <h2><span class="swatch" style="background:${hex}"></span>${esc(o.userData.underside)}</h2>
    <p class="sub">${o.userData.bare
      ? tr('Bare tinned wire under the board: short and straight, it crosses no other pad.')
      : tr('Thin insulated wire under the board: it can cross the others without a short.')}</p>
    ${net ? `<dl><dt>${tr('Connection')}</dt><dd>${tr('{name}, {n} pins', { name: esc(net.name), n: net.pins.length })}</dd><dt>${tr('Its wires')}</dt><dd>${hand ? tr('Drawn by hand') : tr('Automatic, from pin to nearest pin')}</dd></dl>` : ''}
    ${can ? `<div class="actions">
      ${hand ? `<button data-act="auto-net" title="${tr('Forget the wires drawn by hand for this connection')}"><svg class="ico"><use href="#i-revert"/></svg><span>${tr('Back to automatic')}</span></button>` : ''}
      <button data-act="cut-run"><svg class="ico"><use href="#i-trash"/></svg><span>${two && !Array.isArray(run.a) && !Array.isArray(run.b) ? tr('Remove this connection') : tr('Remove this wire')}</span></button></div>
      <p class="hint-line"><svg class="ico"><use href="#i-bulb"/></svg><span>${tr('To send it another way, draw it again from pin to pin: click bare holes on the way to turn a corner.')}</span></p>` : ''}`;
}
$('cable-list').addEventListener('click', (e) => { const li = e.target.closest('[data-wire]'); if (li) selectWire(+li.dataset.wire); });
$('cable-list').addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset.wire) { e.preventDefault(); selectWire(+e.target.dataset.wire); } });
const setRuns = (l, runs) => { if (runs.length) l.runs = runs; else delete l.runs; };
function autoNet(net) {
  const name = BOARD_DEF.nets[net].name;
  changeLayout((l) => setRuns(l, PB.forgetRuns(l, board.holes, BOARD_DEF.nets, net)));
  select(null);
  flash(tr('{name} is wired automatically again.', { name }), 'ok');
}
async function cutUnder() {
  const run = underWire, net = BOARD_DEF.nets[run.net];
  if (net.pins.length === 2 && !Array.isArray(run.a) && !Array.isArray(run.b)) { await cutConnection(`@${run.a}`); return; }
  changeLayout((l) => setRuns(l, PB.cutRun(l, board.holes, BOARD_DEF.nets, run)));
  select(null);
  if (board.under.issues.some((x) => x.kind === 'open' && x.net === run.net)) flash(tr('{name} is no longer joined everywhere: draw the missing wire, or press Back to automatic in the list on the right.', { name: net.name }));
}
async function cutConnection(key) {
  try { const r = await disconnectPin(key); select(null); flash(tr('{text}. Ctrl+Z brings it back.', { text: r.text }), 'ok'); } catch (err) { flash(`${err.message}.`); }
}

// ---- a block of the perfboard, on its bench ----
const KIND_TEXT = { module: tr('Module on the perfboard'), header: tr('Pin header for a cable'), pads: tr('Solder pads for wires'), passives: tr('Component soldered on the perfboard') };
function selectBlock(id) {
  if (!BOARD_DEF?.items?.[id]) return;
  select(comps[id]?.dragRoot === BOARD_ID ? id : BOARD_ID);
  showProperties('block');
  bench.pickBlock(id);
  renderBlock(id);
}
function renderBlock(id) {
  const it = BOARD_DEF.items[id], info = describeItems({ [id]: it })[id], at = layout.items[id]?.at;
  if (!it || !info || !at) return;
  const names = Array.isArray(it.pins) ? it.pins : Object.keys(it.pins || {});
  const value = it.kind === 'passives' && it.parts?.length === 1 ? it.value ?? it.parts[0].value ?? '' : null;
  const own = it.kind === 'header' || it.kind === 'pads', opt = itemOption(it);
  const choices = it.kind === 'module' ? Object.entries(lib.meta(it.part).options || {}) : [], eff = optionsOf(id);
  const faces = it.kind === 'module' && lib.meta(it.part).footprint.faces;
  const pins = Object.keys(info.pinOffsets).map((p) => [p, bench.goesTo(`${id}.${p}`)]).filter(([, g]) => g || own);
  const act = (a, icon, text, title, key = '') => `<button data-block-act="${a}" title="${title}"><svg class="ico"><use href="#i-${icon}"/></svg><span>${text}</span>${key ? `<kbd>${key}</kbd>` : ''}</button>`;
  $('info-body').innerHTML = `
    <header class="insp-head"><span class="sec-ico parts"><svg class="ico"><use href="#i-${it.kind === 'module' ? 'chip' : own ? 'cable' : 'board'}"/></svg></span>
      <div><h2>${esc(itemTitle(itemName(id)))}</h2><p class="sub">${KIND_TEXT[it.kind === 'module' && !opt ? 'passives' : it.kind]}</p></div></header>
    ${value !== null ? `<label class="part-opt"><span>${tr('Value')}</span><input class="text" data-block-value value="${esc(value)}" spellcheck="false"></label>` : ''}
    ${opt ? `<label class="part-opt"><span>${it.kind === 'module' ? tr('Mounted') : tr('Cable end')}</span><select data-block-opt="${opt[0]}">${opt[1].map(([v, t]) => `<option value="${v}" ${v === (layout.items[id]?.[opt[0]] ?? opt[1][0][0]) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    ${faces ? `<label class="part-opt"><span title="${tr('The header is soldered on either face: it changes the order of its pins on the board')}">${tr('Which way up')}</span><select data-block-opt="face">${faces.map(([v, t]) => `<option value="${v}" ${v === PB.faceOf(lib.meta(it.part).footprint, layout.items[id]) ? 'selected' : ''}>${t}</option>`).join('')}</select></label>` : ''}
    ${choices.map(([k, o]) => `<label class="part-opt"><span title="${esc(o.help || '')}">${esc(tr(k[0].toUpperCase() + k.slice(1)))}</span><select data-block-choice="${esc(k)}">${(o.values || []).map((v) => `<option value="${esc(v)}" ${v === (eff[k] ?? o.default) ? 'selected' : ''}>${esc(tr(o.labels?.[v] || v))}</option>`).join('')}</select></label>`).join('')}
    ${own && !it.auto ? `<label class="part-opt"><span>${tr('Pins')}</span><input class="text" data-block-pins value="${esc(names.join(', '))}" title="${tr('Their names, separated by commas: add or remove some')}" spellcheck="false"></label>` : ''}
    ${own && it.auto ? `<p class="muted small">${tr('Made by dryfit for a part you connected: its pins follow the blueprint.')}</p>` : ''}
    <div class="part-opt"><span>${tr('First hole')}</span><span class="pair"><input type="number" data-block-at="0" value="${at[0] + 1}" aria-label="${tr('Column')}"><input type="number" data-block-at="1" value="${at[1] + 1}" aria-label="${tr('Row')}"></span></div>
    ${pins.length ? `<section class="insp-sec"><h3>${tr('Connected to')}</h3><table class="pins-table"><tbody>${pins.map(([p, g]) => `<tr><td>${esc(p)}</td><td>${esc(g || tr('nothing yet'))}</td></tr>`).join('')}</tbody></table></section>` : `<p class="muted small">${tr('Not connected yet. Press C, then click one of its pins.')}</p>`}
    <div class="actions">${act('turn', 'turn', tr('Turn 90°'), tr('A quarter turn'), 'R')}
      ${it.kind === 'module' && store.server ? act('off', 'back', tr('Loose on the mat'), tr('Off the perfboard, with the same connections')) : ''}
      ${store.server ? act('remove', 'trash', tr('Remove'), tr('Off the board and out of the project, with its connections'), 'Del') : ''}</div>`;
}
function keepOnBoard(l, id) { // a block that is moved or turned stays within the holes
  const { w, h } = PB.describeItems({ [id]: BOARD_DEF.items[id] }, lib, l)[id], it = l.items[id];
  it.at = [Math.min(Math.max(it.at[0], 0), Math.max(0, l.cols - w)), Math.min(Math.max(it.at[1], 0), Math.max(0, l.rows - h))];
}
function turnBlock(id) {
  changeLayout((l) => { const rot = ((l.items[id].rot || 0) + 1) % 4; if (rot) l.items[id].rot = rot; else delete l.items[id].rot; keepOnBoard(l, id); });
  renderBlock(id);
  bench.draw();
}
async function takeOff(id) {
  const name = itemName(id);
  try { await editProject((pr) => removeItem(pr, wiringEnv(), id)); } catch (err) { flash(tr('Cannot remove it: {error}.', { error: err.message })); return; }
  select(null);
  flash(tr('{name} removed from the perfboard. Ctrl+Z brings it back.', { name }), 'ok');
}
// value: '4.7k' · pins: ['VCC', 'GND'] · label · options: those of a module's part
async function editItem(id, { value, pins, label, options }) {
  if (!BOARD_DEF?.items?.[id]) throw new Error(`nothing called ${id} on the perfboard`);
  await editProject((pr) => {
    const it = pr.parts[BOARD_ID].items[id];
    if (label !== undefined) it.label = label;
    if (options) {
      const known = (it.kind === 'module' && lib.meta(it.part).options) || {}, bad = Object.keys(options).filter((k) => !known[k]);
      if (bad.length) throw new Error(`${id} has no option ${bad.join(', ')} (options: ${Object.keys(known).join(', ') || 'none'})`);
      it.options = { ...(it.options || {}), ...options };
    }
    if (value !== undefined) {
      if (it.kind !== 'passives' || it.parts.length !== 1) throw new Error(`${id} has no value to set`);
      const o = it.parts[0].type === 'resistor' ? PB.ohms(value) : null;
      if (it.parts[0].type === 'resistor' && !o) throw new Error(tr('{value} is not a resistance (try 4.7k, 10 kΩ, 1M)', { value }));
      Object.assign(it, PB.itemFrom(it, { value: o ? PB.ohmsText(o) : String(value).trim() }));
    }
    if (pins) setPins(pr, wiringEnv(), id, pins);
  });
}
async function editBlock(what) {
  const id = bench.block;
  try { await editItem(id, what); } catch (err) { flash(`${err.message[0].toUpperCase()}${err.message.slice(1)}.`); }
  selectBlock(id);
}
$('info').addEventListener('change', (e) => {
  const t = e.target, id = bench?.block;
  if (t.dataset.cableKind !== undefined) editCable({ kind: t.value });
  if (!id) return;
  if (t.dataset.blockValue !== undefined) editBlock({ value: t.value });
  if (t.dataset.blockPins !== undefined) editBlock({ pins: t.value.split(',').map((x) => x.trim()).filter(Boolean) });
  if (t.dataset.blockChoice) { editBlock({ options: { [t.dataset.blockChoice]: t.value } }); return; }
  if (t.dataset.blockOpt) { changeLayout((l) => { l.items[id] = { ...l.items[id], [t.dataset.blockOpt]: t.value }; }); bench.draw(); }
  if (t.dataset.blockAt) {
    const k = Number(t.dataset.blockAt), v = Math.round(Number(t.value)) - 1;
    if (Number.isFinite(v)) changeLayout((l) => { const at = [...l.items[id].at]; at[k] = v; l.items[id].at = at; keepOnBoard(l, id); });
    renderBlock(id);
  }
});
$('info').addEventListener('click', (e) => {
  const color = e.target.closest('[data-cable-color]')?.dataset.cableColor, b = e.target.closest('button');
  if (color) editCable({ color });
  if (b?.dataset.act === 'cut-cable') { const w = wires[cable], nl = netlist(project, wiringEnv()), k = [w.from, w.to].map((r) => (r[0] === BOARD_ID ? `@${r[1]}` : r.join('.'))).find((x) => nl.pins.has(x)); if (k) cutConnection(k); }
  if (b?.dataset.act === 'auto-net') autoNet(underWire.net);
  if (b?.dataset.act === 'cut-run') cutUnder();
  const act = b?.dataset.blockAct, id = bench?.block;
  if (!id) return;
  if (act === 'turn') turnBlock(id);
  if (act === 'off') unmountFromCard(id);
  if (act === 'remove') takeOff(id);
});
$('info').addEventListener('change', (e) => {
  const k = e.target.closest('#info-body [data-opt]')?.dataset.opt;
  if (!k || !selected) return;
  const id = selected;
  setPartOptions(id, { [k]: e.target.value });
  liveBus.publishConfig();
  updateDesignUi();
  log(`${id}: ${k} = ${e.target.value}.`, '');
});
$('info').addEventListener('click', (e) => {
  const out = e.target.closest('[data-out]')?.dataset.out;
  if (out) {
    if (picked.length === 1) { const g = picked[0]; setGroups(G.moveTo(groups, G.parentOf(groups, g)?.id ?? null, [out])); select(isGroup(g) ? g : out); }
    else select(picked.filter((u) => u !== out));
    return;
  }
  const row = e.target.closest('[data-pick]')?.dataset.pick;
  if (row) { select(row); return; }
  const act = e.target.closest('button')?.dataset.act;
  if (act === 'rotate') rotateSelected();
  if (act === 'remove-part' || act === 'remove') removeThings();
  if (act === 'mount') mountFromCard(selected);
  if (act === 'standin') changeStandin(comps[selected].part);
  if (act === 'swap') replacePart(selected);
  if (act === 'duplicate') duplicateThings();
  if (act === 'group') groupPicked();
  if (act === 'ungroup') ungroup();
  if (act === 'open') openThing(picked[0]);
  if (act === 'on-board') { const id = selected; openThing(BOARD_ID); if (flipTarget) flipBoard(); bench.setTool('move'); selectBlock(id); }
  if (act === 'add-to') { const g = picked.find(isGroup); setGroups(G.moveTo(groups, g, picked.filter((u) => u !== g))); select(g); }
  if (act === 'pick-group') select(G.parentOf(groups, selected).id);
  if (act === 'leave') { const id = selected; setGroups(G.moveTo(groups, G.parentOf(groups, G.parentOf(groups, id).id)?.id ?? null, [id])); select(comps[id] && !openIds ? id : null); }
});
$('info').addEventListener('change', (e) => {
  if (e.target.dataset.groupName === undefined || !isGroup(picked[0])) return;
  const name = e.target.value.trim();
  if (name) setGroups(G.rename(groups, picked[0], name)); else e.target.value = nameOf(picked[0]);
  attachGizmo(); // its name, on the handle's bar
});
$('info').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches('input')) { if (e.target.dataset.pose === undefined) e.target.blur(); }
  if (e.key === 'Escape' && e.target.matches('input')) e.target.blur();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-pick]')) { e.preventDefault(); e.stopPropagation(); select(e.target.dataset.pick); }
});
function rotateSelected() {
  if (!picked.length || onBench()) return;
  const roots = selected ? [comps[comps[selected].dragRoot]] : pickedRoots(), was = backOf(roots);
  if (selected) roots[0].group.rotation.y += Math.PI / 2;
  else turnAround(roots, new THREE.Vector3(0, 1, 0), Math.PI / 2);
  holdBack(roots, was);
  settle(roots);
}

// ---------- toolbar ----------
let camAnim = null;
// the camera turns around its target on the way (no swing near the top view),
// and the free part of the window it is centred on slides along
function goView(v, done = null) {
  const s0 = new THREE.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  const s1 = new THREE.Spherical().setFromVector3(v.pos.clone().sub(v.target));
  const turn = Math.atan2(Math.sin(s1.theta - s0.theta), Math.cos(s1.theta - s0.theta));
  camAnim = { t0: performance.now(), s0, s1, turn, q0: controls.target.clone(), shift: { ...shift }, v, done };
  frameView();
}
let labels = true;
function setLabels(on) {
  labels = on;
  litShow('labels', on);
  document.body.classList.toggle('no-names', !on); // the names only: what is measured or marked still shows
  savePrefs();
}
function litShow(act, on) {
  const b = document.querySelector(`#show-menu [data-act="${act}"]`);
  b.classList.toggle('on', on);
  b.setAttribute('aria-checked', String(on));
}
const toggleCheck = () => { if (tools.checking) { tools.closeCheck(); select(null); } else tools.openCheck(); };
$('check-btn').addEventListener('click', toggleCheck);
$('toolbar').addEventListener('click', (e) => {
  const a = e.target.closest('button')?.dataset.act;
  if (a === 'views' || a === 'show') toggleBarMenu(a);
  if (a === 'section') tools.setSection(!tools.cutting);
  if (a === 'measure') tools.setTape(!tools.measuring);
});
$('show-menu').addEventListener('click', (e) => { // stays open: several can be changed
  const a = e.target.closest('button')?.dataset.act;
  if (a === 'xray' && board) {
    xray = !xray;
    litShow('xray', xray);
    board.setXray(xray);
    savePrefs();
    if (xray) log(tr('X-ray: the wiring under the board is drawn over everything. Click a wire to see what it joins.'), '');
  }
  if (a === 'labels') setLabels(!labels);
  if (a === 'wires') setShowWires(!showWires);
  if (a === 'refs') showReference(!showRefs);
  if (a === 'light') setLight();
  if (a === 'sound') setSound(!sounds.on);
});

// ---- the size of the cutting mat: what lies behind it, the light and the camera follow ----
const matSize = () => sizeOf(matSides);
const matCentre = () => new THREE.Vector3((matSides[0] + matSides[2]) / 2, 0, (matSides[1] + matSides[3]) / 2);
function wholeMat(v) {
  const [w, d] = matSize(), k = Math.max(1, w / 400, d / 300), c = matCentre();
  return { target: v.target.clone().add(c), pos: v.target.clone().lerp(v.pos, k).add(c) };
}
let matBack = 0; // how far the clock, the dimmer and the blueprint have moved with its back edge
function placeMat(sides = matOf(project)) {
  matSides = sides;
  mat.resize(sides);
  const k = Math.max(1, ...sides.map((v, i) => v / MAT_LIMITS.sides[i])), by = sides[1] - MAT_LIMITS.sides[1] - matBack; // k: from the origin to the farthest side
  matBack += by;
  deskClock.group.position.z += by;
  room.group.position.z += by;
  if (sheet) sheet.group.position.z += by;
  if (sheet?.open) { camera.position.z += by; controls.target.z += by; } // the page being read stays under the eye
  controls.maxDistance = 1100 * k;
  scene.fog.near = 900 * k;
  scene.fog.far = 1800 * k;
  camera.far = 4000 * k;
  camera.updateProjectionMatrix();
  sun.position.set(140, 320, 180).multiplyScalar(k);
  Object.assign(sun.shadow.camera, { left: -420 * k, right: 420 * k, top: 330 * k, bottom: -330 * k, near: 50 * k, far: 1000 * k });
  sun.shadow.camera.updateProjectionMatrix();
  if (matPicked) labelMat();
}
async function resizeMat(size) {
  const next = setMat({}, size);
  if (String(next) !== String(matOf(project))) await editProject((pr) => { setMat(pr, next); });
  return { size: matSize(), sides: [...matSides] };
}
// picked with a click on it: a frame, whose sides and corners are pulled
const matEl = document.createElement('div');
matEl.className = 'label dim';
const matLabel = new CSS2DObject(matEl);
matLabel.visible = false;
scene.add(matLabel);
function labelMat(sides = []) {
  const [w, d] = matSize(), c = matCentre(), one = sides.length === 1 ? sides[0] : 3; // beside the side that moves, else the front one
  matEl.textContent = `${w / 10} × ${d / 10} cm`;
  matLabel.position.set(one % 2 ? c.x : matSides[one] + (one ? -45 : 45), 4, one % 2 ? matSides[one] + (one === 1 ? 25 : -25) : c.z);
}
// the sides can be pulled while building, whether the mat is picked or not
const matFree = () => mode === 'design' && !openId && !flipPose && !guide?.open;
function litMat(sides = []) { mat.frame(matPicked, sides); }
let matTold = false;
function pickMat(on, { see = true } = {}) {
  if (on === matPicked) return;
  matPicked = matLabel.visible = on;
  litMat();
  if (!on) return;
  labelMat();
  if (!matTold) flash(tr('Pull a side or a corner of the mat to change its size.'), 'ok');
  matTold = true;
  if (see) seeMat();
}
// step back until every corner shows between the panels: a side under one cannot be pulled
function seeMat() {
  const lo = Math.max(...['left', 'library'].map((id) => $(id).getBoundingClientRect().right)) + 24, hi = $('info').getBoundingClientRect().left - 24;
  const top = $('topbar').getBoundingClientRect().bottom + 16, bottom = $('toolbar').getBoundingClientRect().top - 16;
  const corners = [[0, 1], [2, 1], [2, 3], [0, 3]].map(([i, k]) => new THREE.Vector3(matSides[i], 0, matSides[k]));
  const fits = (cam) => corners.every((c) => { const [x, y] = toScreen(c, cam); return x > lo && x < hi && y > top && y < bottom; });
  if (hi - lo < 200 || fits(camera)) return; // the panels leave no room, or all of it shows
  const target = matCentre(), by = camera.position.clone().sub(controls.target), cam = camera.clone();
  for (; by.length() < controls.maxDistance; by.multiplyScalar(1.05)) {
    cam.position.copy(target).add(by);
    cam.lookAt(target);
    cam.updateMatrixWorld();
    if (fits(cam)) break;
  }
  goView({ target, pos: target.clone().add(by.clampLength(0, controls.maxDistance)) });
}
const toScreen = (v, cam = camera) => { const p = v.clone().project(cam); return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]; };
// the sides of the mat under the pointer: one, or two at a corner (0 left, 1 back, 2 right, 3 front)
function matSidesAt(e) {
  const p = matFree() && floorPoint(e);
  if (!p) return [];
  const clamp = THREE.MathUtils.clamp, [left, back, right, front] = matSides;
  const on = matSides.map((v, i) => {
    const [x, y] = toScreen(i % 2 ? new THREE.Vector3(clamp(p.x, left, right), 0, v) : new THREE.Vector3(v, 0, clamp(p.z, back, front)));
    return Math.hypot(x - e.clientX, y - e.clientY);
  });
  return [on[0] < on[2] ? 0 : 2, on[1] < on[3] ? 1 : 3].filter((i) => on[i] < 11);
}
// the two-way arrow that follows the way these sides move on screen
function matCursor(sides) {
  const c = matCentre(), to = c.clone();
  for (const i of sides) to[i % 2 ? 'z' : 'x'] += i < 2 ? -10 : 10;
  const a = toScreen(c), b = toScreen(to), turn = Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) / (Math.PI / 4));
  return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][(turn + 8) % 4];
}
function pullMat(d, e) {
  const p = floorPoint(e);
  if (!p) return;
  const next = fitMat(d.home.map((v, i) => (d.mat.includes(i) ? v + (i % 2 ? p.z - d.from.z : p.x - d.from.x) : v)));
  if (d.mat.includes(1)) next[1] = Math.min(next[1], d.stop); // the wall does not go over the parts
  if (String(next) === String(matSides)) return;
  placeMat(next);
  labelMat(d.mat);
}

// ---- the wall: the back edge of the mat. By hand, nothing goes past it, onto the
// clock, the dimmer or the blueprint. What is there already (an older project, a mat
// made smaller by an undo, ink.set) stays, and can only come forward ----
const onDesk = () => Object.values(comps).filter((c) => c.dragRoot === c.id && (c.group.visible || c.group.userData.viewOff));
const backOf = (roots) => boxOf(roots).min.z;
function holdBack(roots, was) { // was: how far back they were before → how far they are pushed forward
  const past = Math.min(matSides[1], was) - backOf(roots);
  if (!(past > 0.01 && Number.isFinite(past))) return 0;
  for (const c of roots) c.group.position.z += past;
  return past;
}
// the farthest forward the back edge can come: behind the parts that are on the mat
const backStop = () => Math.floor(Math.min(matSides[3], ...onDesk().map((c) => backOf([c])).filter((z) => z > matSides[1] - 0.5)) / MAT_LIMITS.step) * MAT_LIMITS.step;

// the camera on one side of the scene, or of what is open
const SIDES = { top: [0, 1, 0.001], front: [0, 0.09, 1], back: [0, 0.09, -1], left: [-1, 0.09, 0], right: [1, 0.09, 0] };
function lookFrom(side) {
  const alone = openId ? pickedRoots([openId]) : null;
  if (!alone && side === 'iso') { goView(wholeMat(VIEW_3D)); return; }
  if (!alone && side === 'top') { goView(wholeMat(VIEW_TOP)); return; }
  const roots = alone || Object.values(comps).filter((c) => c.dragRoot === c.id && !c.reference && c.group.visible);
  if (!roots.length) return;
  goView(frameOf(roots, side === 'iso' ? VIEW_3D.pos.clone().sub(VIEW_3D.target) : new THREE.Vector3(...SIDES[side])));
}
// the two menus of the bottom bar: where you look from, what is shown
const BAR_MENUS = { views: 'view-menu', show: 'show-menu' };
function toggleBarMenu(act, open = $(BAR_MENUS[act]).hidden) {
  for (const [a, id] of Object.entries(BAR_MENUS)) {
    const b = document.querySelector(`#toolbar [data-act="${a}"]`), on = open && a === act;
    $(id).hidden = !on;
    b.setAttribute('aria-expanded', String(on));
    if (!on) continue;
    const r = b.getBoundingClientRect();
    Object.assign($(id).style, { left: `${r.left}px`, bottom: `${innerHeight - r.top + 10}px` });
  }
}
$('view-menu').addEventListener('click', (e) => { const v = e.target.closest('[data-view]')?.dataset.view; if (v) { lookFrom(v); toggleBarMenu(null, false); } });
addEventListener('click', (e) => { if (!e.target.closest('.bar-menu, [data-act="views"], [data-act="show"]')) toggleBarMenu(null, false); });
// Esc closes the menu that is open, and nothing else
function closeMenus() {
  const open = ['view-menu', 'show-menu', 'var-menu', 'prj-menu', 'claude-menu'].some((id) => !$(id).hidden);
  toggleBarMenu(null, false);
  toggleVariantMenu(false);
  toggleProjectMenu(false);
  claude?.toggle(false);
  return open;
}

// ---------- the places: tabs at the top, steps in the overview ----------
function updatePlaces() {
  if (ready) updateSteps();
  const at = guide?.open ? 'build' : sheet?.open ? 'blueprint' : 'bench'; // the perfboard is a thing of the bench
  for (const b of $('places').querySelectorAll('[data-place]')) { b.classList.toggle('on', b.dataset.place === at); b.setAttribute('aria-pressed', String(b.dataset.place === at)); }
}
async function goPlace(place) {
  if (place === 'build') { guide.setOpen(true); return; }
  if (guide.open) guide.setOpen(false, { fly: place === 'bench' });
  if (mode !== 'design' && place !== 'bench') { setMode('design'); flash(tr('The simulation is stopped: you are building again.'), 'ok'); }
  if (place === 'blueprint') { sheet.setOpen(true); return; }
  if (sheet.open) sheet.setOpen(false, { fly: place === 'bench' });
  if (place === 'bench') { openThing(null); return; }
  if (BOARD_ID) { openThing(BOARD_ID); return; }
  if (!store.server) { flash(tr('This project has no perfboard, and it is open read-only.')); return; }
  const yes = await confirmDialog({ title: tr('Add a perfboard?'), text: tr('This project has none yet. Modules, pin headers and components go in its holes, and the wires underneath follow the connections of the blueprint.'), actions: [{ id: 'yes', label: tr('Add a perfboard'), primary: true }] });
  if (yes) { await addBoard(); openThing(BOARD_ID); }
}
$('places').addEventListener('click', (e) => { const p = e.target.closest('[data-place]')?.dataset.place; if (p) goPlace(p); });
function goStep(s) {
  if (s && s !== 'run' && s !== 'check' && mode !== 'design') setMode('design');
  if (s === 'parts') setLibraryOpen(true);
  if (s === 'blueprint' || s === 'board') goPlace(s);
  if (s === 'enclosure') { const shell = window.ink.enclosure(); if (shell) select(shell); else { setLibraryOpen(true); flash(tr('Draw it with the volumes, at the bottom of the library: a box around all the parts is a good start.'), 'ok'); } }
  if (s === 'check') tools.openCheck();
  if (s === 'run') setMode(mode === 'design' ? 'proto' : 'design');
  if (s === 'guide') goPlace('build');
}
$('steps').addEventListener('click', (e) => goStep(e.target.closest('[data-step]')?.dataset.step));
$('next-step').addEventListener('click', (e) => goStep(e.currentTarget.dataset.step));
// what Check would find, on its button: how many things, or a green light
function showBadge(found) {
  const b = $('check-badge'), any = Object.values(comps).some((c) => c.dragRoot === c.id && !c.reference);
  b.hidden = !any;
  b.className = `badge ${!found.length ? 'ok' : found.some((p) => p.level === 'bad') ? 'bad' : 'warn'}`;
  b.textContent = found.length || '';
  $('check-btn').title = !any || !found.length ? tr('What goes wrong: collisions, what sticks out, cables, connections (K)') : trn(found.length, '{n} thing to look at (K)', '{n} things to look at (K)');
}
// the state of the build; the checks take a while, so only once things are still
let stepsTimer = 0;
let buildState = { parts: 0, links: 0, problems: 0 };
function updateSteps() {
  clearTimeout(stepsTimer);
  stepsTimer = setTimeout(() => {
    if (!window.ink || drag || tc.dragging) { if (drag || tc.dragging) updateSteps(); return; }
    const found = tools.problems();
    showBadge(found);
    const nl = netlist(project, wiringEnv()), shell = window.ink.enclosure();
    const state = {
      parts: Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape && !c.reference && c.id !== BOARD_ID).length,
      connections: wiringChecks(nl), links: nl.nodes.filter((n) => n.pins.length > 1).length,
      board: board && { warnings: board.report.warnings, items: Object.keys(BOARD_DEF.items).length },
      shell: shell && nameOf(shell), problems: found.length, sim: SIM, running: mode !== 'design', guide: guide?.progress() || null,
    };
    buildState = state;
    const go = buildReady(state), at = state.guide; // the light of Build: it can start, it is under way, it is done
    $('build-led').className = `led-dot ${at ? (at.done >= at.total ? 'ok' : 'next') : go ? 'ok' : ''}`;
    $('places').querySelector('[data-place="build"]').title = `${tr('Build it for real: what to gather, solder, wire and test, one step at a time (G).')} ${at ? tr('{done} of {total} done.', { done: at.done, total: at.total })
      : go ? tr('Connected and checked: ready to build.') : !state.parts ? tr('There is nothing to build yet.') : !state.links ? tr('Its parts are not connected yet.') : trn(found.length, 'Check finds {n} thing to look at first.', 'Check finds {n} things to look at first.')}`;
    if (!$('overview').hidden) renderSteps($('steps'), state, $('next-step'));
  }, 350);
}

// ---------- help (the ? button, the ? key) ----------
function toggleHelp(open = !$('help').open) {
  if (open && !$('help').open) $('help').showModal();
  if (!open && $('help').open) $('help').close();
}
$('help-btn').addEventListener('click', () => toggleHelp(true));
$('help').addEventListener('click', (e) => { if (e.target === $('help') || e.target.closest('[data-close]')) toggleHelp(false); });
document.addEventListener('click', (e) => { if (e.target.closest('#overview [data-act="help"]')) toggleHelp(true); });

// ---------- a message over the scene, for a few seconds (the toast) ----------
let flashTimer = 0;
function flash(msg, kind = 'warn') {
  const t = $('toast');
  t.textContent = msg;
  t.className = `msg-${kind}`;
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => t.classList.add('hide'), 6000);
  log(esc(msg), kind);
}

// ---------- the log (bottom right), folded by default ----------
function setLogOpen(open) {
  $('log').classList.toggle('collapsed', !open);
  $('log-head').setAttribute('aria-expanded', String(open));
  savePrefs();
}
$('log-head').addEventListener('click', () => setLogOpen($('log').classList.contains('collapsed')));

// the keys of the perfboard bench; true when it takes them
function benchKey(e, k) {
  const id = bench.block;
  if (k === 'm' || k === 't') bench.setTool('move');
  else if (k === 'c') bench.setTool('wire');
  else if (k === 'f') flipBoard();
  else if (k === 'escape' && bench.drawing) bench.cancel();
  else if (k === 'escape' && bench.tool === 'wire' && !flipTarget) bench.setTool('move');
  else if (k === 'r' && id) turnBlock(id);
  else if ((k === 'delete' || k === 'backspace')) { if (id) takeOff(id); }
  else if (k.startsWith('arrow') && id) {
    const [di, dj] = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }[k];
    changeLayout((l) => { const { at } = l.items[id]; l.items[id].at = [at[0] + di, at[1] + dj]; keepOnBoard(l, id); });
    renderBlock(id);
  } else return k === 'r' || k === 's' || k === 'l';
  return true;
}
// Esc closes one thing at a time, the last one opened first
function escape() {
  if (tools.escape()) return;
  if (matPicked) { pickMat(false); return; }
  const onBoard = !!openId && openId === BOARD_ID;
  if (onBoard ? bench.block || $('board-card').hidden : picked.length || !$('info-body').matches(':empty')) select(null);
  else if (libOpen) setLibraryOpen(false);
  else if (onBoard) openThing(null);
  else if (openId) goUp();
}
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (closeMenus() || document.querySelector('.part-sheet'))) return; // the sheet of a part closes itself
  if (e.key === 'Escape' && e.target.id === 'lib-search' && !e.target.value) { e.target.blur(); setLibraryOpen(false); return; } // the first Esc empties the search
  if (e.key === 'Escape' && ['range', 'checkbox'].includes(e.target.type)) e.target.blur(); // a slider holds no text: Esc means the tool
  else if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;
  if ($('help').open) return; // the dialog closes itself on Escape
  if (guide?.key(e)) return;
  if (sheet?.key(e)) return;
  const k = e.key.toLowerCase();
  if (e.key === '?') { e.preventDefault(); toggleHelp(true); return; }
  if (e.ctrlKey || e.metaKey) {
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    if (k === 's') { e.preventDefault(); $('cfg-save').click(); }
    if (mode === 'design' && 'gda'.includes(k)) {
      e.preventDefault();
      if (sheet?.open || (openId && openId === BOARD_ID)) return; // the scene is not on screen
      if (k === 'g') { if (e.shiftKey) ungroup(); else groupPicked(); }
      if (k === 'd') duplicateThings();
      if (k === 'a') select([...new Set(Object.values(comps).filter((c) => c.dragRoot === c.id && c.group.visible && !c.reference).map((c) => unitOf(c.id)))]);
    }
    return;
  }
  if (mode === 'design' && openId && openId === BOARD_ID && benchKey(e, k)) { e.preventDefault(); return; }
  if (mode === 'design') {
    if (k === 't') setGizmo('translate');
    if (k === 'r') setGizmo('rotate');
    if (k === 's') setGizmo('scale');
    if (k === 'l') toggleSpace();
    if ((e.key === 'Delete' || e.key === 'Backspace') && picked.length) removeThings();
    if (e.key === 'Enter' && isGroup(picked[0]) && picked.length === 1 && !e.target.closest('button, li, summary')) openThing(picked[0]);
  } else if (k === 'r') rotateSelected();
  if (k === 'a' && mode === 'design') setLibraryOpen(!libOpen);
  if (k === 'w') goPlace('blueprint');
  if (k === 'b') goPlace(openId && openId === BOARD_ID ? 'bench' : 'board');
  if (k === 'k') toggleCheck();
  if (k === 'g') goPlace('build');
  if (k === 'v') lookFrom('iso');
  if (k === 'n' && !e.repeat) setLight();
  if (k === 'x') tools.setSection(!tools.cutting);
  if (k === 'd') tools.setTape(!tools.measuring);
  if (e.key === ' ' && mode !== 'design' && SIM && !e.target.closest('button')) { e.preventDefault(); setSpeed(speed === 0 ? lastSpeed : 0); }
  if (e.key === 'Escape') escape();
});

// Keep the workbench centred in the free space between the side panels (and
// below the top bar); the toolbar and the gizmo bar sit in its middle (--cx).
const shift = { x: 0, y: 0 }, shiftTo = { x: 0, y: 0 }; // the centre of the view, off the middle of the window (px)
let sheet = null; // the blueprint (js/sheet.js), once the scene is there
let freeWidth = innerWidth; // between the panels
function frameView() {
  camera.aspect = innerWidth / innerHeight;
  const vis = (el) => el && getComputedStyle(el).display !== 'none';
  // the library drawer, while open, takes its share of the left side
  const left = Math.max(...['left', 'library'].map((id) => (vis($(id)) ? $(id).getBoundingClientRect().right : 0)));
  const right = vis($('info')) ? $('info').getBoundingClientRect().left : guide?.step === 'assemble' ? $('guide-list').getBoundingClientRect().left : innerWidth;
  const top = guide?.open ? 190 : vis($('topbar')) ? $('topbar').getBoundingClientRect().bottom : 0;
  freeWidth = right - left;
  document.documentElement.style.setProperty('--tb', `${$('toolbar').offsetHeight}px`); // on two lines when there is little room
  const dx = (left + right) / 2 - innerWidth / 2;
  document.documentElement.style.setProperty('--cx', `${(left + right) / 2}px`);
  shiftTo.x = -dx;
  shiftTo.y = -top / 2;
  if (sheet?.open) { const c = sheet.centre(); shiftTo.x = innerWidth / 2 - c.x; shiftTo.y = innerHeight / 2 - c.y; }
  if (!camAnim) setShift(shiftTo.x, shiftTo.y);
  camera.updateProjectionMatrix();
}
function setShift(x, y) {
  shift.x = x;
  shift.y = y;
  camera.setViewOffset(innerWidth, innerHeight, x, y, innerWidth, innerHeight);
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  labelRenderer.setSize(innerWidth, innerHeight);
  frameView();
  sheet?.resize();
});
frameView();

// ---------- live readouts ----------
function updateUi() {
  const d = new Date(sim.t * 1000);
  $('clk-time').textContent = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  $('clk-date').textContent = d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  panel?.update();
  inspector?.update();
}

// =====================================================================
// Design mode: board size, mounting options, measurements
// =====================================================================

// The perfboard on the bench: alone, flat, component side up or turned over to its
// solder side. Only a way to look at it: the rest of the scene is hidden
// meanwhile, and the board comes back to its own pose, whatever that is (tilted,
// upside down…).
let flipT = 0, flipTarget = 0;
const FLAT = new THREE.Quaternion();
const SOLDER_UP = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI, 0, 0));
const benchY = () => { const so = { len: PB.BOARD_LIFT, side: 'under', ...(layout?.standoff || {}) }; return so.side === 'under' ? so.len : 2; };
function layBoard() {
  const g = board.group;
  if (!flipPose) flipPose = { y: g.position.y, r: g.rotation.clone(), q: g.quaternion.clone() };
  g.quaternion.copy(flipT ? SOLDER_UP : FLAT);
  g.position.y = flipT ? PB.BOARD_LIFT + 40 : benchY();
  tc.detach();
  $('gizmo-bar').classList.remove('show');
}
function unlayBoard() { // at once, back to the layout
  flipT = flipTarget = 0;
  if (!flipPose) return;
  board.group.position.y = flipPose.y;
  board.group.rotation.copy(flipPose.r);
  flipPose = null;
  rebuildWiresFor(BOARD_ID); // the cables left with the board: they come back with it, before anything checks them
  refreshView();
}
// The checks look at the build as it is, not at the board lying on its bench
function realPose(fn) {
  if (!flipPose) return fn();
  const g = board.group, y = g.position.y, q = g.quaternion.clone();
  const put = (yy, qq) => { g.position.y = yy; g.quaternion.copy(qq); rebuildWiresFor(BOARD_ID); };
  put(flipPose.y, flipPose.q);
  try { return fn(); } finally { put(y, q); }
}
function flipBoard() {
  if (!openId || openId !== BOARD_ID) return;
  flipTarget = flipTarget ? 0 : 1;
  select(null);
  bench.refresh();
}
const dimBox = new THREE.Box3();
const dimHelper = new THREE.Box3Helper(dimBox, 0xffc857);
dimHelper.visible = false;
scene.add(dimHelper);
const dimEl = document.createElement('div');
dimEl.className = 'label dim';
const dimLabel = new CSS2DObject(dimEl);
dimLabel.visible = false;
scene.add(dimLabel);

let speedBeforeDesign = 60;
function setMode(m) {
  if (m === mode) return;
  mode = m;
  pickMat(false);
  litMat();
  document.body.classList.toggle('design', m === 'design');
  renderer.toneMappingExposure = m === 'design' ? 1 : 0.88; // running: the room dims a little, the screens and LEDs stand out
  const run = $('run-btn'), running = m !== 'design';
  run.innerHTML = `<svg class="ico"><use href="#i-${running ? 'stop' : 'play'}"/></svg><span>${running ? tr('Stop') : tr('Run')}</span>`;
  run.title = running ? tr('Stop: the clock stops, back to building')
    : tr('Power the bench: the clock and the firmware run, a click on a switch or a button uses it');
  run.setAttribute('aria-pressed', String(running));
  if (m === 'design') {
    speedBeforeDesign = speed || lastSpeed;
    setSpeed(0);
    log(tr('Stopped: back to building. Click a part for its 3D handle, drag the blocks of the board, add volumes.'), '');
    window.ink?.refreshCables?.();
  } else {
    if (guide?.open) guide.setOpen(false);
    if (sheet?.open) sheet.setOpen(false);
    if (openId) openThing(null);
    tools?.setTape(false);
    if (!selected) select(null);
    setLibraryOpen(false);
    setSpeed(speedBeforeDesign);
    setShowWires(true);
  }
  attachGizmo();
  updateFootprint();
  updateDesignUi();
  if (selected && comps[selected] && !comps[selected].shape) renderInspector(selected); // its simulation: paused or live
  frameView();
  savePrefs();
}
$('run-btn').addEventListener('click', (e) => { setMode(mode === 'design' ? 'proto' : 'design'); e.currentTarget.blur(); }); // Space pauses

// the Dupont housings plugged on the board, by board item
function boardEndHousings() {
  const out = new Map();
  for (const w of wires) {
    [w.from, w.to].forEach((ref, i) => {
      const h = w.housings[i];
      if (!ref || ref[0] !== BOARD_ID || !h || !h.userData.needed) return;
      const item = ref[1].split('.')[0];
      if (!out.has(item)) out.set(item, []);
      out.get(item).push(h);
    });
  }
  return out;
}
const topOf = (o) => new THREE.Box3().setFromObject(o).max.y;
const mm = (x) => fr(x, 0);
const CONN_NAME = { dupont: tr('Dupont plugs'), angle: tr('right-angle plugs') };
const itemTitle = (name) => name.replace(/^The (.)/, (_, c) => c.toUpperCase()); // “The sensor” → “Sensor”
const itemName = (id) => BOARD_DEF.items[id]?.label || BOARD_DEF.items[id]?.name || id;

// the mounting options of the board items, generated from the project:
// a module sits on female headers, is soldered on its pins or lies flat on the
// board, a header takes straight Dupont plugs, a right-angle header, soldered
// wires or a JST PH plug
const itemOption = (it) => (it.kind === 'module' && lib.meta(it.part).footprint.legs ? null : ITEM_OPTIONS[it.kind]); // a component on its legs: nothing to choose
const ITEM_OPTIONS = {
  module: ['mount', [['socket', tr('on female headers')], ['socket-low', tr('on low female headers (5 mm)')], ['solder', tr('soldered on')], ['flush', tr('flat against the board')]]],
  header: ['conn', [['dupont', tr('straight Dupont')], ['angle', tr('90° header')], ['solder', tr('soldered wires')], ['jst', tr('JST PH (battery)')]]],
};
function renderBoardPanel() {
  if (!BOARD_ID) return;
  $('item-opts').innerHTML = Object.entries(BOARD_DEF.items).filter(([, it]) => itemOption(it)).map(([id, it]) => {
    const [opt, values] = ITEM_OPTIONS[it.kind];
    return `<div class="row"><span>${esc(itemName(id))}</span><select data-item="${esc(id)}" data-opt="${opt}">${values.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></div>`;
  }).join('');
  const presets = Object.entries(BOARD_DEF.presets || {});
  $('board-presets-title').hidden = $('board-presets').hidden = !presets.length;
  $('board-presets').innerHTML = presets.map(([k, p]) => `<button data-preset="${esc(k)}" title="${esc(p.name || k)}">${esc(k[0].toUpperCase() + k.slice(1))}</button>`).join('');
}

// the overview (properties panel, nothing selected): the project and what it holds
function renderOverview() {
  const n = Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape).length;
  const nShapes = Object.values(comps).filter((c) => c.shape).length;
  $('ov-title').textContent = project.name;
  $('ov-sub').textContent = [trn(n, '{n} part', '{n} parts'), trn(wires.length, '{n} wire', '{n} wires'),
    nShapes ? trn(nShapes, '{n} volume', '{n} volumes') : ''].filter(Boolean).join(', ');
}
function updateDesignUi() {
  sheet?.schedule();
  guide?.schedule();
  renderOverview();
  if (ready) updateSteps();
  if (!board) {
    const all = new THREE.Box3();
    for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape && !c.reference) all.expandByObject(c.group);
    const as = all.getSize(new THREE.Vector3());
    $('v-total').textContent = all.isEmpty() ? '—' : `${mm(as.x)} × ${mm(as.z)} mm`;
    window.ink?.refreshCables?.();
    return;
  }
  const l = layout, r = board.report;
  $('rng-cols').value = l.cols;
  $('rng-rows').value = l.rows;
  $('v-cols').textContent = tr('{cols} holes, {w} mm', { cols: l.cols, w: mm(r.w) });
  $('v-rows').textContent = tr('{rows} holes, {d} mm', { rows: l.rows, d: mm(r.d) });
  for (const sel of document.querySelectorAll('#item-opts select')) {
    const [opt, values] = ITEM_OPTIONS[BOARD_DEF.items[sel.dataset.item].kind];
    sel.value = l.items[sel.dataset.item]?.[opt] ?? values[0][0];
  }
  $('brd-pcb').checked = !!l.pcb;
  $('brd-real').checked = !!l.mm;
  $('brd-mm').hidden = !l.mm;
  const typed = (id, v) => { if (document.activeElement !== $(id)) $(id).value = v; };
  typed('brd-w', Math.round(r.w * 10) / 10);
  typed('brd-d', Math.round(r.d * 10) / 10);
  typed('brd-so', l.standoff?.len ?? PB.BOARD_LIFT);
  $('brd-side').value = l.standoff?.side || 'under';
  const opened = new Map(board.under.issues.map((x) => [x.text, x]));
  $('brd-warnings').innerHTML = $('warnings').innerHTML = r.warnings.length
    ? r.warnings.map((w) => `<li><span>${esc(w)}</span>${opened.get(w)?.kind === 'open' ? `<button class="small" data-auto-net="${opened.get(w).net}" title="${tr('Join its pins automatically again, from pin to nearest pin')}">${tr('Back to automatic')}</button>` : ''}</li>`).join('')
    : `<li class="ok">${tr('Everything fits on the board, nothing overlaps.')}</li>`;
  $('v-under').textContent = tr('~{length} cm of wire', { length: fr(r.wireLen / 10, 0) });

  dimHelper.visible = dimLabel.visible = mode === 'design' && !flipPose && inView(comps[BOARD_ID]);
  if (flipPose) { window.ink?.refreshCables?.(); return; } // flat on its bench: no size of the build to read

  board.group.updateMatrixWorld(true);
  dimBox.setFromObject(board.group);
  const hs = boardEndHousings();
  for (const list of hs.values()) list.forEach((h) => dimBox.expandByObject(h));
  const size = dimBox.getSize(new THREE.Vector3());
  // the highest thing on the board: a module, a passive block, or the plugs of a header
  const tops = [[tr('the board'), dimBox.isEmpty() ? 0 : topOf(board.group)]];
  for (const [id, it] of Object.entries(BOARD_DEF.items)) {
    if (board.modules[id]) tops.push([inText(itemName(id)), topOf(board.modules[id].group)]);
    else if (it.kind === 'passives' && board.blocks[id]) tops.push([inText(itemName(id)), topOf(board.blocks[id])]);
  }
  for (const [id, list] of hs) tops.push([tr('{plugs} of {name}', { plugs: CONN_NAME[l.items[id]?.conn] || tr('plugs'), name: inText(itemName(id)) }), Math.max(...list.map(topOf))]);
  const tallest = tops.sort((a, b) => b[1] - a[1])[0];
  const dims = `${mm(size.x)} × ${mm(size.z)} × ${mm(dimBox.max.y)} mm`;
  $('v-box').textContent = dims;
  $('v-tallest').textContent = tr('Tallest: {name}, {height} mm above the mat (with the {standoff} mm standoffs)', { name: tallest[0], height: mm(tallest[1]), standoff: l.standoff?.len ?? PB.BOARD_LIFT });
  dimEl.textContent = dims;
  dimLabel.position.set(dimBox.max.x, dimBox.max.y + 3, dimBox.max.z);
  dimBox.expandByScalar(0.4); // drawn just outside the parts, so its lines don't flicker against the board edges

  const all = new THREE.Box3();
  for (const c of Object.values(comps)) if (c.dragRoot === c.id && !c.shape && !c.reference) all.expandByObject(c.group);
  const as = all.getSize(new THREE.Vector3());
  $('v-total').textContent = `${mm(as.x)} × ${mm(as.z)} mm`;
  window.ink?.refreshCables?.();
}

function setWireGuard(fn) { wireGuard = fn; rebuildWiresFor(); }
function changeLayout(fn) {
  fn(layout);
  mountBoard();
  saveBoard();
}
$('rng-cols').addEventListener('input', (e) => changeLayout((l) => (l.cols = Number(e.target.value))));
$('rng-rows').addEventListener('input', (e) => changeLayout((l) => (l.rows = Number(e.target.value))));
$('brd-pcb').addEventListener('change', (e) => changeLayout((l) => { if (e.target.checked) l.pcb = true; else delete l.pcb; }));
$('brd-real').addEventListener('change', (e) => {
  const { w, d } = board.report;
  changeLayout((l) => { if (e.target.checked) l.mm = [Math.ceil(w), Math.ceil(d)]; else delete l.mm; });
});
for (const [id, k] of [['brd-w', 0], ['brd-d', 1]]) $(id).addEventListener('change', (e) => {
  const v = Number(e.target.value), least = [(layout.cols - 1) * 2.54, (layout.rows - 1) * 2.54][k];
  if (!(v >= least)) { flash(tr('{v} mm is less than its holes: they take {toFixed} mm.', { v: v || 0, toFixed: least.toFixed(1) })); e.target.blur(); updateDesignUi(); return; }
  changeLayout((l) => { l.mm = l.mm.map((x, i) => (i === k ? v : x)); });
});
const standoff = (patch) => changeLayout((l) => { l.standoff = { len: PB.BOARD_LIFT, side: 'under', ...(l.standoff || {}), ...patch }; });
$('brd-so').addEventListener('change', (e) => { const v = Number(e.target.value); if (v >= 0) standoff({ len: v }); if (flipPose) layBoard(); });
$('brd-side').addEventListener('change', (e) => { standoff({ side: e.target.value }); if (flipPose) layBoard(); });
for (const list of ['warnings', 'brd-warnings']) $(list).addEventListener('click', (e) => { const n = e.target.closest('[data-auto-net]')?.dataset.autoNet; if (n !== undefined) autoNet(Number(n)); });
$('item-opts').addEventListener('change', (e) => {
  const { item, opt } = e.target.dataset;
  if (item) changeLayout((l) => { l.items[item] = { ...(l.items[item] || {}), [opt]: e.target.value }; });
});
$('board-presets').addEventListener('click', (e) => {
  const preset = BOARD_DEF.presets?.[e.target.closest('[data-preset]')?.dataset.preset];
  if (!preset) return;
  layout = PB.cloneLayout(preset.board);
  changeLayout(() => {});
  log(preset.name || tr('Layout loaded.'), 'ok');
});
renderBoardPanel();

// ---------- gizmo bar ----------
function attachGizmo() {
  if (mode !== 'design' || !picked.length || flipPose) { tc.detach(); $('gizmo-bar').classList.remove('show'); return; }
  const root = selected && comps[comps[selected].dragRoot];
  if (root) tc.attach(root.group); else { placePivot(); tc.attach(pivot); }
  $('g-name').textContent = !root ? (picked.length === 1 ? nameOf(picked[0]) : tr('{n} things', { n: picked.length }))
    : root.shape ? root.shape.name : (root.labelEl?.textContent || root.id);
  if (tc.mode === 'scale' && !root?.shape) setGizmo('translate');
  $('g-scale').hidden = !root?.shape; // only volumes stretch
  $('gizmo-bar').querySelector('[data-g="level"]').hidden = !root; // one thing at a time
  $('gizmo-bar').classList.add('show');
}
function setGizmo(m) {
  const root = gizmoRoot();
  if (m === 'scale' && !(root && root.shape)) return;
  tc.setMode(m);
  document.querySelectorAll('#gizmo-bar [data-g]').forEach((b) => {
    if (['translate', 'rotate', 'scale'].includes(b.dataset.g)) b.classList.toggle('on', b.dataset.g === m);
  });
}
function toggleSpace() {
  tc.setSpace(tc.space === 'world' ? 'local' : 'world');
  const local = tc.space === 'local';
  $('g-space').innerHTML = $(local ? 'ico-local' : 'ico-world').innerHTML + '<kbd>L</kbd>';
  $('g-space').title = local
    ? tr('Part axes: the arrows follow its orientation (L for the world axes)')
    : tr('World axes (L for the part axes)');
  $('g-space').classList.toggle('on', local);
}
let snapOn = true;
function toggleSnap() {
  snapOn = !snapOn;
  tc.setTranslationSnap(snapOn ? 1 : null);
  tc.setRotationSnap(snapOn ? THREE.MathUtils.degToRad(15) : null);
  tc.setScaleSnap(snapOn ? 0.05 : null);
  $('g-snap').classList.toggle('on', snapOn);
}
$('gizmo-bar').addEventListener('click', (e) => {
  const g = e.target.closest('button')?.dataset.g;
  const root = gizmoRoot();
  if (!g) return;
  if (['translate', 'rotate', 'scale'].includes(g)) setGizmo(g);
  if (g === 'space') toggleSpace();
  if (g === 'snap') toggleSnap();
  if (g === 'close') { select(null); return; }
  if (g === 'floor') {
    const roots = pickedRoots(), low = boxOf(roots).min.y;
    for (const c of roots) c.group.position.y -= low;
    settle(roots);
  }
  if (!root) return;
  if (g === 'level') {
    const was = backOf([root]);
    root.group.rotation.x = 0;
    root.group.rotation.z = 0;
    holdBack([root], was);
    settle([root]);
  }
});

// ---------- show / hide (toolbar): the cables, the reference objects ----------
function setShowWires(v) {
  showWires = v;
  litShow('wires', v);
  refreshView();
  savePrefs();
}
function showReference(on) {
  showRefs = on;
  litShow('refs', on);
  refreshView();
  savePrefs();
}

// ---------- volumes ----------
const SHAPES_KEY = skey('shapes-v1');
let shapeSeq = 0;
function addShape(def) {
  def.id = def.id || `shape${++shapeSeq}`;
  shapeSeq = Math.max(shapeSeq, Number(def.id.replace('shape', '')) || 0);
  def.name = def.name || tr('Volume {n}', { n: shapeSeq });
  const built = buildShape(def);
  const c = addComp(def.id, built);
  c.shape = def;
  built.group.position.fromArray(def.p || [0, 0, 0]);
  if (def.r) built.group.rotation.set(def.r[0], def.r[1], def.r[2]);
  return c;
}
function shapesData() {
  return Object.values(comps).filter((c) => c.shape).map((c) => ({
    ...c.shape, p: c.group.position.toArray(), r: [c.group.rotation.x, c.group.rotation.y, c.group.rotation.z],
  }));
}
function saveShapes() {
  rebuildWiresFor(); // cables are kept inside the enclosure
  window.ink?.refreshCables?.();
  localStorage.setItem(SHAPES_KEY, JSON.stringify(shapesData()));
  renderPartList();
  recordHistory();
}
function dropShape(id) {
  const c = comps[id];
  if (!c) return;
  if (tc.object === c.group) tc.detach();
  scene.remove(c.group);
  pickRoots.splice(pickRoots.indexOf(c.group), 1);
  disposeTree(c.group);
  delete comps[id];
  unpick(id);
}
function removeShape(id) {
  if (!comps[id]) return;
  dropShape(id);
  if (groups.length) setGroups(groups);
  saveShapes();
}
function newShape(type, extra = {}) {
  const t = controls.target;
  const c = addShape({
    type, color: SHAPE_COLORS[shapeSeq % SHAPE_COLORS.length], opacity: 0.22,
    dims: type === 'cylinder' ? { x: 60, y: 40, z: 60 } : { x: 100, y: 40, z: 60 },
    p: [Math.round(t.x), 0, Math.round(t.z)], ...extra,
  });
  joinOpen(c.id);
  saveShapes();
  select(c.id);
  return c;
}
function boxAroundAll() {
  const b = boxOf(Object.values(comps).filter((c) => c.dragRoot === c.id && !c.shape && !c.reference && inView(c))); // of the open group, if one is
  if (b.isEmpty()) { flash(tr('There is no part to put a box around yet.')); return; }
  const m = 3; // clearance on each side
  const size = b.getSize(new THREE.Vector3()), center = b.getCenter(new THREE.Vector3());
  newShape('box', {
    name: tr('Box around all'), color: 0xffc857, opacity: 0.16,
    dims: { x: Math.ceil(size.x + 2 * m), y: Math.ceil(size.y + m), z: Math.ceil(size.z + 2 * m) },
    p: [center.x, Math.max(0, b.min.y), center.z],
  });
  log(tr('Box around all: {dimsText} (3 mm clearance; cables that stick out are not counted)', { dimsText: dimsText(comps[selected].shape) }), 'ok');
}
for (const [id, make] of [['btn-box', () => newShape('box')], ['btn-cyl', () => newShape('cylinder')], ['btn-around', boxAroundAll]]) {
  $(id).addEventListener('click', () => { setLibraryOpen(false); make(); }); // out of the way: it is there, to stretch
}


function shapeEditor(id) {
  const c = comps[id], d = c.shape;
  const cyl = d.type === 'cylinder';
  const num = (key, label) =>
    `<label class="num"><span>${label}</span><input type="number" min="1" max="600" step="1" data-dim="${key}" value="${Math.round(d.dims[key])}"><em>mm</em></label>`;
  $('info-body').innerHTML = `
    <h2><input class="title-input" data-field="name" value="${esc(d.name)}"></h2>
    ${groupLine(id)}
    <p class="sub">${tr('A volume to try the shape of the object. Stretch it with the handle (S) or type its sizes.')}</p>
    <div class="row"><span>${tr('Shape')}</span>
      <select data-field="type">${Object.entries(SHAPE_TYPES).map(([k, v]) => `<option value="${k}" ${k === d.type ? 'selected' : ''}>${tr(v)}</option>`).join('')}</select></div>
    <div class="nums">${cyl ? num('x', tr('Diameter')) + num('y', tr('Height')) : num('x', tr('Width (X)')) + num('z', tr('Depth (Z)')) + num('y', tr('Height (Y)'))}
      <label class="num"><span>${tr('Wall (0 = solid)')}</span><input type="number" min="0" max="20" step="0.5" data-field="wall" value="${d.wall ?? 0}"><em>mm</em></label>
      ${d.type === 'rbox' ? `<label class="num"><span>${tr('Edge radius')}</span><input type="number" min="0" max="100" step="0.5" data-field="radius" value="${d.radius ?? 4}"><em>mm</em></label>` : ''}</div>
    ${d.type === 'extrude' ? `<p class="sub">${tr('A side profile ({n} points) stretched to these sizes. Claude can draw others.', { n: (d.profile || DESK_PROFILE).length })}</p>` : ''}
    <div class="row"><span>${tr('Opacity')}</span><input type="range" min="0.05" max="0.8" step="0.05" data-field="opacity" value="${d.opacity}"></div>
    <div class="swatches">${SHAPE_COLORS.map((col) => `<button data-color="${col}" aria-label="${tr('Colour')} ${`#${col.toString(16).padStart(6, '0')}`}" style="background:#${col.toString(16).padStart(6, '0')}" class="${col === d.color ? 'on' : ''}"></button>`).join('')}</div>
    ${poseHtml(id)}
    <div class="actions"><button data-act="duplicate" title="${tr('A copy beside it (Ctrl+D)')}"><svg class="ico"><use href="#i-copy"/></svg><span>${tr('Duplicate')}</span></button><button data-act="remove" title="${tr('Out of the scene (Delete)')}"><svg class="ico"><use href="#i-trash"/></svg><span>${tr('Remove')}</span></button></div>`;
  updatePose();
  renderPartList();
}
function selectedShape() { return selected && comps[selected]?.shape ? comps[selected] : null; }
$('info').addEventListener('input', (e) => {
  const c = selectedShape();
  if (!c || e.target.dataset.pose) return;
  const t = e.target;
  if (t.dataset.dim) {
    const v = Math.max(1, Number(t.value) || 1);
    c.shape.dims[t.dataset.dim] = v;
    if (c.shape.type === 'cylinder' && t.dataset.dim === 'x') c.shape.dims.z = v;
  }
  if (t.dataset.field === 'opacity') c.shape.opacity = Number(t.value);
  if (t.dataset.field === 'radius') c.shape.radius = Math.max(0, Number(t.value) || 0);
  if (t.dataset.field === 'wall') c.shape.wall = Math.max(0, Number(t.value) || 0);
  if (t.dataset.field === 'name') c.shape.name = t.value || tr('Volume');
  c.refresh();
  updateFootprint();
  saveShapes();
});
$('info').addEventListener('change', (e) => {
  const c = selectedShape();
  if (!c || e.target.dataset.field !== 'type') return;
  c.shape.type = e.target.value;
  if (c.shape.type === 'cylinder') c.shape.dims.z = c.shape.dims.x;
  if (c.shape.type === 'extrude' && !c.shape.profile) c.shape.profile = DESK_PROFILE;
  c.refresh();
  saveShapes();
  shapeEditor(c.id);
});
$('info').addEventListener('click', (e) => {
  const c = selectedShape();
  if (!c) return;
  const col = e.target.closest('[data-color]')?.dataset.color;
  if (col) { c.shape.color = Number(col); c.refresh(); saveShapes(); shapeEditor(c.id); }
});
try {
  for (const def of JSON.parse(localStorage.getItem(SHAPES_KEY) || '[]')) addShape(def);
} catch { /* ignore */ }
try { groups = G.clean(JSON.parse(localStorage.getItem(GROUPS_KEY) || '[]'), (id) => !!comps[id]); } catch { /* ignore */ }
renderPartList();

// =====================================================================
// Configurations: save / load / export / import, undo / redo
// =====================================================================
const CONFIGS_KEY = skey('configs-v1');
// The variant the scene comes from (top bar): remembered with the scene, shared
// by the live sync. savedVariant is what its file holds, to tell when the scene
// has changes that are not saved.
const VARIANT_KEY = skey('variant');
let currentVariant = localStorage.getItem(VARIANT_KEY) || null;
let savedVariant = null;
const variantEntry = (name) => projectConfigs.find((c) => c.name === name);
async function readSaved(name) {
  const entry = variantEntry(name);
  const cfg = entry ? await store.readVariant(entry.file) : localConfigs().find((c) => c.name === name);
  return cfg ? migrateConfig(cfg) : null;
}
// cfg: what is saved under that name, read from its file when not given
function setVariant(name, cfg = null) {
  currentVariant = name || null;
  savedVariant = cfg && migrateConfig(cfg);
  if (currentVariant) localStorage.setItem(VARIANT_KEY, currentVariant); else localStorage.removeItem(VARIANT_KEY);
  sheet?.schedule();
  updateVariantUi();
  if (currentVariant && !cfg) {
    readSaved(name).then((c) => { if (currentVariant === name) { savedVariant = c; updateVariantUi(); } }, () => {});
  }
}
// every value of a is in b (numbers to 0.01)
function within(a, b) {
  if (typeof a === 'number') return typeof b === 'number' && Math.abs(a - b) < 0.01;
  if (a === null || typeof a !== 'object') return a === b;
  if (!b || typeof b !== 'object' || (Array.isArray(a) && a.length !== b.length)) return false;
  return Object.keys(a).every((k) => within(a[k], b[k]));
}
// is the scene what this saved variant holds?
function isScene(saved) {
  if (saved.circuit && !sameCircuit(saved.circuit, project)) return false;
  const now = getConfig('');
  const same = (a, b) => within(a, b) && within(b, a);
  if (layout && saved.board && !same(saved.board, now.board)) return false;
  for (const [id, v] of Object.entries(now.parts)) {
    const s = saved.parts?.[id];
    if (s ? !same(s, v) : !within({ x: v.p[0], z: v.p[2] }, comps[id].home)) return false;
  }
  const bare = (l) => (l || []).map(({ id, ...s }) => s);
  return same(bare(saved.shapes), bare(now.shapes)) && same(saved.groups || [], now.groups || []);
}
function updateVariantUi() {
  const edited = !!savedVariant && !isScene(savedVariant);
  $('var-name').textContent = currentVariant || tr('New layout');
  $('var-name').classList.toggle('saved', !!currentVariant);
  $('var-btn').classList.toggle('edited', edited);
  $('cfg-save').classList.toggle('todo', edited || (!currentVariant && Object.values(comps).some((c) => c.dragRoot === c.id))); // lit: there is something to save
  $('cfg-revert').hidden = !edited;
  $('cfg-revert').title = tr('Go back to “{current}” as it was saved', { current: currentVariant });
  $('var-btn').title = !currentVariant ? tr('This layout has no name yet: Save keeps it as a variant of the project')
    : edited ? tr('“{current}”, with changes that are not saved', { current: currentVariant })
      : tr('Variants: the saved versions of this project, each with its parts, its connections and its layout');
}
// A project opens on a real layout: the scene of the last visit under its own
// name, else the project's default variant (dryfit.json), else another one. Never
// one with other parts than dryfit.json: opening a project does not change it.
async function settleVariant() {
  if (currentVariant && (variantEntry(currentVariant) || localConfigs().some((c) => c.name === currentVariant))) { setVariant(currentVariant); return; }
  const before = snapshot();
  const all = [];
  for (const e of projectConfigs) try { all.push([e, migrateConfig(await store.readVariant(e.file))]); } catch { /* unreadable: not a candidate */ }
  if (snapshot() !== before) return; // the scene changed meanwhile: leave it
  const same = all.find(([, cfg]) => isScene(cfg));
  if (same) { setVariant(same[0].name, same[1]); renderConfigLists(); return; }
  const fits = all.filter(([, cfg]) => !cfg.circuit || sameCircuit(cfg.circuit, project));
  const def = fits.find(([e]) => e.file === `${project.defaultVariant}.json`) || fits.find(([, cfg]) => cfg.circuit) || fits[0];
  if (!def) { setVariant(null); return; }
  if (hadScene) backupScene(tr('Unnamed layout ({stamp})', { stamp: stamp() }));
  loadConfig(def[1], def[0].file, def[0].name);
}
function backupScene(name) {
  const list = localConfigs();
  list.unshift(variantConfig(name));
  localStorage.setItem(CONFIGS_KEY, JSON.stringify(list.slice(0, 30)));
  renderConfigLists();
  log(tr('The scene that was open is kept in this browser (variants menu): {name}.', { name: esc(name) }), '');
}
// the scene, as in a variant (see js/project.js); angles in degrees
function getConfig(name = $('cfg-name').value.trim() || currentVariant || 'Unnamed') {
  const parts = {};
  for (const [id, v] of Object.entries(layoutData())) parts[id] = { p: v.p, r: toDeg(v.r), ...(partOptions[id] || {}) };
  return {
    format: VARIANT_FORMAT, version: 1, name, savedAt: new Date().toISOString().slice(0, 10),
    ...(layout ? { board: PB.cloneLayout(layout) } : {}), parts, shapes: shapesData().map((s) => ({ ...s, r: toDeg(s.r) })),
    ...(groups.length ? { groups: structuredClone(groups) } : {}),
  };
}
// what a variant saves: the scene, and the parts and connections it is made of
const variantConfig = (name) => ({ ...getConfig(name), circuit: circuitOf(project) });
// Load a variant with its own parts and connections, in one step of undo;
// dryfit.json follows. Without any (saved before they were), it takes the project's.
function applyVariant(input) {
  const cfg = migrateConfig(input);
  if (!cfg.circuit || sameCircuit(cfg.circuit, project)) { applyConfig(cfg); return; }
  const next = withCircuit(project, cfg.circuit);
  for (const p of Object.values(next.parts).flatMap((d) => [d, ...Object.values(d.items || {})])) {
    if (p.part && !lib.parts[p.part] && !next.library?.[p.part]) throw new Error(tr('the library has no part {part}', { part: p.part }));
  }
  flushHistory();
  const before = project, scene = getConfig('');
  hist.restoring = true;
  try {
    select(null);
    syncProject(next, cfg.board);
    const lost = next.wires.length - wires.length;
    if (lost > 0) throw new Error(trn(lost, '{n} wire points to an anchor that does not exist (see the console)', '{n} wires point to anchors that do not exist (see the console)'));
  } catch (err) {
    syncProject(before, scene.board);
    applyConfig(scene, { fromHistory: true });
    throw err;
  } finally { hist.restoring = false; }
  applyConfig(cfg);
  if (store.server) writeProject();
}
// load a scene, or an old inkstation config (migrated on the fly): the parts stay the project's
function applyConfig(input, { fromHistory = false, keepSelection = false } = {}) {
  const cfg = migrateConfig(input);
  const keep = keepSelection ? picked : [], onMat = keepSelection && matPicked;
  hist.restoring = true;
  try {
    select(null);
    const side = flipT;
    if (openId && openId === BOARD_ID) unlayBoard();
    if (BOARD_ID) layout = cfg.board?.items ? PB.cloneLayout(cfg.board) : defaultLayout();
    const pose = {};
    for (const k of Object.keys(partOptions)) delete partOptions[k];
    for (const [id, v] of Object.entries(cfg.parts || {})) {
      const { p, r, ...opts } = v;
      if (p) pose[id] = { p, r: toRad(r) };
      if (Object.keys(opts).length) partOptions[id] = opts;
    }
    mountBoard();
    for (const c of Object.values(comps)) if (c.shape) dropShape(c.id);
    shapeSeq = 0;
    for (const def of cfg.shapes || []) addShape({ ...structuredClone(def), r: toRad(def.r) });
    applyLayout(pose);
    applyPartOptions();
    saveBoard();
    saveLayout();
    saveShapes();
    if (openId && openId === BOARD_ID) { flipT = flipTarget = side ? 1 : 0; layBoard(); }
    setGroups(cfg.groups || []);
    if (!fromHistory && cfg.name) $('cfg-name').value = cfg.name;
    updateDesignUi();
    bench?.refresh();
    tools?.refreshCut();
  } finally {
    hist.restoring = false;
  }
  if (keep.length) select(keep);
  if (onMat) pickMat(true, { see: false });
  if (!fromHistory) recordHistory(true);
}

// ---- the project itself (parts and wires): edited through window.ink ----
// The scene follows the new project: parts gone are removed, new ones are
// added at their home position, every wire is rebuilt, and so is the perfboard
// when its items or its nets changed. board: its layout in the scene that comes
// next, if one does, so that nothing looks for a place on the old one.
function syncProject(next, board = null) {
  const prev = project;
  // stand-ins that were made, changed or removed
  const own = JSON.stringify(next.library || {}) !== JSON.stringify(prev.library || {});
  const remade = (part) => own && isOwn(part) && JSON.stringify(next.library?.[part]) !== JSON.stringify(prev.library?.[part]);
  if (own) registerStandins(lib, next);
  if (BOARD_ID && boardIn(next) !== BOARD_ID) dropBoard();
  for (const id of Object.keys(prev.parts)) {
    if (id === boardIn(prev)) continue;
    const n = next.parts[id];
    if (!n || n.part !== prev.parts[id].part || JSON.stringify(n.params) !== JSON.stringify(prev.parts[id].params) || remade(n.part)) removePart(id);
  }
  project = next;
  placeMat();
  clearWires();
  if (!BOARD_ID && boardIn(next)) { // a perfboard joins the project
    BOARD_ID = boardIn(next);
    BOARD_DEF = next.parts[BOARD_ID];
    BOARD_HOME = homeOf(BOARD_DEF.home);
    layout = board?.items ? PB.cloneLayout(board) : defaultLayout();
    document.body.classList.remove('noboard');
    renderBoardPanel();
    mountBoard();
    refreshView();
  } else if (BOARD_ID) {
    BOARD_DEF = next.parts[BOARD_ID];
    const what = ({ items, nets, netColors }) => JSON.stringify([items, nets, netColors]);
    if (what(BOARD_DEF) !== what(prev.parts[BOARD_ID]) || Object.values(BOARD_DEF.items).some((it) => remade(it.part))) {
      if (board?.items) layout = PB.cloneLayout(board);
      for (const id of Object.keys(prev.parts[BOARD_ID].items)) if (!BOARD_DEF.items[id]) delete layout.items[id];
      if (layout.runs) { // wires drawn by hand between pins that are no longer connected
        const runs = PB.cleanRuns(layout, PB.pinHoles(layout, describeItems(BOARD_DEF.items)), BOARD_DEF.nets || []);
        if (runs.length) layout.runs = runs; else delete layout.runs;
      }
      renderBoardPanel();
      mountBoard();
    }
  }
  for (const [id, def] of Object.entries(next.parts)) if (id !== BOARD_ID && !comps[id]) addPart(id, def);
  for (const [id, def] of Object.entries(next.parts)) {
    const lab = comps[id]?.labelEl;
    if (lab && def.label && def.label !== prev.parts[id]?.label) lab.textContent = def.label;
  }
  addProjectWires();
  applyPartOptions();
  rebuildWiresFor(null);
  updateFootprint();
  updateDesignUi();
  SIM = Object.keys(sim.parts).length > 0 || !!sim.firmware;
  document.body.classList.toggle('nosim', !SIM);
  if (!SIM && mode !== 'design') setMode('design');
  panel?.build();
  putGroups(groups);
  if (own && libView) { libView.rebuild(); libraryCards(); }
}
// fn changes a copy of the project; checked, applied to the scene (after: what
// follows there, in the same step), then saved
// to <project>/dryfit.json through dryfit.py and shared with the other browsers
async function editProject(fn, after = null) {
  flushHistory();
  const next = JSON.parse(JSON.stringify(project));
  next.parts ||= {};
  next.wires ||= [];
  const result = fn(next);
  for (const w of next.wires) {
    for (const ref of [w.from, w.to]) {
      if (!ref) continue;
      if (!next.parts[ref[0]] && !BOARD_DEF?.items?.[ref[0]]) throw new Error(`wire end ${ref.join('.')}: no part ${ref[0]} in the project`);
    }
  }
  const before = project;
  syncProject(next);
  // the new wires must reach real anchors, or the edit is undone
  const lost = (next.wires || []).length - wires.length;
  if (lost > 0) { syncProject(before); throw new Error(trn(lost, '{n} wire points to an anchor that does not exist (see the console)', '{n} wires point to anchors that do not exist (see the console)')); }
  after?.(); // the rest of the same step: where the new parts go, their group
  saveBoard();
  saveLayout();
  recordHistory(true);
  await writeProject();
  return result;
}
// one write at a time, in order: undo can follow an edit at once
let writing = Promise.resolve();
function writeProject() {
  const data = project;
  writing = writing.then(async () => {
    const saved = await store.writeProject(data).then(() => true, (err) => { console.warn(err); return false; });
    liveBus.publish({ project: { dir: PROJECT_DIR, rev: Date.now() } });
    liveBus.publishConfig();
    if (!saved) log(tr('Cannot write {inProject}: the change is only in this page.', { inProject: esc(inProject('dryfit.json')) }), 'warn');
  });
  return writing;
}
// connections, pin to pin (js/wiring.js): the cable, the connector on the board
// and the wire under it follow. Pins as 'screen.BUSY', 'esp.GPIO10'.
const connectPins = (a, b) => editProject((pr) => {
  const env = wiringEnv();
  return connect(pr, env, resolveEnd(pr, env, a), resolveEnd(pr, env, b)); // a pin, or the name of a label
});
const labelPin = (a, name, o) => editProject((pr) => {
  const env = wiringEnv();
  return setLabel(pr, env, resolveEnd(pr, env, a), name, o);
});
const disconnectPin = (a) => editProject((pr) => {
  const env = wiringEnv();
  return disconnect(pr, env, resolvePin(pr, env, a));
});
// another browser changed the project file: load it again. → true if it was
// different; the shared scene is applied next, and both make one step
async function reloadProject(v) {
  if (!v || !store.sameProject(v.dir)) return false;
  let next, mine; // read only once our own edits are written: the file may be one edit behind
  do { mine = writing; await mine; next = await store.readProject(); } while (mine !== writing);
  if (JSON.stringify(next) === JSON.stringify(project)) return false;
  flushHistory();
  hist.restoring = true;
  try { syncProject(next); } finally { hist.restoring = false; }
  return true;
}

// ---- history: one snapshot after each change; rapid changes (typing a size) are merged ----
// A step holds the scene and the project (parts, wires, nets): adding a part or
// a connection is undone like a move.
function snapshot() {
  const c = getConfig('');
  delete c.savedAt;
  delete c.name;
  // always in the same order: a part that comes back is the last one built
  const sorted = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
  c.parts = sorted(c.parts);
  if (c.board?.items) c.board = { ...c.board, items: sorted(c.board.items) };
  return JSON.stringify(c);
}
function recordHistory(now = false) {
  if (hist.restoring || hist.hold || !ready) return;
  clearTimeout(hist.timer);
  hist.timer = 0;
  const push = () => {
    hist.timer = 0;
    const snap = { scene: snapshot(), project: JSON.stringify(project) };
    const last = hist.list[hist.idx];
    if (last && last.scene === snap.scene && last.project === snap.project) return;
    if (last?.project === snap.project) snap.project = last.project; // one copy in memory
    hist.list.length = hist.idx + 1;
    hist.list.push(snap);
    if (hist.list.length > 100) hist.list.shift();
    hist.idx = hist.list.length - 1;
    updateHistoryUi();
    liveBus.publishConfig();
  };
  if (now) push(); else hist.timer = setTimeout(push, 300);
}
// several edits that are one step to undo; when one fails, those before it are taken back
async function oneStep(fn) {
  flushHistory();
  const before = project, scene = getConfig('');
  hist.hold = true;
  try { return await fn(); } catch (err) {
    select(null);
    if (project !== before) syncProject(before, scene.board);
    applyConfig(scene, { fromHistory: true });
    await writeProject();
    throw err;
  } finally { hist.hold = false; recordHistory(true); }
}
function flushHistory() { if (hist.timer) recordHistory(true); }
function undo() {
  flushHistory();
  if (hist.idx <= 0) { log(tr('Nothing to undo.'), ''); return; }
  goToStep(hist.idx - 1);
}
function goToStep(idx) {
  hist.idx = idx;
  const step = hist.list[idx], onMat = matPicked;
  const scene = JSON.parse(step.scene), edited = step.project !== JSON.stringify(project);
  if (edited) {
    hist.restoring = true;
    try { select(null); syncProject(JSON.parse(step.project), scene.board); } finally { hist.restoring = false; }
  }
  applyConfig(scene, { fromHistory: true });
  if (onMat) pickMat(true, { see: false }); // the size of the mat is undone under the eye
  updateHistoryUi();
  if (edited) writeProject(); else liveBus.publishConfig();
}
function redo() {
  flushHistory();
  if (hist.idx >= hist.list.length - 1) return;
  goToStep(hist.idx + 1);
}
function updateHistoryUi() {
  $('cfg-undo').disabled = hist.idx <= 0;
  $('cfg-redo').disabled = hist.idx >= hist.list.length - 1;
  for (const h of ['undo', 'redo']) document.querySelector(`#sheet-bar [data-hist="${h}"]`).disabled = $(`cfg-${h}`).disabled;
  updateVariantUi();
}
$('cfg-undo').addEventListener('click', undo);
$('cfg-redo').addEventListener('click', redo);
$('sheet-bar').addEventListener('click', (e) => { const h = e.target.closest('[data-hist]')?.dataset.hist; if (h) sheet.cancel(); if (h === 'undo') undo(); if (h === 'redo') redo(); });

// ---- named configs kept in this browser ----
function localConfigs() {
  try { return JSON.parse(localStorage.getItem(CONFIGS_KEY) || '[]'); } catch { return []; }
}
async function saveNamedConfig() {
  const name = $('cfg-name').value.trim() || tr('Layout {date}', { date: new Date().toLocaleDateString('sv-SE') });
  $('cfg-name').value = name;
  if (store.server) {
    try {
      const file = await store.writeVariant(variantConfig(name));
      await loadVariantList();
      setVariant(name, variantConfig(name));
      renderConfigLists();
      liveBus.publishConfig();
      log(tr('Variant “{name}” saved: {inProject}.', { name, inProject: inProject(`variants/${file}`) }), 'ok');
      return;
    } catch (err) {
      log(tr('The server could not write it ({error}): the variant is kept in this browser.', { error: err.message }), 'warn');
    }
  }
  const list = localConfigs().filter((c) => c.name !== name);
  list.unshift(variantConfig(name));
  localStorage.setItem(CONFIGS_KEY, JSON.stringify(list));
  setVariant(name, variantConfig(name));
  renderConfigLists();
  log(tr('Variant “{name}” kept in this browser. “Download .json” keeps a file of it.', { name }), 'ok');
}
$('cfg-save').addEventListener('click', () => {
  // nothing named yet: ask for a name first, in the variants menu
  if (!currentVariant && !$('cfg-name').value.trim()) { toggleVariantMenu(true); $('cfg-name').value = tr('First layout'); $('cfg-name').select(); return; }
  saveNamedConfig();
});
$('cfg-revert').addEventListener('click', async () => {
  const saved = savedVariant, name = currentVariant;
  if (saved && await mayReplace(name, saved)) loadConfig(structuredClone(saved), tr('as it was saved'), name);
});
$('cfg-save2').addEventListener('click', () => { saveNamedConfig(); toggleVariantMenu(false); });
$('cfg-name').addEventListener('keydown', (e) => { if (e.key === 'Enter') { saveNamedConfig(); toggleVariantMenu(false); } });
// the variants menu (top bar): the layouts of the project, the browser backups, files
function toggleVariantMenu(open = $('var-menu').hidden) {
  $('var-menu').hidden = !open;
  $('var-btn').setAttribute('aria-expanded', String(open));
  if (!open) $('cfg-name').value = currentVariant || ''; // a name typed and not used is not for the next Save
  if (open) {
    const r = $('var-btn').getBoundingClientRect();
    $('var-menu').style.left = `${Math.max(8, r.left)}px`;
  }
}
$('var-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleProjectMenu(false); toggleVariantMenu(); });
addEventListener('click', (e) => { if (!e.target.closest('#var-menu, #var-btn, #cfg-save')) toggleVariantMenu(false); });
// The scene on screen is about to be replaced: ask first when it has changes
// that are not saved. → false to stay
const unsaved = () => (currentVariant ? !!savedVariant && !isScene(savedVariant)
  : hist.idx > 0 || Object.values(comps).some((c) => c.shape)); // a layout with no name yet
async function mayReplace(name, cfg, again = name === currentVariant) {
  flushHistory();
  // the variant on screen was saved without its parts, and the other brings its own
  const parts = !savedVariant?.circuit && !!cfg?.circuit && Object.keys(project.parts).length > 0 && !sameCircuit(cfg.circuit, project);
  if (!unsaved() && !parts) return true;
  toggleVariantMenu(false);
  const actions = again ? [{ id: 'drop', label: tr('Drop my changes'), primary: true }]
    : currentVariant ? [{ id: 'drop', label: tr('Load without saving') }, { id: 'save', label: tr('Save, then load'), primary: true }]
      : [{ id: 'drop', label: tr('Load without saving') }, { id: 'keep', label: tr('Keep a backup, then load'), primary: true }];
  const now = await confirmDialog({
    title: again ? tr('Go back to the saved “{name}”?', { name }) : tr('Your changes are not saved'),
    text: again ? `${tr('The positions, the volumes and the layout of the perfboard go back to what was saved.')} ${cfg?.circuit ? tr('So do the parts and the connections.') : tr('It was saved without its parts and connections: those on the bench stay.')}`
      : currentVariant && parts ? tr('“{current}” was saved without its parts and connections, and “{name}” brings its own. Save first to keep those on the bench.', { current: currentVariant, name })
      : currentVariant ? tr('You changed “{current}” since it was saved. Loading “{name}” replaces what is on screen.', { current: currentVariant, name })
        : tr('This layout has no name yet. Loading “{name}” replaces it; a backup stays in this browser, in the variants menu.', { name }),
    actions,
  });
  if (now === 'save') { $('cfg-name').value = currentVariant; await saveNamedConfig(); }
  if (now === 'keep') backupScene(tr('Unnamed layout ({stamp})', { stamp: stamp() }));
  return !!now;
}
function loadConfig(cfg, from, name = cfg.name) {
  try {
    applyVariant(cfg);
    setVariant(name, cfg);
    liveBus.publishConfig();
    toggleVariantMenu(false);
    renderConfigLists();
    log(`${tr('Variant “{name}” loaded ({from}). Ctrl+Z goes back.', { name: cfg.name || tr('unnamed'), from })}${cfg.circuit ? '' : ` ${tr('It was saved without its parts and connections: it takes those of the project. Save it to keep them with it.')}`}`, 'ok');
  } catch (err) {
    log(tr('Cannot load this variant: {error}.', { error: err.message }), 'warn');
  }
}

// ---- files ----
$('cfg-export').addEventListener('click', () => {
  const cfg = variantConfig();
  const slug = slugify(cfg.name);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 2)], { type: 'application/json' }));
  a.download = `${project.name}-${slug}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  log(tr('{download} downloaded.', { download: a.download }), 'ok');
});
$('cfg-import').addEventListener('click', () => $('cfg-file').click());
$('cfg-file').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let cfg;
  try { cfg = JSON.parse(await f.text()); } catch { log(tr('{name} is not a valid JSON file.', { name: f.name }), 'warn'); return; }
  if (await mayReplace(cfg.name || f.name, cfg, false)) loadConfig(cfg, f.name);
});

function slugify(t) {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'config';
}

// ---- lists: the variants of the project, and what this browser keeps (the
// automatic backups, or every save when the page has no dryfit.py to write files) ----
let projectConfigs = [];
function renderConfigLists() {
  const loc = localConfigs();
  updateVariantUi();
  if (currentVariant && document.activeElement !== $('cfg-name')) $('cfg-name').value = currentVariant;
  const cur = (n) => (n === currentVariant ? ' class="current" aria-current="true"' : '');
  $('cfg-project').innerHTML = projectConfigs.length
    ? projectConfigs.map((c, i) => `<li data-project="${i}"${cur(c.name)} title="${tr('Load {file}', { file: esc(c.file) })}"><span>${esc(c.name)}</span></li>`).join('')
    : `<li class="empty">${store.server ? tr('No variant yet: name this layout above and save it.') : tr('No variant in this project.')}</li>`;
  $('cfg-local-title').textContent = store.server ? tr('Backups in this browser ({n})', { n: loc.length }) : tr('Saved in this browser ({n})', { n: loc.length });
  $('cfg-local-box').hidden = store.server && !loc.length;
  if (!store.server) $('cfg-local-box').open = true;
  $('cfg-local').innerHTML = loc.length
    ? loc.map((c, i) => `<li data-local="${i}"${cur(c.name)} title="${tr('Load')}"><span>${esc(c.name)}</span><small>${esc(c.savedAt || '')}</small><button data-dellocal="${i}" title="${tr('Delete')}" aria-label="${tr('Delete')}">×</button></li>`).join('')
    : `<li class="empty">${tr('Nothing yet.')}</li>`;
}
$('cfg-local').addEventListener('click', async (e) => {
  const del = e.target.closest('[data-dellocal]')?.dataset.dellocal;
  const list = localConfigs();
  if (del !== undefined) {
    const [gone] = list.splice(Number(del), 1);
    localStorage.setItem(CONFIGS_KEY, JSON.stringify(list));
    renderConfigLists();
    log(tr('“{name}” deleted from this browser.', { name: gone.name }), '');
    return;
  }
  const i = e.target.closest('[data-local]')?.dataset.local;
  if (i !== undefined && await mayReplace(list[Number(i)].name, list[Number(i)])) loadConfig(list[Number(i)], tr('this browser'));
});
$('cfg-project').addEventListener('click', async (e) => {
  const i = e.target.closest('[data-project]')?.dataset.project;
  if (i === undefined) return;
  const entry = projectConfigs[Number(i)];
  let cfg;
  try { cfg = await store.readVariant(entry.file); } catch { log(tr('Cannot read {inProject}.', { inProject: inProject(`variants/${entry.file}`) }), 'warn'); return; }
  if (await mayReplace(entry.name, cfg)) loadConfig(cfg, entry.file, entry.name);
});
async function loadVariantList() { try { projectConfigs = await store.listVariants(); } catch { /* none */ } }
await loadVariantList();
renderConfigLists();
recordHistory(true);
updateHistoryUi();

// ---- the project menu (header): home, new, open, save a copy, recent ----
const goToProject = (path) => { location.href = `workspace.html?project=${encodeURIComponent(path)}`; };
const session = store.server ? await getSession() : null;
$('brand-project').textContent = project.name;
$('prj-path').textContent = PROJECT_DIR;
for (const b of document.querySelectorAll('#prj-menu [data-prj]')) if (b.dataset.prj !== 'home' && !store.server) { b.disabled = true; b.title = tr('Read-only: start dryfit with python dryfit.py'); }
function toggleProjectMenu(open = $('prj-menu').hidden) {
  $('prj-menu').hidden = !open;
  $('prj-btn').setAttribute('aria-expanded', String(open));
  if (open) $('prj-menu').style.left = `${Math.max(8, $('prj-btn').getBoundingClientRect().left)}px`;
}
$('prj-btn').addEventListener('click', (e) => { e.stopPropagation(); toggleVariantMenu(false); toggleProjectMenu(); });
addEventListener('click', (e) => { if (!e.target.closest('#prj-menu')) toggleProjectMenu(false); });
const parentOf = (p) => p.replace(/[\\/][^\\/]+$/, '');
$('prj-menu').addEventListener('click', async (e) => {
  const act = e.target.closest('[data-prj]')?.dataset.prj;
  const recent = e.target.closest('[data-path]')?.dataset.path;
  if (!act && !recent) return;
  toggleProjectMenu(false);
  if (recent) return goToProject(recent);
  if (act === 'home') location.href = './';
  if (act === 'new') {
    const made = await projectDialog({ title: tr('New project'), action: tr('Create project'), location: PROJECT_DIR.startsWith(session.root) ? session.home : parentOf(PROJECT_DIR), about: true, submit: createProject });
    if (made) goToProject(made.path);
  }
  if (act === 'open') {
    const path = await chooseFolder(tr('Open a dryfit project (a folder with a dryfit.json)'), parentOf(PROJECT_DIR));
    if (!path) return;
    try { goToProject((await openProject(path)).path); } catch (err) { log(`${err.message}.`, 'warn'); }
  }
  if (act === 'copy') {
    const copy = await projectDialog({
      title: tr('Save a copy as'), action: tr('Save copy'), name: tr('{name} copy', { name: project.name }), location: parentOf(PROJECT_DIR),
      submit: async (folder, name) => {
        const c = await saveProjectAs(PROJECT_DIR, folder, name);
        // the scene on screen goes along, as a variant of the copy
        await writeVariantIn(c.path, variantConfig($('cfg-name').value.trim() || tr('Scene on screen'))).catch(() => {});
        return c;
      },
    });
    if (copy) goToProject(copy.path);
  }
});
const others = (session?.recent || []).filter((p) => p.path !== PROJECT_DIR).slice(0, 6);
$('prj-recent-group').hidden = !others.length;
$('prj-recent').innerHTML = others.map((p) => `<button role="menuitem" data-path="${esc(p.path)}" title="${esc(p.path)}">${esc(p.name)}</button>`).join('');

// ---- the parts library: a drawer beside the left panel (Add a part, or A), while building ----
let libView = null;
let libOpen = false;
function setLibraryOpen(open) {
  if (open && mode !== 'design') return;
  if (open) tools?.setTape(false);
  libOpen = open;
  $('library').hidden = !open;
  $('lib-btn').setAttribute('aria-expanded', String(open));
  document.body.classList.toggle('lib-open', open);
  if (!open) closePartSheet();
  frameView();
  if (openId && openId === BOARD_ID && !sheet?.open) goView(frameOf([board])); // the board keeps the free space
  if (open && !libView) {
    libView = libraryView($('lib-grid'), lib, { pxPerMm: 2, onOpen: (id) => openPartSheet(lib, id, sheetOptions(id)) });
    libraryCards();
  }
  if (open) filterLibrary();
  sheet?.resize();
  savePrefs();
}
// on the perfboard bench, the drawer shows what goes in its holes; a part that
// cannot be added says so on its card, before anyone tries
const goesOnBoard = (id) => { const m = lib.meta(id); return m.mounts === 'perfboard' || !!m.footprint; };
function filterLibrary() {
  if (!libView) return;
  const onBoard = !!openId && openId === BOARD_ID;
  $('lib-volumes').hidden = onBoard || !!sheet?.open; // they go in the scene
  const q = $('lib-search').value.trim();
  libView.filter(q, onBoard ? goesOnBoard : null);
  $('lib-grid').querySelector('.lib-none').innerHTML = `${q ? tr('No part called “{q}” yet.', { q: esc(q) }) : tr('Nothing here.')}${store.server ? ` <button data-new-part>${tr('Make it')}</button>` : ''}`;
  $('lib-tip').textContent = onBoard ? tr('What goes in the holes of the perfboard. Drag it onto the board, or click it.')
    : sheet?.open ? tr('Drag a part onto the page. Click it for its sheet.') : tr('Drag a part onto the mat. Click it for its sheet.');
  for (const b of $('lib-grid').querySelectorAll('.lib-part')) {
    const blocked = sheetOptions(b.dataset.id).addBlocked;
    b.classList.toggle('blocked', !!blocked);
    b.title = blocked || lib.meta(b.dataset.id).description || '';
    b.querySelector('.lib-badge')?.remove();
    if (blocked) b.querySelector('.lib-name').insertAdjacentHTML('afterend', `<span class="lib-badge">${store.server ? tr('Already in') : tr('Read-only')}</span>`);
  }
}
function libraryCards() {
  for (const b of $('lib-grid').querySelectorAll('.lib-part')) b.draggable = true;
  filterLibrary();
}
// a part the library does not have: a stand-in, or Claude for the real model
async function newStandin(name = $('lib-search').value.trim()) {
  const r = await standinDialog({ name, claude: true, listen: sounds.listen });
  if (r?.claude) claude.ask('model', r.claude);
  if (!r?.def) return;
  const id = ownId(r.def.name, lib.parts);
  $('lib-search').value = '';
  try {
    await oneStep(async () => { await setStandin(id, r.def); await addFromLibrary(id); });
  } catch (err) { flash(tr('Cannot make it: {error}.', { error: err.message })); }
}
async function changeStandin(id) {
  const r = await standinDialog({ def: project.library[id], listen: sounds.listen });
  if (r?.def) try { await setStandin(id, r.def); flash(tr('{name} is changed, wherever it is used.', { name: r.def.name }), 'ok'); } catch (err) { flash(tr('Cannot change it: {error}.', { error: err.message })); }
}
const usesOf = (pr, part) => [...Object.entries(pr.parts), ...Object.values(pr.parts).flatMap((p) => Object.entries(p.items || {}))].filter(([, d]) => d.part === part).map(([id]) => id);
// def: null takes it out of the project's library
function setStandin(id, def) {
  if (!def) {
    const used = usesOf(project, id);
    if (used.length) throw new Error(tr('{name} is used in the project ({list})', { name: lib.meta(id).name, list: used.map(nameOf).join(', ') }));
    return editProject((pr) => { delete pr.library[id]; if (!Object.keys(pr.library).length) delete pr.library; });
  }
  const { def: clean, error } = checkStandin(def);
  if (error) throw new Error(error.replace(/\.$/, ''));
  const was = project.library?.[id], gone = was ? [...was.pins, ...(was.pins2 || [])].filter((p) => ![...clean.pins, ...(clean.pins2 || [])].includes(p)) : [];
  const nl = gone.length ? netlist(project, wiringEnv()) : null;
  for (const u of nl ? usesOf(project, id) : []) for (const p of gone) if (nl.nodeOf.get(`${project.parts[u] ? '' : '@'}${u}.${p}`)) throw new Error(tr('the pin {p} is connected: disconnect it first', { p }));
  if (was?.grid && !clean.grid && usesOf(project, id).some((u) => !project.parts[u])) throw new Error(tr('it is on the perfboard, so its pins must fit the holes'));
  return editProject((pr) => { pr.library = { ...pr.library, [id]: clean }; });
}
$('library').addEventListener('click', (e) => { if (e.target.closest('[data-new-part]')) newStandin(); });
// another library part in place of one, with the same connections: the real model
// of a stand-in, or another module with the same pins. pins: { old: new } names
async function swapPart(id, part, pins = {}) {
  const onBoard = !project.parts[id] && !!BOARD_DEF?.items?.[id];
  const def = onBoard ? BOARD_DEF.items[id] : project.parts[id];
  if (!def?.part || id === BOARD_ID) throw new Error(`no part ${id} in the project`);
  if (!lib.parts[part]) throw new Error(`unknown part ${part} (see ink.library()); a part that was just added to the library needs the page to be loaded again: ink.reload()`);
  const meta = lib.meta(part), nl = netlist(project, wiringEnv()), key = (p) => `${onBoard ? '@' : ''}${id}.${p}`;
  if (meta.mounts || meta.category === 'prototyping') throw new Error(tr('{name} cannot take its place', { name: meta.name }));
  const used = Object.keys(lib.meta(def.part).pins || {}).filter((p) => nl.nodeOf.get(key(p))?.pins.length > 1);
  const lost = used.filter((p) => !meta.pins?.[pins[p] ?? p]);
  if (lost.length) throw new Error(`${meta.name} has no pin ${lost.join(', ')} (its pins: ${Object.keys(meta.pins || {}).join(', ')}); say which is which with { pins: { ${lost[0]}: '…' } }`);
  if (onBoard && !meta.footprint) throw new Error(tr('{name} does not go in the holes of a perfboard: take {id} off first', { name: meta.name, id }));
  const links = used.map((p) => [p, nl.nodeOf.get(key(p)).pins.filter((k) => k !== key(p))]);
  const place = onBoard ? { ...layout.items[id] } : layoutData()[id], labels = project.sheet?.labels;
  return oneStep(async () => {
    for (const p of used) if (netlist(project, wiringEnv()).nodeOf.get(key(p))?.pins.length > 1) await disconnectPin(key(p));
    await editProject((pr) => { const d = onBoard ? pr.parts[BOARD_ID].items[id] : pr.parts[id]; d.part = part; delete d.options; delete d.params; });
    if (!onBoard && place) window.ink.set(id, { p: place.p, r: toDeg(place.r) });
    await connectAll(links.flatMap(([p, others]) => others.map((k) => [key(pins[p] ?? p), k])), connectPins);
    if (labels) await editProject((pr) => carryLabels(pr, wiringEnv(), labels, (k) => { const p = used.find((x) => key(x) === k); return p ? key(pins[p] ?? p) : k; }));
    return usesOf(project, def.part).length || !isOwn(def.part) ? null : setStandin(def.part, null); // the stand-in has done its time
  });
}
async function replacePart(id) {
  const old = comps[id].part, onBoard = !project.parts[id], nl = netlist(project, wiringEnv());
  const used = Object.keys(lib.meta(old).pins || {}).filter((p) => nl.nodeOf.get(`${onBoard ? '@' : ''}${id}.${p}`)?.pins.length > 1);
  const parts = Object.keys(lib.parts).filter((p) => p !== old).map((p) => lib.meta(p)).filter((m) => !m.mounts && m.category !== 'prototyping' && (!onBoard || m.footprint));
  const r = await swapDialog({ name: nameOf(id), used, parts });
  if (r?.claude) claude.ask('replace', nameOf(id));
  if (r?.part) try { await swapPart(id, r.part, r.pins); flash(tr('{name} took the place of the stand-in.', { name: lib.meta(r.part).name }), 'ok'); } catch (err) { flash(tr('Cannot replace it: {error}.', { error: err.message })); }
}
// a ready-made circuit on an empty project, in one step (js/starters.js)
async function applyStarter(id) {
  const s = STARTERS.find((x) => x.id === id);
  if (!s) throw new Error(`no such starter (${STARTERS.map((x) => x.id).join(', ')})`);
  if (Object.keys(project.parts).length) throw new Error('a starter is for an empty project');
  return oneStep(async () => {
    await addBoard([0, 0, 0]);
    for (const [k, [part, label, at]] of Object.entries(s.board)) await addItem(k, { kind: 'module', part, name: tr('The {label}', { label }), label, labelY: 12 }, { at });
    for (const [k, [part, label, [x, z], options]] of Object.entries(s.parts)) { await window.ink.add(k, part, { label, p: [x, 0, z] }); if (options) window.ink.set(k, options); }
    for (const [a, b] of s.links) await window.ink.connect(a, b);
    changeLayout((l) => { for (const [k, at] of Object.entries(s.holes)) l.items[k].at = at; });
    return s;
  });
}
$('lib-btn').addEventListener('click', () => { setLibraryOpen(!libOpen); if (libOpen) $('lib-search').focus(); });
$('lib-close').addEventListener('click', () => setLibraryOpen(false));

// ---- the parts tree (Project tab): every part, the board items under the board ----
function partLabel(id) {
  const c = comps[id];
  return c?.labelEl?.textContent || project.parts[id]?.label || BOARD_DEF?.items?.[id]?.label || BOARD_DEF?.items?.[id]?.name || id;
}
function renderPartList() {
  const roots = Object.keys(comps).filter((id) => comps[id].dragRoot === id && !comps[id].shape);
  // a board item: a module mounted on the board is a part of its own (selected as
  // such); a header, passives or pads select the board. Item ids may be part ids
  // too (the screen's connector is 'screen'), so items carry data-item.
  const off = (id) => (openIds && !leavesOf(id).every((x) => openIds.has(x)) ? ' off' : '');
  const row = (id, depth = 0, item = false) => {
    const it = item && BOARD_DEF.items[id];
    const c = item ? (comps[id]?.dragRoot === BOARD_ID ? comps[id] : null) : comps[id];
    const label = it ? it.label || it.name || id : partLabel(id);
    const meta = (c?.part && lib.meta(c.part)) || (it?.part && lib.meta(it.part)) || null;
    const sub = meta?.name && meta.name !== label ? meta.name : (it ? KIND_TEXT[it.kind] : '');
    const icon = id === BOARD_ID && !item ? 'board' : it && !meta ? { header: 'cable', pads: 'link', passives: 'resistor' }[it.kind] || 'chip' : CATEGORY_ICON[meta?.category] || 'chip';
    const target = c ? id : BOARD_ID;
    return `<li data-id="${esc(target)}"${item ? ` data-item="${esc(id)}"` : ''} tabindex="0" style="--d:${depth}" class="${depth ? 'child' : ''}${c && picked.includes(id) ? ' sel' : ''}${off(target)}" title="${esc(sub)}">
      <svg class="ico"><use href="#i-${icon}"/></svg><span>${esc(it ? itemTitle(label) : label)}</span>${id === BOARD_ID && !item && openId !== BOARD_ID ? `<button data-open-row title="${tr('Alone on screen: its blocks, and the wires underneath (B)')}">${tr('Open')}</button>` : ''}</li>`;
  };
  const volume = (id, depth) => { // stands out from the parts by its colour, and its sizes
    const s = comps[id].shape;
    return `<li data-id="${esc(id)}" tabindex="0" style="--d:${depth}" class="vol${depth ? ' child' : ''}${picked.includes(id) ? ' sel' : ''}${off(id)}" title="${esc(`${s.name}, ${dimsText(s)}`)}">
      <i style="--c:#${s.color.toString(16).padStart(6, '0')}"></i><span>${esc(s.name)}</span><span class="muted">${dimsText(s).replace(/ mm$/, '')}</span></li>`;
  };
  const html = [], done = new Set();
  const add = (id, depth) => {
    done.add(id);
    const g = !comps[id] && G.find(groups, id);
    if (g) {
      const shut = folded.has(id), n = leavesOf(id).length;
      html.push(`<li data-id="${esc(id)}" tabindex="0" style="--d:${depth}" class="group${depth ? ' child' : ''}${picked.includes(id) ? ' sel' : ''}${off(id)}">
        <svg class="ico"><use href="#i-group"/></svg><span>${esc(g.name)}</span><span class="muted">${trn(n, '{n} thing', '{n} things')}</span>
        <button class="fold${shut ? '' : ' open'}" data-fold="${esc(id)}" title="${shut ? tr('Show what is in it') : tr('Hide what is in it')}" aria-expanded="${!shut}"><svg class="ico"><use href="#i-chev-down"/></svg></button></li>`);
      if (!shut) for (const m of g.members) if (comps[m] || isGroup(m)) add(m, depth + 1);
      return;
    }
    if (comps[id].shape) { html.push(volume(id, depth)); return; }
    html.push(row(id, depth));
    if (id === BOARD_ID) for (const it of Object.keys(BOARD_DEF.items || {})) html.push(row(it, depth + 1, true));
  };
  for (const id of [...roots, ...groups.map((g) => g.id)]) { const u = G.topOf(groups, id); if (!done.has(u)) add(u, 0); }
  // the volumes that are in no group: under one line, which folds them
  const loose = Object.values(comps).filter((c) => c.shape && !done.has(c.id)).map((c) => c.id);
  if (loose.length && !(openIds && !loose.some((id) => openIds.has(id)))) { // not on screen, not in the way
    const open = volumesOpen ?? loose.length <= 6;
    const inside = loose.filter((id) => picked.includes(id));
    html.push(`<li class="head" data-fold-volumes tabindex="0" role="button" aria-expanded="${open}"><svg class="ico"><use href="#i-shapes"/></svg><span>${tr('Volumes')}</span><span class="count">${loose.length}</span><svg class="ico chev"><use href="#i-chev-down"/></svg></li>`);
    for (const id of open ? loose : inside) html.push(volume(id, 1)); // folded: the ones that are picked still show
  }
  $('part-list').innerHTML = html.join('') || `<li class="empty">${tr('Nothing here yet. Add a part from the library, or a volume.')}</li>`;
  $('parts-count').textContent = roots.length + Object.values(comps).filter((c) => c.shape).length || '';
}
// a click in a list picks the thing itself, even inside a group
function pickFromList(e) {
  if (e.target.closest('[data-fold-volumes]')) { volumesOpen = e.target.closest('li').getAttribute('aria-expanded') !== 'true'; renderPartList(); savePrefs(); return; }
  const li = e.target.closest('li[data-id]');
  if (!li) return;
  const fold = e.target.closest('[data-fold]')?.dataset.fold;
  if (fold) { if (!folded.delete(fold)) folded.add(fold); renderPartList(); return; }
  if (e.target.closest('[data-open-row]')) { goPlace('board'); return; }
  if (e.target.closest('button')) return;
  const id = li.dataset.id;
  if (!comps[id] && !isGroup(id)) return;
  if (openIds && !leavesOf(id).every((x) => openIds.has(x))) openThing(null); // it is outside
  if (li.dataset.item && mode === 'design' && !adds(e)) { openThing(BOARD_ID); if (flipTarget) flipBoard(); bench.setTool('move'); selectBlock(li.dataset.item); return; } // a block: on its bench
  if (adds(e)) toggle(id);
  else if (e.detail === 2 && mode === 'design' && (isGroup(id) || id === BOARD_ID)) openThing(id); // the list is drawn again at each click: no dblclick here
  else select(id);
}
$('part-list').addEventListener('click', pickFromList);
for (const el of [$('part-list')]) {
  el.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-id], [data-fold-volumes]')) { e.preventDefault(); e.target.click(); }
  });
}
renderPartList();
function sheetOptions(partId) {
  const m = lib.meta(partId);
  return {
    more: m.standin && store.server ? [
      { icon: 'ruler', label: tr('Change it'), title: tr('Its name, its size, its pins'), run: () => changeStandin(partId) },
      { icon: 'spark', label: tr('Get the real model'), title: tr('Ask Claude to model it from its datasheet or your photos'), run: () => claude.ask('replace', m.name) },
      { icon: 'trash', label: tr('Remove'), title: tr('Out of the library of this project'), run: async () => { try { await setStandin(partId, null); } catch (err) { flash(tr('Cannot remove it: {error}.', { error: err.message })); } } },
    ] : [],
    onAdd: addFromLibrary,
    addLabel: m.mounts || (openId && openId === BOARD_ID) ? tr('Add to the perfboard') : sheet?.open ? tr('Add to the project') : tr('Add to the scene'),
    addBlocked: !store.server ? tr('Read-only: start dryfit with python dryfit.py to change the project.')
      : m.category === 'prototyping' && BOARD_ID ? tr('This project already has its perfboard, and a project has one at most. Open it (B) to change its size and what is on it.') : null,
  };
}
// a free spot on the mat, as close as possible to what the camera looks at, whose
// footprint does not overlap what is already there
const boxFor = (partId) => new THREE.Box3().setFromObject(lib.build(partId, lib.meta(partId).category === 'prototyping' ? { layout: NEW_BOARD, items: {}, nets: [] } : {}).group);
function freeSpot(partId) {
  const size = boxFor(partId).getSize(new THREE.Vector3());
  const eye = sheet?.open || openBack ? { x: 0, z: 0 } : controls.target, spots = [];
  const taken = Object.values(comps).filter((c) => c.dragRoot === c.id && (c.group.visible || c.group.userData.viewOff))
    .map((c) => new THREE.Box3().setFromObject(c.group).expandByScalar(5));
  const [left, back, right, front] = matSides;
  for (let z = front - 20 - size.z / 2; z > back + size.z / 2; z -= 10) {
    for (let x = left + 20 + size.x / 2; x < right - size.x / 2; x += 10) {
      const b = new THREE.Box3(new THREE.Vector3(x - size.x / 2, 0, z - size.z / 2), new THREE.Vector3(x + size.x / 2, size.y, z + size.z / 2));
      if (!taken.some((t) => t.intersectsBox(b))) spots.push([x, 0, z]);
    }
  }
  const far = ([x, , z]) => Math.hypot(x - eye.x, z - eye.z);
  return spots.sort((a, b) => far(a) - far(b))[0] || [0, 0, 0];
}
// where: { at: [x, y, z] on the mat, hole: [col, row] on the perfboard, onBoard,
//          page: [x, y] on the blueprint }
async function addFromLibrary(partId, where = {}) {
  const m = lib.meta(partId);
  // an id starts with a letter: 18650-holder becomes power-18650-holder
  const name = partId.split('/').pop().replace(/[^a-z0-9]+/gi, '-');
  const base = /^[a-z]/i.test(name) ? name : `${m.category}-${name}`;
  let id = base, n = 2;
  while (taken(id) || BOARD_DEF?.items?.[id]) id = `${base}-${n++}`;
  const bench0 = !!openId && openId === BOARD_ID;
  try {
    if (m.category === 'prototyping') {
      await addBoard(where.at);
      flash(tr('A perfboard: open it to put things in its holes, and change its size on the right.'), 'ok');
      if (!sheet.open) select(BOARD_ID);
    } else if (m.mounts === 'perfboard' || (m.footprint && (where.onBoard || bench0))) {
      const hadBoard = !!BOARD_ID, short = { 'components/resistor': 'r', 'components/ceramic-capacitor': 'c', 'components/pin-header': 'header', 'components/solder-pads': 'pads' }[partId];
      if (short) { n = 1; while (taken(`${short}${n}`) || BOARD_DEF?.items?.[`${short}${n}`]) n++; id = `${short}${n}`; }
      const label = short?.length === 1 ? id.toUpperCase() : null;
      const item = m.mounts ? { ...PB.itemFrom(m.item), ...(label ? { label } : {}) }
        : { kind: 'module', part: partId, name: tr('The {name}', { name: m.name }), label: m.name, labelY: 12 };
      await addItem(id, item, { near: where.hole || null, page: where.page });
      if (bench0) { bench.setTool('move'); selectBlock(id); }
      log(tr('{name} added to the perfboard as “{id}”.', { name: m.name, id }), 'ok');
      if (!hadBoard) flash(tr('{name} goes in the holes of a perfboard: the project now has one.', { name: m.name }), 'ok');
      else if (sheet.open && m.item && (m.item.kind === 'header' || m.item.kind === 'pads')) flash(tr('{name} added to the perfboard. It is not a block of the blueprint: a part you connect to the board gets its own connector by itself.', { name: m.name }), 'ok');
    } else {
      await window.ink.add(id, partId, { p: where.at || freeSpot(partId), label: m.name, page: where.page });
      if (!sheet.open) select(id);
      log(tr('{name} added as “{id}”. Drag it into place; it is saved in dryfit.json.', { name: m.name, id }), 'ok');
    }
  } catch (err) {
    flash(tr('Cannot add {name}: {error}.', { name: m.name, error: err.message }));
  }
}
const pagePlace = (pr, key, page) => { if (page) pr.sheet = { ...pr.sheet, blocks: { ...(pr.sheet?.blocks || sheet.places()), [key]: { at: page } } }; };

// ---- the perfboard and what is on it ----
async function addBoard(at = null, id = 'board') {
  if (BOARD_ID) throw new Error(tr('this project already has its perfboard'));
  const base = id;
  let n = 2;
  while (taken(id)) id = `${base}-${n++}`;
  const [x, , z] = at || freeSpot('prototyping/perfboard');
  await editProject((pr) => { pr.parts[id] = { part: 'prototyping/perfboard', label: tr('Perfboard'), labelY: 2, home: { p: [x, PB.BOARD_LIFT, z], r: [0, 0, 0] }, items: {}, nets: [], netColors: {} }; });
  return id;
}
// put an item in the holes of the perfboard, which is added when there is none.
// at: exactly there; near: there if it is free, else as close as possible
async function addItem(id, item, { at = null, near = null, rot = 0, page = null } = {}) {
  if (!BOARD_ID) await addBoard();
  if (BOARD_DEF.items[id]) throw new Error(tr('the perfboard already has something called {id}', { id }));
  const info = PB.describeItems({ [id]: item }, lib, { items: { [id]: { at: [0, 0], rot } } })[id];
  const inside = ([i, j]) => [Math.min(Math.max(i, 0), Math.max(0, layout.cols - info.w)), Math.min(Math.max(j, 0), Math.max(0, layout.rows - info.h))];
  const others = describeItems(BOARD_DEF.items);
  const free = ([i, j]) => !Object.entries(others).some(([k, it]) => { const a = layout.items[k]?.at; return a && i < a[0] + it.w && i + info.w > a[0] && j < a[1] + it.h && j + info.h > a[1]; });
  const c = near ? inside(near) : null;
  const spot = at ? inside(at) : c && free(c) ? c
    : freeHoles(layout, others, info.w, info.h, c ? [c[0] + (info.w - 1) / 2, c[1] + (info.h - 1) / 2] : [layout.cols / 2, layout.rows / 2]);
  if (!spot) throw new Error(tr('no free holes left on the perfboard: make it bigger, or move its blocks'));
  const target = layout;
  try {
    await editProject((pr) => {
      target.items[id] = { at: spot, ...(rot ? { rot } : {}) };
      pr.parts[BOARD_ID].items[id] = item;
      pagePlace(pr, `@${id}`, page);
    });
  } catch (err) { delete target.items[id]; throw err; }
}
// a loose module goes in the holes, with its connections; and back on the mat
async function putOnBoard(id, at = null) {
  if (!project.parts[id]) throw new Error(`no part ${id} in the project`);
  const m = lib.meta(project.parts[id].part);
  if (!m.footprint) throw new Error(tr('{name} has no pins that fit the holes of a perfboard', { name: nameOf(id) }));
  if (!BOARD_ID) await addBoard();
  const part = project.parts[id].part, target = layout;
  const info = PB.describeItems({ [id]: { kind: 'module', part } }, lib, { items: {} })[id];
  // the connector dryfit made for it goes away: its holes are free
  const stay = Object.fromEntries(Object.entries(BOARD_DEF.items).filter(([, it]) => !(it.auto && it.for === id)));
  const spot = at || freeHoles(layout, describeItems(stay), info.w, info.h, [layout.cols / 2, layout.rows / 2]);
  if (!spot) throw new Error(tr('no free holes left on the perfboard: make it bigger, or move its blocks'));
  // its options go with it: those of the variant too, a block has only the project's
  const own = partOptions[id], declared = m.options || {};
  const options = Object.fromEntries(Object.entries(optionsOf(id)).filter(([k]) => declared[k]));
  delete partOptions[id];
  try {
    await editProject((pr) => {
      mountOnBoard(pr, wiringEnv(), id);
      if (Object.keys(options).length) pr.parts[BOARD_ID].items[id].options = options;
      target.items[id] = { at: spot };
    });
  } catch (err) { delete target.items[id]; if (own) partOptions[id] = own; throw err; }
}
async function takeOffBoard(id) {
  if (!BOARD_DEF?.items?.[id]) throw new Error(`nothing called ${id} on the perfboard`);
  const p = freeSpot(BOARD_DEF.items[id].part), was = layout.items[id];
  try {
    await editProject((pr) => { unmountPart(pr, wiringEnv(), id, { p, r: [0, 0, 0] }); delete layout.items[id]; }); // its connector finds its own holes
  } catch (err) { layout.items[id] ||= was; throw err; }
}
async function mountFromCard(id) {
  try { await putOnBoard(id); } catch (err) { flash(tr('Cannot put it on the perfboard: {error}.', { error: err.message })); return; }
  openThing(BOARD_ID);
  selectBlock(id);
}
async function unmountFromCard(id) {
  try { await takeOffBoard(id); } catch (err) { flash(tr('Cannot take it off: {error}.', { error: err.message })); return; }
  openThing(null);
  select(id);
  flash(tr('{name} is on the mat, with the same connections.', { name: nameOf(id) }), 'ok');
}
// drag a part from the drawer and drop it on the scene: it lands where it is dropped
const DND_TYPE = 'application/x-dryfit-part';
$('lib-grid').addEventListener('dragstart', (e) => {
  const b = e.target.closest('.lib-part');
  if (!b) return;
  const blocked = sheetOptions(b.dataset.id).addBlocked;
  if (blocked) { e.preventDefault(); flash(blocked); return; }
  e.dataTransfer.setData(DND_TYPE, b.dataset.id);
  e.dataTransfer.effectAllowed = 'copy';
  const img = b.querySelector('img');
  if (img) e.dataTransfer.setDragImage(img, img.width / 2, img.height / 2);
});
const overScene = (e) => e.target === canvas || !!e.target.closest?.('.labels, #sheet-view');
function dropPoint(e) {
  const r = canvas.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const p = raycaster.ray.intersectPlane(floor, new THREE.Vector3());
  if (!p) return null;
  return [THREE.MathUtils.clamp(p.x, ...deskX()), 0, THREE.MathUtils.clamp(p.z, ...deskZ())].map((v) => Math.round(v));
}
document.addEventListener('dragover', (e) => {
  if (!e.dataTransfer.types.includes(DND_TYPE) || !overScene(e)) return;
  e.preventDefault();
  e.dataTransfer.dropEffect = 'copy';
});
document.addEventListener('drop', (e) => {
  const partId = e.dataTransfer.getData(DND_TYPE);
  if (!partId || !overScene(e)) return;
  e.preventDefault();
  const blocked = sheetOptions(partId).addBlocked;
  if (blocked) { flash(blocked); return; }
  if (sheet.open) { addFromLibrary(partId, { page: sheet.pagePoint(e) }); return; }
  // on the perfboard: in the holes under the pointer
  if (board && goesOnBoard(partId) && ((openId && openId === BOARD_ID) || comps[pick(e)?.compId]?.dragRoot === BOARD_ID)) {
    const p = boardPoint(e);
    addFromLibrary(partId, { hole: p && PB.holeAt(layout, p.x, p.z), onBoard: true });
    return;
  }
  const at = dropPoint(e);
  if (!at) return;
  at[2] = Math.max(at[2], Math.ceil(matSides[1] - boxFor(partId).min.z)); // before the wall
  addFromLibrary(partId, { at });
});
$('lib-search').addEventListener('input', filterLibrary);
$('prj-recent').addEventListener('click', (e) => { const p = e.target.closest('[data-path]')?.dataset.path; if (p) goToProject(p); });

// =====================================================================
// Main loop
// =====================================================================
const clock = new THREE.Clock();
// the simulation, once per frame
const _wp = new THREE.Vector3();
function simFrame(now, dt) {
  for (const id of Object.keys(sim.parts)) {
    const c = comps[id];
    if (!c) continue;
    c.group.getWorldPosition(_wp);
    sim.positions[id] = [_wp.x, _wp.z];
  }
  sim.step(dt * speed);
  sim.frame(now);

  // sparks: speed grows with the current, direction flips while charging
  const rail = sim.supplied ? sim.load() : 0;
  const charge = sim.chargeI;
  const lit = new Set();
  for (const w of wires) {
    const kind = flowOf(w);
    if (!kind || !w.curve) continue;
    const sparks = sparksOf(w);
    const I = kind === 'battery' ? rail - charge : rail;
    const mag = Math.abs(I);
    const v = mag < 0.01 ? 0 : THREE.MathUtils.clamp(Math.log10(1 + mag) * 0.22, 0.03, 0.75);
    const dir = I >= 0 ? 1 : -1;
    for (const s of sparks) {
      s.visible = showWires && wireInView(w) && mag > 0.01;
      if (s.visible) lit.add(s);
      if (!s.visible) continue;
      s.userData.u = (s.userData.u + dir * v * dt + 1) % 1;
      w.curve.getPointAt(s.userData.u, s.position);
    }
  }
  for (const sparks of sparksByWire.values()) for (const s of sparks) if (!lit.has(s)) s.visible = false;
  sparkMat.opacity = 0.35 + Math.min(0.65, Math.log10(1 + rail + charge) * 0.3);
  // a USB cable shows while its charger is plugged in
  for (const w of wires) if (w.kind === 'usb') w.mesh.visible = usbPlug.visible = !!sim.parts[w.from[0]]?.usb && showWires && wireInView(w);
}

function* partRoots() { for (const c of Object.values(comps)) if (!c.shape && c.dragRoot === c.id) yield c.group; }

function frame(now) {
  const dt = Math.min(clock.getDelta(), 0.1);
  const time = clock.elapsedTime;

  if (SIM) simFrame(now, dt);
  sounds.frame(sim);
  if (deskClock.group.visible) deskClock.update(SIM ? new Date(sim.t * 1000) : new Date(), SIM ? mode !== 'design' && speed > 0 : true);

  if (flipT !== flipTarget) {
    flipT = flipTarget > flipT ? Math.min(flipTarget, flipT + dt / 0.9) : Math.max(flipTarget, flipT - dt / 0.9);
    const e = flipT < 0.5 ? 4 * flipT ** 3 : 1 - Math.pow(-2 * flipT + 2, 3) / 2;
    board.group.quaternion.slerpQuaternions(FLAT, SOLDER_UP, e);
    board.group.position.y = benchY() + (PB.BOARD_LIFT + 40 - benchY()) * e;
    updateFootprint();
    updateDesignUi();
  }
  for (const c of Object.values(comps)) if (c.update && !c.shape) c.update(dt, time); // animated parts (the mug's steam)

  const arrived = camAnim && now - camAnim.t0 >= 900 ? camAnim : null;
  if (camAnim) {
    const f = Math.min(1, (now - camAnim.t0) / 900);
    const e = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
    const { s0, s1, turn, q0, v, done } = camAnim, mix = THREE.MathUtils.lerp;
    controls.target.lerpVectors(q0, v.target, e);
    camera.position.setFromSphericalCoords(mix(s0.radius, s1.radius, e), mix(s0.phi, s1.phi, e), s0.theta + turn * e).add(controls.target);
    setShift(mix(camAnim.shift.x, shiftTo.x, e), mix(camAnim.shift.y, shiftTo.y, e));
    if (f >= 1) { camera.position.copy(v.pos); camAnim = null; }
  }
  if (guide?.covers && !camAnim) { requestAnimationFrame(frame); return; } // nothing of the scene shows
  controls.update();
  bench.frame();
  if (arrived) { arrived.done?.(); savePrefs(); }
  if (SIM) updateUi(now);
  // one reads the blueprint and the guide in full light
  room.update(dt, partRoots(), camera, !!sheet?.open || !!guide?.open);
  renderer.render(scene, camera);
  labelRenderer.render(scene, camera);
  requestAnimationFrame(frame);
}

if (firmwareFactory) {
  try { sim.setFirmware(firmwareFactory(sim)); } catch (err) { console.warn(err); log(tr('The firmware stub does not start: {error}', { error: esc(err.message) }), 'warn'); }
}
claude = claudePanel({
  $, project: () => project, folder: () => PROJECT_DIR, root: () => store.session?.root || '', server: () => store.server, state: () => buildState,
});
sheet = wiringSheet({
  $, scene, camera, get boardId() { return BOARD_ID; }, anisotropy: renderer.capabilities.getMaxAnisotropy(),
  project: () => project, env: wiringEnv, variant: () => currentVariant,
  boardText: () => (layout ? tr('{label}, {cols} × {rows} holes', { label: BOARD_DEF.label || tr('Perfboard'), cols: layout.cols, rows: layout.rows }) : ''),
  cables() { if (!window.ink) return []; window.ink.route(); return window.ink.cables({ detail: true }); }, // new cables find their way first
  edit: (fn) => editProject((pr) => fn(pr, wiringEnv())),
  flash, log: (t) => log(`${esc(t)}.`, 'ok'), confirm: confirmDialog,
  target: () => controls.target,
  beforeOpen() { // the desk as it is: no underside view, no drawer, nothing selected
    if (openId) openThing(null, { fly: false });
    tools.setTape(false);
    tools.setSection(false);
    setLibraryOpen(false);
    select(null);
    if (!$('toast').className.startsWith('msg-')) $('toast').classList.add('hide');
  },
  fly(v, done) { controls.enabled = !sheet.open; goView(v, done); },
  onOpen: updatePlaces,
  openBoard: () => goPlace('board'), toBench: () => goPlace('bench'),
  addPart: () => { setLibraryOpen(!libOpen); if (libOpen) $('lib-search').focus(); },
  libraryOpen: () => libOpen, closeLibrary: () => setLibraryOpen(false),
  // the empty page: ways to begin
  canStart: () => store.server, starters: STARTERS, pictures: (s) => Promise.all(partsOf(s).map((id) => thumbnail(lib, id))),
  async start(id) {
    try { const s = await applyStarter(id); flash(tr('{name}: {n} parts and {n2} connections. Change what you want, Ctrl+Z takes it all back.', { name: s.name, n: Object.keys(s.parts).length + 1, n2: s.links.length }), 'ok'); } catch (err) { flash(`${err.message}.`); }
  },
  askClaude: () => claude.ask('propose'),
  async remove(b) { // a block of the page: a part, or something on the board
    const env = wiringEnv();
    try {
      await editProject((pr) => { if (b.onBoard) removeItem(pr, env, b.id); else removeFrom(pr, b.id); });
      flash(tr('{label} removed from the project. Ctrl+Z brings it back.', { label: b.label }), 'ok');
    } catch (err) { flash(tr('Cannot remove {label}: {error}.', { label: b.label, error: err.message })); }
  },
  jump(v) { camAnim = null; camera.position.copy(v.pos); controls.target.copy(v.target); controls.update(); frameView(); },
});
// ---- the build guide: over everything, and the scene itself for its last step ----
const buildRoots = () => Object.values(comps).filter((c) => c.dragRoot === c.id && !c.reference && (c.group.visible || c.group.userData.viewOff));
const bracketsOn = (ids) => { picked = ids.filter((id) => comps[id]); selected = null; updateFootprint(); picked = []; };
guide = buildGuide({
  $, lib, storeKey: skey('guide'), project: () => project, env: wiringEnv, variant: () => currentVariant, optionsOf,
  femaleHeader: (n) => PB.femaleHeader(n, 0, 0, 0), confirm: confirmDialog,
  cables: () => { window.ink.route(); return window.ink.cables({ detail: true }); },
  problems: () => tools.problems().length,
  openings: () => tools.problems({ notes: true }).filter((p) => p.level === 'note').map((p) => ({ id: p.ids[0], text: p.text.replace(/^.*?: (.)/, (_, c) => c.toUpperCase()) })),
  inside: () => buildRoots().filter((c) => !c.shape).map((c) => ({ id: c.id, label: partLabel(c.id) })),
  blueprint: () => (netlist(project, wiringEnv()).blocks.length ? sheet.svg({ theme: 'paper', hand: false, page: '#fff' }) : ''),
  beforeOpen() {
    if (mode !== 'design') setMode('design');
    if (sheet.open) sheet.setOpen(false, { fly: false });
    if (openId) openThing(null, { fly: false });
    tools.setTape(false);
    tools.setSection(false);
    tools.closeCheck();
    setLibraryOpen(false);
    select(null);
    camAnim = null;
    guideBack = { pos: camera.position.clone(), target: controls.target.clone() };
  },
  onOpen: updatePlaces,
  onClose({ fly = true } = {}) {
    bracketsOn([]);
    guideShown = null;
    refreshView();
    updateDesignUi();
    if (fly) goView(guideBack); else { camAnim = null; camera.position.copy(guideBack.pos); controls.target.copy(guideBack.target); controls.update(); }
    guideBack = null;
    updatePlaces();
  },
  sceneOn() { refreshView(); dimHelper.visible = dimLabel.visible = false; frameView(); },
  lookAt(id, inPlace) { // the whole build, or one part of it, closer, with only what is in place around it
    const all = buildRoots(), c = comps[id];
    guideShown = c && inPlace ? new Set([id, ...inPlace]) : null;
    refreshView();
    bracketsOn(c ? [id] : []);
    for (const x of all) x.labelEl?.classList.toggle('here', x === c);
    if (!all.length) return;
    const dir = VIEW_3D.pos.clone().sub(VIEW_3D.target);
    if (c) { const out = boxOf([c]).getCenter(new THREE.Vector3()).sub(boxOf(all).getCenter(new THREE.Vector3())); if (Math.abs(out.x) > 12) dir.x = Math.sign(out.x) * Math.abs(dir.z) * 0.8; }
    const v = frameOf(all, dir);
    if (c) { v.target.lerp(boxOf([c]).getCenter(new THREE.Vector3()), 0.6); v.pos.copy(v.target).addScaledVector(dir.normalize(), frameOf(all).pos.distanceTo(frameOf(all).target) * 0.75); }
    goView(v);
  },
  pictures() { // the build alone on white, for the paper
    const roots = buildRoots();
    if (!roots.length) return [];
    const keep = new Set([...roots.map((c) => c.group), ...wires.flatMap((w) => [w.mesh, ...w.housings.filter(Boolean)])]);
    const hidden = scene.children.filter((o) => !o.isLight && !keep.has(o) && o.visible), bg = scene.background, fog = scene.fog, ratio = renderer.getPixelRatio();
    const cam = new THREE.PerspectiveCamera(30, 4 / 3, 1, 6000), ball = boxOf(roots).getBoundingSphere(new THREE.Sphere());
    for (const o of hidden) o.visible = false;
    scene.background = new THREE.Color(0xffffff);
    scene.fog = null;
    renderer.setPixelRatio(1);
    renderer.setSize(1200, 900, false);
    const out = [[tr('From the front, above'), [0.7, 0.75, 1]], [tr('From the back, above'), [-0.7, 0.75, -1]], [tr('Front'), SIDES.front], [tr('Top'), SIDES.top]].map(([name, d]) => {
      cam.position.copy(ball.center).addScaledVector(new THREE.Vector3(...d).normalize(), (ball.radius * 0.86) / Math.sin(cam.fov * D2R / 2));
      cam.lookAt(ball.center);
      room.inFullLight(() => renderer.render(scene, cam));
      return { name, url: renderer.domElement.toDataURL('image/jpeg', 0.9) };
    });
    for (const o of hidden) o.visible = true;
    scene.background = bg;
    scene.fog = fog;
    renderer.setPixelRatio(ratio);
    renderer.setSize(innerWidth, innerHeight);
    renderer.render(scene, camera);
    return out;
  },
});
bench = perfboardBench({
  changed: () => { if (bench.block) renderBlock(bench.block); },
  close: () => openThing(null),
  putAwayTape: () => { if (tools?.measuring) tools.setTape(false); },
  $, scene, PB, esc, flash, itemName, boardPoint,
  board: () => board, def: () => BOARD_DEF, layout: () => layout, project: () => project, env: wiringEnv,
  describe: () => describeItems(BOARD_DEF.items),
  isOpen: () => !!openId && openId === BOARD_ID, flipped: () => flipTarget === 1, flip: flipBoard,
  addPart: () => { setLibraryOpen(!libOpen); if (libOpen) $('lib-search').focus(); },
  change: changeLayout, log: (t) => log(`${esc(t)}.`, 'ok'),
  edit: (fn, after) => editProject((pr) => fn(pr, wiringEnv()), after),
});
tools = inspectionTools({
  through: (id) => (comps[id]?.part && lib.meta(comps[id].part)?.through) || '',
  closeLibrary: () => setLibraryOpen(false),
  $, scene, camera, store, esc, flash, log, goView, realPose, showProperties, openThing, nameOf, argsKey: skey('enclosure-args'),
  target: () => controls.target, select, record: () => recordHistory(true),
  askClaude: () => claude.ask('fix'),
  toBench() { if (guide.open) guide.setOpen(false); if (sheet.open) sheet.setOpen(false); }, openSheet: () => goPlace('blueprint'), openBoard: () => goPlace('board'),
  boardWarnings: () => board?.report.warnings || [], netlist: () => netlist(project, wiringEnv()),
  boxOfAll: () => boxOf(Object.values(comps).filter((c) => c.dragRoot === c.id && !c.reference && c.group.visible)),
  hitPoint(e) {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(pickRoots, true).filter((h) => h.object.isMesh && shown(h));
    const hit = hits.find((h) => !comps[h.object.userData.compId]?.shape) || hits[0]; // through the volumes, to the parts
    if (hit) return hit;
    const mat = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()); // else the mat
    return mat && { point: mat };
  },
  lit(ids) { // brackets on what is wrong, the list stays
    picked = ids.filter((id) => comps[id]);
    selected = null;
    updateFootprint();
    picked = [];
  },
});
tools.listScripts();
const simLabel = (id) => project.parts[id]?.label ?? BOARD_DEF?.items?.[id]?.label ?? (comps[id]?.part && lib.meta(comps[id].part).name) ?? id;
panel = simPanel($('sim-panel'), sim, { labelOf: simLabel });
updateDesignUi();

function savePrefs() {
  if (!prefsReady) return;
  const open = {};
  document.querySelectorAll('#left details[data-sec]').forEach((d) => { open[d.dataset.sec] = d.open; });
  if (volumesOpen !== null) open.vols = volumesOpen;
  localStorage.setItem(PREFS_KEY, JSON.stringify({
    mode, wires: showWires, mug: showRefs, light: { on: room.level > 0, level: room.kept }, sound: sounds.on, labels, xray, log: !$('log').classList.contains('collapsed'),
    lib: libOpen,
    speed: mode === 'design' ? speedBeforeDesign : speed, open,
    camera: ((c) => ({ pos: c.pos.toArray(), target: c.target.toArray() }))(guideBack || sheet?.back || openBack || { pos: camera.position, target: controls.target }),
  }));
}
(function restorePrefs() {
  let p = null;
  try { p = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null'); } catch { /* ignore */ }
  if (p) {
    if (p.open) document.querySelectorAll('#left details[data-sec]').forEach((d) => { if (d.dataset.sec in p.open) d.open = p.open[d.dataset.sec]; });
    if (p.open?.vols !== undefined) { volumesOpen = p.open.vols; renderPartList(); }
    if (p.mode === 'proto' && SIM) setMode('proto');
    if (p.speed !== undefined) { if (mode === 'design') { speedBeforeDesign = lastSpeed = p.speed || 60; $('speed').value = lastSpeed; } else setSpeed(p.speed); }
    if (p.lib || p.tab === 'library') setLibraryOpen(true);
    if (p.wires !== undefined) setShowWires(p.wires);
    if (p.mug !== undefined) showReference(p.mug);
    if (p.light) { room.restore(p.light); litShow('light', p.light.on); }
    if (p.sound !== undefined) setSound(p.sound);
    if (p.log !== undefined) setLogOpen(p.log);
    if (p.labels !== undefined) setLabels(p.labels);
    if (p.xray && board) { xray = true; litShow('xray', true); board.setXray(true); }
    if (p.camera) { camAnim = null; camera.position.fromArray(p.camera.pos); controls.target.fromArray(p.camera.target); controls.update(); }
  }
  prefsReady = true;
})();
$('left').addEventListener('toggle', (e) => { if (e.target.tagName === 'DETAILS') savePrefs(); }, true);
controls.addEventListener('end', savePrefs);
requestAnimationFrame(frame);
setTimeout(() => $('toast').classList.add('hide'), 9000);
window.__sim = { sim, comps, wires };
window.ink = installAgent({
  scene, camera, controls, comps, $, live: liveBus, renderer, wireMeshes: () => wires.map((w) => w.mesh),
  wires, lib, sim, getProject: () => project, editProject, connectPins, disconnectPin, labelPin, sheetBlock: (id, o) => sheet.block(id, o),
  guide, setStandin, applyStarter, swapPart, ownId: (name) => ownId(name, lib.parts), starters: STARTERS,
  sheet: (what, theme) => (what === 'svg' ? sheet.svg(theme ? { theme } : {}) : what === 'tidy' ? sheet.tidy() : sheet.setOpen(!!what)), getNetlist: () => netlist(project, wiringEnv()), get boardId() { return BOARD_ID; },
  addItem, addBoard, putOnBoard, takeOffBoard, removeFrom, removeItem: (pr, id) => removeItem(pr, wiringEnv(), id), pagePlace, editItem, wireKind: setWireKind, problems: (o) => tools.problems(o), board: () => board, getBoardDef: () => BOARD_DEF, PB,
  projectDir: PROJECT_DIR, store, setPartOptions, getLayout: () => layout, changeLayout, setWireGuard, boardReport: () => board?.report,
  variantState: () => ({ name: currentVariant, edited: savedVariant ? !isScene(savedVariant) : !currentVariant && Object.values(comps).some((c) => c.dragRoot === c.id) }),
  getConfig, variantConfig, applyVariant, addShape, removeShape, saveShapes, saveLayout, rebuildWiresFor, updateFootprint, updateDesignUi,
  realPose, select, isGroup, leavesOf, makeGroup, ungroup, openThing, joinOpen, turnAround, settle, removeThings, duplicateThings, getGroups: () => groups, getPicked: () => picked, taken,
  setMode, setShowWires, log, undo, redo, setLabels, setLight, light: () => room.level, sounds, setSound, resizeMat, matSize: () => ({ size: matSize(), sides: [...matSides] }), frameView, refsShown: () => showRefs,
  setCamera(pos, target) { camAnim = null; camera.position.copy(pos); controls.target.copy(target); controls.update(); savePrefs(); },
});
let settled = false; // the scene and its variant are known
const waiting = [];
const whenSettled = (fn) => (settled ? fn() : waiting.push(fn));
window.ink.live = installLive({
  $, bus: liveBus, ink: window.ink, getConfig, log, projectDir: PROJECT_DIR, reloadProject,
  // scenes published before projects were named match no project
  sameProject: (dir) => store.sameProject(dir),
  isBusy: () => !!drag || tc.dragging,
  getVariant: () => currentVariant,
  onReady() { settleVariant(); settled = true; for (const fn of waiting.splice(0)) setTimeout(fn, 300); }, // once the shared scene is there, or there is no server
  applyRemoteConfig({ variant, ...cfg }) {
    hadScene = true;
    applyConfig(cfg, { fromHistory: true, keepSelection: true });
    if (variant && variant !== currentVariant) {
      currentVariant = variant;
      loadVariantList().then(() => { setVariant(variant); renderConfigLists(); });
    }
    recordHistory(true);
  },
  backupLocal: backupScene,
  async runJob(code) { // from python dryfit.py --ink
    claude.busy(true);
    try { return { result: await runInk(window.ink, code) }; } catch (err) { return { error: String(err?.message || err) }; } finally { claude.busy(false); }
  },
  setCamera(pos, target) {
    if (!sheet.open) goView({ pos: new THREE.Vector3(...pos), target: new THREE.Vector3(...target) });
  },
}); // handy for poking around in the console
placeMat();
sheet.refresh();
updateSteps();
// a new project starts on its blueprint, which offers ways to begin
if (!Object.keys(project.parts).length && store.server && !location.hash) whenSettled(() => { if (!Object.keys(project.parts).length) { setLibraryOpen(false); goPlace('blueprint'); } });
if (location.hash.startsWith('#guide')) whenSettled(() => guide.setOpen(location.hash.split('=')[1] || true)); // the page was reloaded at the bench
window.ink.refreshCables?.(); // the list of cables, now that the agent API exists
