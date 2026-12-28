// Plays the sounds of the parts (js/sounds.js) with the Web Audio of the browser: no
// sound file. Nothing is made before the first noise, and a short noise is computed
// once. A browser keeps a page silent until someone clicks in it.
//
//   const sounds = soundBox();
//   sounds.play(id, sound, 'press')   // a short noise
//   sounds.frame(sim)                 // every frame: starts and stops those that last
//   sounds.listen('relay')            // to hear what it is like
//   sounds.on = false · sounds.state()
import { KINDS, readSound, samplesOf } from './sounds.js';

const GAP = 40; // ms between two short noises of a part: the clock may run at a day a second

export function soundBox() {
  let audio = null, out = null, crisp = null, on = true, waking = false;
  const made = new Map(); // short noises already computed
  const voices = new Map(); // id -> the noise that lasts, being played
  const playing = new Set(); // the parts that sound now, heard or not
  const lastAt = {}, last = [];

  function ready() {
    if (!on || document.hidden || navigator.userActivation?.hasBeenActive === false) return null;
    if (!audio) {
      audio = new AudioContext();
      out = audio.createDynamicsCompressor(); // several parts at once do not saturate
      out.connect(audio.destination);
      // the hits go through a limiter that lets their attack through: it is what makes them hard
      crisp = audio.createDynamicsCompressor();
      Object.entries({ threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.05 }).forEach(([k, v]) => { crisp[k].value = v; });
      crisp.connect(audio.destination);
    }
    if (audio.state !== 'running' && !waking) { waking = true; audio.resume().catch(() => {}).finally(() => { waking = false; }); }
    return audio;
  }
  // the frames stop in a hidden tab: what was sounding would never end
  document.addEventListener('visibilitychange', () => { if (document.hidden) silence(); });

  function note(id, what) { last.push(`${id}: ${what}`); if (last.length > 10) last.shift(); }
  function hit(sound, what, wait = 0) {
    if (!KINDS[sound.kind].hits?.[what] || !ready()) return;
    const key = JSON.stringify([sound, what]);
    if (!made.has(key)) {
      const s = samplesOf(sound, what, audio.sampleRate), b = audio.createBuffer(1, s.length, audio.sampleRate);
      b.copyToChannel(s, 0);
      made.set(key, b);
    }
    const src = audio.createBufferSource();
    src.buffer = made.get(key);
    const { loud } = KINDS[sound.kind];
    if (loud) src.playbackRate.value = 0.97 + Math.random() * 0.06; // never twice quite the same
    src.connect(loud ? crisp : out);
    src.start(wait ? audio.currentTime + wait : 0);
  }
  const bright = ({ tone }, hz) => Math.min(12000, hz * (tone.cut || 4));
  function start(sound, hz) {
    const kind = KINDS[sound.kind], { tone } = kind, now = audio.currentTime, all = [];
    const osc = (type, f) => { const o = audio.createOscillator(); o.type = type; o.frequency.value = f; all.push(o); return o; };
    const soft = audio.createBiquadFilter(), gate = audio.createGain(), gain = audio.createGain();
    const notes = [1, ...(tone.second ? [tone.second] : [])].map((times) => ({ times, osc: osc(tone.wave, hz * times) }));
    for (const n of notes) n.osc.connect(soft);
    soft.type = 'lowpass';
    soft.frequency.value = bright(kind, hz);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(tone.level * sound.volume, now, tone.fade / 1000);
    soft.connect(gate).connect(gain).connect(out);
    const by = (o, amount, to) => { const g = audio.createGain(); g.gain.value = amount; o.connect(g).connect(to); return g; };
    if (tone.beat) { gate.gain.value = 0.5; by(osc('square', tone.beat), 0.5, gate.gain); }
    const sweeps = tone.sweep ? notes.map((n) => by(osc('triangle', tone.sweep.hz), hz * tone.sweep.by, n.osc.frequency)) : [];
    for (const o of all) o.start();
    const glide = (param, v) => param.setTargetAtTime(v, audio.currentTime, 0.005);
    return { all, gain, hz, sound, tune(to) {
      for (const n of notes) glide(n.osc.frequency, to * n.times);
      for (const s of sweeps) glide(s.gain, to * tone.sweep.by);
      glide(soft.frequency, bright(kind, to));
      this.hz = to;
    } };
  }
  function stop(v, at = audio.currentTime) {
    const fade = KINDS[v.sound.kind].tone.fade / 1000;
    v.gain.gain.setTargetAtTime(0, at, fade);
    for (const o of v.all) o.stop(at + fade * 6);
  }
  function silence() { for (const v of voices.values()) stop(v); voices.clear(); }

  return {
    get on() { return on; },
    set on(v) { on = !!v; if (!on) silence(); },
    play(id, sound, what) {
      if (!sound) return;
      const now = performance.now();
      if (now - (lastAt[id] ?? -GAP) < GAP) return;
      lastAt[id] = now;
      note(id, what);
      hit(sound, what);
    },
    frame(sim) {
      for (const id in sim.parts) {
        const inst = sim.parts[id], hz = (inst.sound && KINDS[inst.sound.kind].tone && inst.sounding?.()) || 0;
        if (!hz) { playing.delete(id); continue; }
        if (!playing.has(id)) { playing.add(id); note(id, 'sounding'); }
        const v = voices.get(id);
        if (v && v.sound === inst.sound) {
          if (v.hz !== hz) v.tune(hz);
        } else if (ready()) { if (v) stop(v); voices.set(id, start(inst.sound, hz)); }
      }
      for (const id of playing) if (!sim.parts[id]) playing.delete(id); // it left the project
      for (const [id, v] of voices) if (!playing.has(id)) { stop(v); voices.delete(id); }
    },
    listen(said) {
      const { sound, error } = readSound(said);
      if (error) throw new Error(error);
      if (!sound || !ready()) return;
      const { hits, tone } = KINDS[sound.kind];
      if (tone) stop(start(sound, sound.hz), audio.currentTime + (tone.beat || tone.sweep ? 1.2 : 0.4) + tone.fade / 250);
      else if (hits.press) hit(sound, 'press');
      else { hit(sound, 'on'); hit(sound, 'off', 0.6); }
    },
    // heard: false until someone has clicked in the page
    state: () => ({ on, heard: on && audio?.state === 'running', playing: [...playing], last: [...last] }),
  };
}
