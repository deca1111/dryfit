// A mug: a source of heat (or cold) and, when hot, of steam.
import { tr, mark } from '../../../js/i18n.js';
export function create({ comp, label }) {
  let T = 85;
  const self = {
    get T() { return T; },
    heat: () => ({ T, gain: 0.6, scale: 16, reach: (comp()?.radius ?? 40) + 6 }),
    steam: (d) => (T > 45 ? 30 * Math.exp(-d / 16) * Math.min(1, (T - 45) / 40) : 0),
    frame() {
      const c = comp();
      if (!c || c.shownT === T) return;
      c.shownT = T;
      c.setTemp?.(T);
      if (c.labelEl) c.labelEl.textContent = `${label} · ${T} °C`;
    },
  };
  const kind = () => (T < 10 ? mark('iced water') : T < 40 ? mark('lukewarm water') : mark('hot coffee'));
  self.controls = [{ key: 'T', label: 'Drink', type: 'range', min: -5, max: 95, step: 1, get: () => T, set: (v) => { T = Number(v); }, text: () => `${T} °C · ${tr(kind())}` }];
  return self;
}
