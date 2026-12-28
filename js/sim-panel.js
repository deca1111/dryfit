// The simulation panel: one section for the firmware stub, then one per part
// that has something to show or to act on (readouts and controls of its
// behaviour, see js/sim.js). Built once, refreshed ten times a second.
import { current, duration } from './sim.js';
import { tr } from './i18n.js';

const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

// one readout as plain text (for ink.sim())
export function readoutText(r) {
  if (r.canvas) return null;
  if (r.gauge !== undefined) return r.text ?? `${Math.round(r.gauge * 100)} %`;
  if (r.bars !== undefined) return `${r.bars}/${r.max ?? 4}`;
  const v = r.current !== undefined ? current(r.current) : r.hours !== undefined ? duration(r.hours) : '';
  return [v, r.text].filter(Boolean).join(' · ');
}

function readoutsHtml(list) {
  const cells = [];
  let html = '';
  for (const r of list) {
    if (r.canvas) continue;
    if (r.dot !== undefined) {
      html += `<div class="status"><span class="dot ${r.dot}"></span><span>${esc(tr(r.label))}</span><span class="mono">${r.current !== undefined ? current(r.current) : ''}</span></div>`;
      if (r.text) html += `<div class="muted">${esc(tr(r.text))}</div>`;
    } else if (r.gauge !== undefined) {
      html += `<div class="battery"><div class="gauge"><div class="gauge-fill ${r.low ? 'low' : ''}" style="width:${(r.gauge * 100).toFixed(1)}%"></div></div><span class="mono">${esc(tr(r.text ?? ''))}</span></div>`;
    } else {
      const v = r.bars !== undefined ? `<b class="bars">${Array.from({ length: r.max ?? 4 }, (_, k) => `<i class="${k < r.bars ? 'on' : ''}"></i>`).join('')}</b>`
        : `<b class="mono">${esc(r.current !== undefined ? current(r.current) : r.hours !== undefined ? duration(r.hours) : tr(r.text ?? '—'))}</b>`;
      cells.push(`<div><label>${esc(tr(r.label))}</label>${v}</div>`);
    }
  }
  if (cells.length) html += `<div class="grid2">${cells.join('')}</div>`;
  return html;
}

function controlHtml(c, i) {
  const k = `data-ctl="${i}"`;
  if (c.type === 'toggle') return `<label class="toggle"><input type="checkbox" ${k}><span></span>${esc(tr(c.label))}</label>`;
  if (c.type === 'button') return `<button class="wide" ${k}>${esc(tr(c.label))}</button>`;
  if (c.type === 'select') return `<div class="row"><span>${esc(tr(c.label))}</span><select ${k}>${c.options.map(([v, l]) => `<option value="${esc(v)}">${esc(tr(l))}</option>`).join('')}</select></div>`;
  if (c.type === 'range') return `<div class="range"><div class="row"><span>${esc(tr(c.label))}</span><span class="muted" data-ctl-text="${i}"></span></div><input type="range" ${k} min="${c.min}" max="${c.max}" step="${c.step ?? 1}"></div>`;
  return '';
}

// the readouts and the controls of one behaviour, in el; canvas readouts (the
// e-paper) only where canvas is true (a canvas can be in one place only)
export function mountPart(el, inst, sim, { canvas = true } = {}) {
  const ctl = inst.controls || [];
  el.innerHTML = `<div class="ro-canvas"></div><div class="ro"></div><div class="ctl">${ctl.map(controlHtml).join('')}</div>`;
  if (canvas) {
    for (const r of inst.readouts?.(sim) || []) {
      if (!r.canvas) continue;
      const box = document.createElement('div');
      box.className = 'epd';
      box.append(r.canvas);
      if (r.caption) box.insertAdjacentHTML('beforeend', `<div class="cap">${esc(tr(r.caption))}</div>`);
      el.querySelector('.ro-canvas').append(box);
    }
  }
  const box = el.querySelector('.ctl');
  box.addEventListener('input', (e) => {
    const c = ctl[e.target.dataset.ctl];
    if (c?.type === 'range') { c.set(Number(e.target.value)); update(true); }
  });
  box.addEventListener('change', (e) => {
    const c = ctl[e.target.dataset.ctl];
    if (!c || c.type === 'range') return;
    c.set(c.type === 'toggle' ? e.target.checked : e.target.value);
    update(true);
  });
  box.addEventListener('click', (e) => {
    const c = ctl[e.target.closest('button')?.dataset.ctl];
    if (c?.type === 'button') { c.set(); update(true); }
  });
  let last = 0;
  function update(force = false) {
    const now = performance.now();
    if (!force && now - last < 100) return;
    last = now;
    if (inst.readouts) el.querySelector('.ro').innerHTML = readoutsHtml(inst.readouts(sim));
    ctl.forEach((c, i) => {
      const input = el.querySelector(`[data-ctl="${i}"]`);
      if (!input || document.activeElement === input) return;
      if (c.type === 'toggle') input.checked = !!c.get();
      else if (c.type === 'select' || c.type === 'range') input.value = c.get();
      const t = el.querySelector(`[data-ctl-text="${i}"]`);
      if (t && c.text) t.textContent = tr(c.text());
    });
  }
  update(true);
  return { update };
}

export function simPanel(root, sim, { labelOf = (id) => id } = {}) {
  let sections = [];
  function build() {
    root.innerHTML = '';
    sections = [];
    const sources = [];
    if (sim.firmware) sources.push({ title: sim.firmware.name || tr('Firmware'), inst: sim.firmware });
    for (const [id, inst] of Object.entries(sim.parts)) {
      if (inst.readouts || inst.controls?.length) sources.push({ title: labelOf(id), inst });
    }
    for (const { title, inst } of sources) {
      const d = document.createElement('details');
      d.open = true;
      d.innerHTML = `<summary><span>${esc(title)}</span><svg class="ico chev"><use href="#i-chev-down"/></svg></summary><div class="body"></div>`;
      root.append(d);
      sections.push({ inst, el: d, part: mountPart(d.querySelector('.body'), inst, sim) });
    }
  }
  function update(force = false) { for (const s of sections) s.part.update(force); }
  build();
  return { build, update, sections: () => sections };
}
