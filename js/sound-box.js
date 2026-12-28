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
  let audio = null, out = null, on = true, waking = false;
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
    src.connect(out);
    src.start(wait ? audio.currentTime + wait : 0);
  }
  function start(sound, hz) {
    const { tone } = KINDS[sound.kind], osc = audio.createOscillator(), soft = audio.createBiquadFilter(), gain = audio.createGain();
    osc.type = tone.wave;
    osc.frequency.value = hz;
    soft.type = 'lowpass';
    soft.frequency.value = Math.min(12000, hz * 4);
    gain.gain.value = 0;
    gain.gain.setTargetAtTime(tone.level * sound.volume, audio.currentTime, tone.fade / 1000);
    osc.connect(soft).connect(gain).connect(out);
    osc.start();
    return { osc, soft, gain, hz, sound };
  }
  function stop(v, at = audio.currentTime) {
    const fade = KINDS[v.sound.kind].tone.fade / 1000;
    v.gain.gain.setTargetAtTime(0, at, fade);
    v.osc.stop(at + fade * 6);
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
          if (v.hz !== hz) { v.hz = hz; v.osc.frequency.setTargetAtTime(hz, audio.currentTime, 0.005); v.soft.frequency.setTargetAtTime(Math.min(12000, hz * 4), audio.currentTime, 0.005); }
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
      if (tone) stop(start(sound, sound.hz), audio.currentTime + 0.1 + tone.fade / 250);
      else if (hits.press) hit(sound, 'press');
      else { hit(sound, 'on'); hit(sound, 'off', 0.45); }
    },
    // heard: false until someone has clicked in the page
    state: () => ({ on, heard: on && audio?.state === 'running', playing: [...playing], last: [...last] }),
  };
}
