// Live sync between browsers through dryfit.py (/api/live).
// The server keeps one shared state made of fields:
//   config  the scene (the variant: board layout, part positions, volumes) and
//           the name of the variant it comes from, tagged with its project folder; a browser on another project ignores it
//   project {dir, rev}: that project's dryfit.json changed (parts, wires, nets)
//   banner  Claude's last message      marks   collision zones, dimension lines
//   camera  the last view Claude framed (followed only if "Suivre les vues" is on)
// Each browser publishes a field when it changes locally and applies the fields
// changed by the others. `known` holds the last value seen or sent for each field,
// so a browser never re-applies its own echo and two browsers never ping-pong.
import { tr } from './i18n.js';
const WHO_KEY = 'dryfit-who';
const PREFS_KEY = 'dryfit-live-v1';
// the keys of the old inkstation simulator are read once and renamed
for (const [key, old] of [[WHO_KEY, 'inkstation-sim-who'], [PREFS_KEY, 'inkstation-sim-live-v1']]) {
  try {
    if (localStorage.getItem(key) === null && localStorage.getItem(old) !== null) {
      localStorage.setItem(key, localStorage.getItem(old));
      localStorage.removeItem(old);
    }
  } catch { /* storage unavailable */ }
}

export function installLive(ctx) {
  const { $, bus } = ctx;
  const client = crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2);
  const prefs = { sync: true, follow: true, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') };
  const known = {};
  const sent = {}; // the last values this browser sent, by field: a late echo of one is not news
  let version = -1, online = false, lastAuthor = null, applyingRemote = false, joined = false;
  let who = localStorage.getItem(WHO_KEY) || tr('Me');
  const savePrefs = () => localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  const norm = (cfg) => { const c = { ...cfg }; delete c.name; delete c.savedAt; return c; };
  const mine = () => ({ ...norm(ctx.getConfig('')), variant: ctx.getVariant(), project: ctx.projectDir });

  // ---------------------------------------------------------------- publish
  function publish(patch) {
    if (!online || !prefs.sync || applyingRemote) return;
    const send = {};
    for (const [k, v] of Object.entries(patch)) {
      const s = JSON.stringify(v);
      if (s === known[k]) continue;
      known[k] = s;
      sent[k] = [...(sent[k] || []).slice(-19), s];
      send[k] = v;
    }
    if (!Object.keys(send).length) return;
    fetch('api/live', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ client, author: who, patch: send }),
    }).catch(() => setOnline(false));
  }
  const publishConfig = () => joined && publish({ config: mine() });
  bus.publish = (patch) => joined && publish(patch);
  bus.publishConfig = publishConfig;

  // ---------------------------------------------------------------- apply
  let pending = null, lastLog = 0;
  function applyConfig(cfg, author) {
    if (!ctx.sameProject(cfg.project)) return; // a scene of another project
    if (ctx.isBusy()) { pending = [cfg, author]; return; } // never yank a part out of a drag
    pending = null;
    applyingRemote = true;
    try {
      const { project, ...variant } = cfg;
      ctx.applyRemoteConfig({ format: 'inkstation-sim', version: 1, ...variant });
      known.config = JSON.stringify(mine()); // our own serialisation of it
    } finally {
      applyingRemote = false;
    }
    if (author && performance.now() - lastLog > 6000) {
      lastLog = performance.now();
      ctx.log(tr('{author} changed the scene (live).', { author }), author === 'Claude' ? 'claude' : '');
    }
  }
  setInterval(() => { if (pending && !ctx.isBusy()) applyConfig(...pending); }, 250);

  // a command of an agent (dryfit.py --ink): the first page of the project to claim
  // it runs it; one that is not on screen lets the others go first
  let lastJob = null;
  async function takeJob(job) {
    if (!job || job.id === lastJob || !ctx.sameProject(job.project)) return;
    lastJob = job.id;
    if (document.hidden) await new Promise((r) => setTimeout(r, 400));
    const post = (path, body) => fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then((r) => r.json());
    try {
      const { code } = await post('api/ink/claim', { id: job.id });
      if (!code) return;
      post('api/ink/result', { id: job.id, ...(await ctx.runJob(code)) });
    } catch (err) { console.warn('ink command', err); }
  }

  async function receive(data) {
    takeJob(data.job);
    version = data.version;
    lastAuthor = data.author;
    const st = data.state || {};
    const fresh = (v) => v && Date.now() - (v.at || 0) < 20000;
    // a changed project file first: the scene that comes with it may use its new parts
    const ps = JSON.stringify(st.project);
    const old = data.client === client && known.project !== undefined && sent.project?.includes(ps); // our own, from before a newer one
    if (st.project && ps !== known.project && !old) {
      known.project = ps;
      // a part that is back stands at its home position until the shared scene is
      // applied again: say nothing meanwhile, and take that scene even if it came first
      if (prefs.sync) {
        applyingRemote = true;
        try { if (await ctx.reloadProject(st.project)) delete known.config; }
        catch (err) { console.warn('project reload', err); }
        finally { applyingRemote = false; }
      }
    }
    for (const [k, v] of Object.entries(st)) {
      if (k === 'project') continue;
      const s = JSON.stringify(v);
      if (s === known[k]) continue;
      // our own value from before a newer one (an undo right after a move): the newer one is on its way
      if (data.client === client && known[k] !== undefined && sent[k]?.includes(s)) continue;
      known[k] = s;
      if (!prefs.sync) continue;
      if (k === 'config') applyConfig(v, data.author);
      if (k === 'banner' && fresh(v)) ctx.ink.showBanner(v.text, v.ms);
      if (k === 'marks') ctx.ink.setMarks(v);
      if (k === 'camera' && prefs.follow && fresh(v) && data.client !== client) ctx.setCamera(v.pos, v.target);
    }
    updatePill();
  }

  // ---------------------------------------------------------------- join & poll
  async function join(first) {
    const data = await (await fetch('api/live?since=-1', { cache: 'no-store' })).json();
    setOnline(true);
    const remote = data.state?.config;
    const bare = (c) => { const { project, variant, ...rest } = c; return JSON.stringify(rest); };
    if (remote && ctx.sameProject(remote.project) && bare(remote) !== bare(mine()) && first) {
      // someone else's scene wins, but keep ours in the browser list, just in case
      ctx.backupLocal(tr('Before sync ({slice})', { slice: new Date().toLocaleString('sv-SE').slice(0, 16) }));
    }
    joined = true;
    if (remote) await receive(data);
    else { version = data.version; publishConfig(); }
  }
  let poll = null;
  async function loop() {
    let first = true;
    for (;;) {
      try {
        if (!joined) { await join(first); if (first) ctx.onReady(); first = false; }
        poll = new AbortController();
        const r = await fetch(`api/live?since=${version}`, { cache: 'no-store', signal: poll.signal });
        if (!r.ok) throw new Error(r.status);
        setOnline(true);
        await receive(await r.json());
      } catch (err) {
        if (err.name === 'AbortError') continue; // resumed: rejoin at once
        setOnline(false);
        await new Promise((res) => setTimeout(res, 2500));
      }
    }
  }

  // ---------------------------------------------------------------- pill & menu
  function setOnline(v) { if (online !== v) { online = v; updatePill(); } }
  function updatePill() {
    const led = `led-dot ${!online ? 'off' : prefs.sync ? 'ok' : 'warn'}`;
    $('live-led').hidden = false;
    $('live-led').className = $('live-dot').className = led;
    $('claude-btn').querySelector('span').textContent = online ? 'Claude' : tr('Offline');
    $('claude-btn').title = online ? tr('Ask Claude to change this project, or to add a part') : tr('dryfit.py does not answer: nothing is saved in the project until it runs again (python dryfit.py)');
    $('live-state').textContent = !online ? tr('Offline: python dryfit.py does not answer') : prefs.sync ? (lastAuthor && lastAuthor !== who ? tr('Live, in sync, last change by {lastAuthor}', { lastAuthor }) : tr('Live, in sync')) : tr('Not in sync with the other browsers');
    $('live-sync').checked = prefs.sync;
    $('live-follow').checked = prefs.follow;
    $('live-who').value = who;
  }
  $('live-sync').addEventListener('change', (e) => {
    prefs.sync = e.target.checked;
    savePrefs();
    if (prefs.sync) { joined = false; for (const k of Object.keys(known)) delete known[k]; poll?.abort(); } // rejoin: take the shared scene
    updatePill();
  });
  $('live-follow').addEventListener('change', (e) => { prefs.follow = e.target.checked; savePrefs(); });
  $('live-who').addEventListener('change', (e) => { who = e.target.value.trim() || tr('Me'); localStorage.setItem(WHO_KEY, who); });

  // only when the page is served by dryfit.py (plain http.server has no /api)
  fetch('api/live?since=-1', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : Promise.reject()))
    .then(() => { updatePill(); loop(); })
    .catch(() => ctx.onReady()); // static server: no live sync

  return {
    get online() { return online; },
    as(name) { who = name; localStorage.setItem(WHO_KEY, name); updatePill(); },
  };
}
