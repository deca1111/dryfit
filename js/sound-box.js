// Plays the sounds of the parts (js/sounds.js) with the Web Audio of the browser: the
// recordings of sounds/, each read when a part that makes it runs, and the computed ones,
// made once. A browser keeps a page silent until someone clicks in it.
//
//   const sounds = soundBox();
//   sounds.play(id, sound, 'press')   // a short noise
//   sounds.frame(sim)                 // every frame: starts and stops those that last
//   sounds.listen('relay')            // to hear what it is like
//   sounds.on = false · sounds.state()
import { KINDS, filesOf, readSound, samplesOf } from './sounds.js';

const LATE = 200; // ms: a short noise whose file comes later than that is not played
const GAP = 40; // ms between two short noises of a part: the clock may run at a day a second

export function soundBox() {
  let audio = null, out = null, crisp = null, on = true, waking = false;
  const made = new Map(); // short noises already computed
  const files = new Map(); // recording -> { buffer: null until it is there, done }
  const voices = new Map(); // id -> the noise that lasts, being played
  const playing = new Set(); // the parts that sound now, heard or not
  const lastAt = {}, last = [];

  function ready() {
    if (!on || document.hidden || navigator.userActivation?.hasBeenActive === false) return null;
    if (!audio) {
      audio = new AudioContext();
      out = audio.createDynamicsCompressor(); // several parts at once do not saturate
      out.connect(audio.destination);
      // the recordings go through a limiter that lets their attack through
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
  // a recording, read once. An offline context decodes it: it needs no click in the page
  function read(file) {
    if (!files.has(file)) {
      const f = { buffer: null };
      f.done = fetch(new URL(`../sounds/${file}.wav`, import.meta.url))
        .then((r) => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); })
        .then((data) => new OfflineAudioContext(1, 1, 44100).decodeAudioData(data))
        .then((buffer) => { f.buffer = buffer; }, (e) => console.warn(`sounds/${file}.wav: ${e.message}`)); // that part stays silent
      files.set(file, f);
    }
    return files.get(file);
  }
  function hit(sound, what, wait = 0) {
    const kind = KINDS[sound.kind], noise = kind.hits?.[what];
    if (!noise || !ready()) return;
    if (noise.file) {
      const f = read(noise.file), asked = performance.now(), gain = audio.createGain();
      gain.gain.value = sound.volume;
      gain.connect(crisp);
      const go = () => {
        if (!f.buffer || !on || performance.now() - asked > LATE) return;
        play(f.buffer, gain, sound.hz / kind.hz * (0.98 + Math.random() * 0.04), wait); // never twice quite the same
      };
      if (f.buffer) go(); else f.done.then(go);
      return;
    }
    const key = JSON.stringify([sound, what]);
    if (!made.has(key)) {
      const s = samplesOf(sound, what, audio.sampleRate), b = audio.createBuffer(1, s.length, audio.sampleRate);
      b.copyToChannel(s, 0);
      made.set(key, b);
    }
    play(made.get(key), out, 1, wait);
  }
  function play(buffer, to, rate, wait) {
    const src = audio.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    src.connect(to);
    src.start(wait ? audio.currentTime + wait : 0);
  }
  // a noise that lasts; null while its file is not there yet
  function start(sound, hz) {
    const { tone } = KINDS[sound.kind], { buffer } = read(tone.file), now = audio.currentTime;
    if (!buffer) return null;
    const src = audio.createBufferSource(), gate = audio.createGain(), gain = audio.createGain(), all = [src];
    src.buffer = buffer;
    src.loop = true;
    src.playbackRate.value = hz / tone.hz;
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(tone.level * sound.volume, now, tone.fade / 1000);
    src.connect(gate).connect(gain).connect(out);
    const by = (type, f, amount, to) => { // an oscillator that moves a setting
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = type; o.frequency.value = f; g.gain.value = amount;
      o.connect(g).connect(to);
      all.push(o);
      return g.gain;
    };
    if (tone.beat) { gate.gain.value = 0.5; by('square', tone.beat, 0.5, gate.gain); }
    const sweep = tone.sweep && by('triangle', tone.sweep.hz, hz / tone.hz * tone.sweep.by, src.playbackRate);
    for (const o of all) o.start();
    return { all, gain, hz, sound, tune(to) {
      src.playbackRate.setTargetAtTime(to / tone.hz, audio.currentTime, 0.005);
      sweep?.setTargetAtTime(to / tone.hz * tone.sweep.by, audio.currentTime, 0.005);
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
        const inst = sim.parts[id];
        if (on && inst.sound) filesOf(KINDS[inst.sound.kind]).forEach(read); // there before it is needed
        const hz = (inst.sound && KINDS[inst.sound.kind].tone && inst.sounding?.()) || 0;
        if (!hz) { playing.delete(id); continue; }
        if (!playing.has(id)) { playing.add(id); note(id, 'sounding'); }
        const v = voices.get(id);
        if (v && v.sound === inst.sound) {
          if (v.hz !== hz) v.tune(hz);
        } else if (ready()) {
          const next = start(inst.sound, hz);
          if (next) { if (v) stop(v); voices.set(id, next); }
        }
      }
      for (const id of playing) if (!sim.parts[id]) playing.delete(id); // it left the project
      for (const [id, v] of voices) if (!playing.has(id)) { stop(v); voices.delete(id); }
    },
    listen(said) {
      const { sound, error } = readSound(said);
      if (error) throw new Error(error);
      if (!sound || !ready()) return;
      const { hits, tone } = KINDS[sound.kind];
      Promise.all(filesOf(KINDS[sound.kind]).map((f) => read(f).done)).then(() => {
        if (tone) { const v = start(sound, sound.hz); if (v) stop(v, audio.currentTime + (tone.beat || tone.sweep ? 1.2 : 0.4) + tone.fade / 250); }
        else if (hits.press) hit(sound, 'press');
        else { hit(sound, 'on'); hit(sound, 'off', 0.6); }
      });
    },
    // heard: false until someone has clicked in the page
    state: () => ({ on, heard: on && audio?.state === 'running', playing: [...playing], last: [...last] }),
  };
}
