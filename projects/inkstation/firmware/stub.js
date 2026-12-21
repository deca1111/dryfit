// inkstation firmware, played by the simulation until the real firmware runs
// against the simulated parts: wake → measure → refresh the e-paper → deep
// sleep, a wake on the button, a "battery empty" screen and shutdown under
// 3.3 V. It reads and drives the parts of this project through their
// behaviours (esp, sensor, screen; the battery and charger through sim).
// A single file, no imports: dryfit loads it as it is.

const WAKE_S = 1.2; // boot + measurement, before the refresh
const V_CUTOFF = 3.3;
const V_RESTART = 3.6; // back above it on USB, the station restarts

// battery bars, same thresholds as the spec
function barsFor(v) {
  if (v > 3.95) return 4;
  if (v > 3.8) return 3;
  if (v > 3.7) return 2;
  if (v > 3.55) return 1;
  return 0;
}

export default function firmware(sim) {
  // the parts it drives, looked up each time (a part can be built again)
  const part = (id) => sim.parts[id];
  const fw = {
    name: 'inkstation firmware (stub)',
    interval: 300,
    onlyOnChange: false,
    powered: false,
    shutdown: false,
    nextWake: Infinity,
    wakeT: -1e9,
    awakeUntil: -1e9,
    display: null,
    pHist: [],
    refreshHist: [],
    dayKey: null,
    dayMin: Infinity,
    dayMax: -Infinity,
    lastCondensation: -1e9,

    power(on) {
      fw.powered = on;
      if (on) { fw.shutdown = false; fw.wake('boot'); }
      else { fw.awakeUntil = sim.t; fw.wakeT = -1e9; fw.nextWake = Infinity; part('esp')?.sleep(); }
    },
    nextEvent: () => (fw.powered && !fw.shutdown ? fw.nextWake : Infinity),
    tick() { if (fw.powered && !fw.shutdown && sim.t >= fw.nextWake) fw.wake('timer'); },
    update() {
      if (fw.shutdown && fw.powered && sim.usb && sim.battery.voltage() > V_RESTART) {
        fw.shutdown = false;
        fw.nextWake = sim.t;
        sim.log('Voltage back up: the station restarts', 'ok');
      }
    },
    press() { if (fw.powered) fw.wake('button'); },
    setInterval(s) {
      fw.interval = s;
      if (fw.powered && !fw.shutdown) fw.nextWake = Math.min(fw.nextWake, sim.t + s);
    },

    phase() {
      if (!fw.powered) return 'off';
      if (fw.shutdown) return 'shutdown';
      if (sim.t < fw.wakeT + WAKE_S) return 'measure';
      if (sim.t < fw.awakeUntil) return 'refresh';
      return 'sleep';
    },
    refreshRatio() {
      const n = fw.refreshHist.length;
      return n ? fw.refreshHist.filter(Boolean).length / n : 1;
    },
    // mA, averaged over a wake cycle
    avgCurrent() {
      const awake = part('esp').activeMa * WAKE_S + fw.refreshRatio() * (part('esp').activeMa + part('screen').refreshMa) * part('screen').refreshS;
      return sim.load(true) + awake / fw.interval;
    },
    autonomyHours() {
      const bat = sim.battery;
      return bat ? (Math.max(0, bat.soc - 0.03) * bat.capacity) / fw.avgCurrent() : 0; // stop at ~3.3 V
    },

    // awake for the measurement, and the refresh if there is one
    awake(refresh) {
      fw.awakeUntil = sim.t + WAKE_S + (refresh ? part('screen').refreshS : 0);
      part('esp').run(fw.awakeUntil - sim.t);
    },
    wake(cause) {
      const t = sim.t;
      const V = sim.battery.voltage();
      fw.wakeT = t;
      fw.nextWake = t + fw.interval;

      if (V < V_CUTOFF) {
        const first = !fw.shutdown;
        fw.shutdown = true;
        fw.nextWake = Infinity;
        const refresh = !fw.display || fw.display.mode !== 'empty';
        fw.awake(refresh);
        if (refresh) {
          fw.display = { mode: 'empty', t };
          part('screen').show((ctx, p) => drawFrame(ctx, p, fw.display));
        }
        if (first) sim.log(`Battery at ${V.toFixed(2)} V (< 3.3 V): "battery empty" screen and shutdown. Plug in the USB-C!`, 'warn');
        return;
      }

      const { T, RH, P } = part('sensor').read();
      const dk = new Date(t * 1000).toDateString();
      if (dk !== fw.dayKey) { fw.dayKey = dk; fw.dayMin = Infinity; fw.dayMax = -Infinity; }
      fw.dayMin = Math.min(fw.dayMin, T);
      fw.dayMax = Math.max(fw.dayMax, T);

      fw.pHist.push([t, P]);
      while (fw.pHist.length && fw.pHist[0][0] < t - 3 * 3600) fw.pHist.shift();
      const ref = fw.pHist[0];
      let trend = 0;
      if (t - ref[0] > 3600) trend = P - ref[1] > 1 ? 1 : P - ref[1] < -1 ? -1 : 0;

      const bars = barsFor(V);
      const mode = bars === 0 ? 'low' : 'normal';
      const prev = fw.display;
      const changed = !prev || prev.mode !== mode || Math.abs(prev.T - T) >= 0.2 || Math.abs(prev.RH - RH) >= 1 ||
        Math.abs(prev.P - P) >= 0.5 || prev.bars !== bars || prev.trend !== trend;
      const refresh = !fw.onlyOnChange || changed || cause !== 'timer';

      fw.awake(refresh);
      part('esp').blink(WAKE_S);
      fw.refreshHist.push(refresh);
      if (fw.refreshHist.length > 24) fw.refreshHist.shift();
      if (refresh) {
        fw.display = { mode, t, T, RH, P, trend, bars, min: fw.dayMin, max: fw.dayMax };
        const view = fw.display;
        part('screen').show((ctx, p) => drawFrame(ctx, p, view));
      }

      const what = `${T.toFixed(1)} °C · ${Math.round(RH)} % · ${Math.round(P)} hPa`;
      const tail = refresh ? 'screen refreshed' : '<em>nothing changed, screen kept</em>';
      if (cause === 'button') sim.log(`Button: immediate wake · ${what} · ${tail}`, 'btn');
      else if (cause === 'boot') sim.log(`Start-up · ${what}`, 'boot');
      else if (sim.speed <= 600) sim.log(`Wake (timer) · ${what} · ${tail}`);
      if (mode === 'low' && prev?.mode === 'normal') sim.log('Low battery: the screen asks for a recharge', 'warn');
      if (RH >= 97 && t - fw.lastCondensation > 3600) {
        fw.lastCondensation = t;
        sim.log('Humidity ~100 %: condensation risk on the sensor!', 'warn');
      }
    },

    // the simulation panel
    readouts() {
      const ph = fw.phase();
      const [label, dot] = PHASES[ph];
      const left = fw.nextWake - sim.t;
      const running = fw.powered && !fw.shutdown && isFinite(left);
      const next = running && sim.speed >= 3600 ? `One wake every ${fw.interval / 60} min`
        : running ? `Next wake in ${Math.floor(left / 60)} min ${String(Math.floor(left % 60)).padStart(2, '0')} s`
        : fw.shutdown ? 'Waiting for a recharge (USB-C)' : '—';
      const charger = sim.chargers[0];
      return [
        { label, dot, current: sim.load(), text: next },
        { label: 'Bars on the screen', bars: fw.display?.bars ?? 0, max: 4 },
        { label: 'Average current', current: fw.avgCurrent() },
        sim.usb
          ? { label: 'Charge', text: charger?.done ? 'charged' : `charging · ${Math.round(sim.chargeI)} mA` }
          : { label: 'Estimated battery life', hours: fw.autonomyHours() },
      ];
    },
  };
  fw.controls = [
    { key: 'interval', label: 'Wake every', type: 'select', options: [[60, '1 min'], [300, '5 min'], [900, '15 min'], [1800, '30 min'], [3600, '1 h']], get: () => fw.interval, set: (v) => fw.setInterval(Number(v)) },
    { key: 'onlyOnChange', label: 'Refresh the screen only when it changes', type: 'toggle', get: () => fw.onlyOnChange, set: (v) => { fw.onlyOnChange = !!v; } },
  ];
  // the picture the panel came with
  part('screen')?.showNow((ctx, p) => {
    ctx.fillStyle = p.ink.black;
    ctx.font = `bold 22px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('inkstation', p.W / 2, p.H / 2);
  });
  return fw;
}

const PHASES = {
  off: ['Switched off', 'off'],
  shutdown: ['Shut down (battery empty)', 'warn'],
  measure: ['Awake: reading the sensor', 'awake'],
  refresh: ['Refreshing the screen', 'awake'],
  sleep: ['Deep sleep', 'sleep'],
};

// ---------- the e-paper screen (in French, like the real device) ----------
const FONT = 'system-ui, "Segoe UI", Arial, sans-serif';
const DAYS = ['DIM.', 'LUN.', 'MAR.', 'MER.', 'JEU.', 'VEN.', 'SAM.'];
const MONTHS = ['JANV.', 'FÉVR.', 'MARS', 'AVR.', 'MAI', 'JUIN', 'JUIL.', 'AOÛT', 'SEPT.', 'OCT.', 'NOV.', 'DÉC.'];
const fmt = (x, d = 1) => x.toFixed(d).replace('.', ',');

function battery(ctx, ink, x, y, bars, red) {
  ctx.fillStyle = red ? ink.red : ink.black;
  ctx.fillRect(x, y, 26, 12);
  ctx.fillRect(x + 26, y + 3, 3, 6);
  ctx.fillStyle = ink.white;
  ctx.fillRect(x + 2, y + 2, 22, 8);
  ctx.fillStyle = ink.black;
  for (let k = 0; k < bars; k++) ctx.fillRect(x + 3 + k * 5.25, y + 3, 4, 6);
}
function drop(ctx, ink, x, y) {
  ctx.fillStyle = ink.black;
  ctx.beginPath();
  ctx.moveTo(x, y - 9);
  ctx.bezierCurveTo(x + 7, y - 1, x + 6, y + 6, x, y + 6);
  ctx.bezierCurveTo(x - 6, y + 6, x - 7, y - 1, x, y - 9);
  ctx.fill();
}
function arrow(ctx, ink, x, y, trend) {
  ctx.fillStyle = trend === 0 ? ink.black : ink.red;
  ctx.beginPath();
  if (trend > 0) { ctx.moveTo(x, y - 8); ctx.lineTo(x + 6, y); ctx.lineTo(x - 6, y); }
  else if (trend < 0) { ctx.moveTo(x, y); ctx.lineTo(x + 6, y - 8); ctx.lineTo(x - 6, y - 8); }
  else { ctx.moveTo(x + 7, y - 4); ctx.lineTo(x - 2, y - 9); ctx.lineTo(x - 2, y + 1); }
  ctx.fill();
}

function drawFrame(ctx, { W, ink }, v) {
  if (v.mode === 'empty') {
    ctx.fillStyle = ink.red;
    ctx.fillRect(40, 30, 64, 34);
    ctx.fillRect(104, 40, 7, 14);
    ctx.fillStyle = ink.white;
    ctx.fillRect(45, 35, 54, 24);
    ctx.fillStyle = ink.red;
    ctx.save();
    ctx.translate(72, 47);
    ctx.rotate(0.6);
    ctx.fillRect(-2, -18, 4, 36);
    ctx.restore();
    ctx.fillStyle = ink.black;
    ctx.font = `bold 20px ${FONT}`;
    ctx.fillText('BATTERIE', 128, 48);
    ctx.fillText('VIDE', 128, 70);
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText('Rechargez via USB-C', 40, 104);
    return;
  }

  const d = new Date(v.t * 1000);
  ctx.fillStyle = ink.black;
  ctx.font = `bold 12px ${FONT}`;
  ctx.fillText(`${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`, 6, 14);
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  ctx.textAlign = 'right';
  ctx.fillText(hhmm, 254, 14);
  ctx.textAlign = 'left';
  battery(ctx, ink, 262, 4, v.bars, v.mode === 'low');
  ctx.fillRect(0, 20, W, 2);

  // temperature, as big as it fits
  const tStr = fmt(v.T, 1);
  let size = 62;
  ctx.font = `bold ${size}px ${FONT}`;
  while (ctx.measureText(tStr).width > 150 && size > 30) ctx.font = `bold ${--size}px ${FONT}`;
  ctx.fillText(tStr, 6, 86);
  const tw = ctx.measureText(tStr).width;
  ctx.fillStyle = ink.red;
  ctx.font = `bold 22px ${FONT}`;
  ctx.fillText('°C', 10 + tw, 50);

  if (v.mode === 'low') {
    ctx.fillStyle = ink.red;
    ctx.fillRect(4, 98, 176, 24);
    ctx.fillStyle = ink.white;
    ctx.font = `bold 13px ${FONT}`;
    ctx.fillText('RECHARGER LA BATTERIE', 12, 115);
  } else {
    ctx.fillStyle = ink.black;
    ctx.font = `bold 12px ${FONT}`;
    ctx.fillText(`min ${fmt(v.min)}°   max ${fmt(v.max)}°`, 8, 114);
  }

  ctx.fillStyle = ink.black;
  ctx.fillRect(186, 28, 2, 94);

  drop(ctx, ink, 202, 48);
  ctx.font = `bold 28px ${FONT}`;
  ctx.fillText(`${Math.round(v.RH)}%`, 214, 58);
  ctx.font = `bold 9px ${FONT}`;
  ctx.fillText('HUMIDITÉ', 198, 72);

  ctx.font = `bold 24px ${FONT}`;
  const pStr = `${Math.round(v.P)}`;
  ctx.fillText(pStr, 196, 104);
  const pw = ctx.measureText(pStr).width;
  ctx.font = `bold 10px ${FONT}`;
  ctx.fillText('hPa', 198 + pw, 104);
  arrow(ctx, ink, 283, 102, v.trend);
  ctx.font = `bold 9px ${FONT}`;
  ctx.fillText('PRESSION', 198, 118);
}
