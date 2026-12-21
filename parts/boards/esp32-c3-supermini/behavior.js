// ESP32-C3 Super Mini: deep sleep or awake, as the firmware says; the red LED
// is the power LED, the blue one is on GPIO8 (driven by the firmware).
const I_SLEEP = 0.045; // mA: deep sleep, with the board's LDO and leaks (lumped)
const I_ACTIVE = 25; // mA: awake, radio off

export function create({ comp, sim }) {
  let ledUntil = 0, ledPending = 0;
  const self = {
    activeMa: I_ACTIVE,
    sleepMa: I_SLEEP,
    awakeUntil: -1e9,
    ledEnd: -1e9,
    current: (sim, idle) => (!idle && sim.t < self.awakeUntil ? I_ACTIVE : I_SLEEP),
    nextEvent: () => (self.awakeUntil > sim.t ? self.awakeUntil : Infinity),
    // the firmware keeps the chip awake for s seconds, or sends it to sleep
    run(s) { self.awakeUntil = sim.t + s; },
    sleep() { self.awakeUntil = Math.min(self.awakeUntil, sim.t); self.ledEnd = -1e9; },
    // the blue LED on for s simulated seconds (seen at least 250 ms)
    blink(s) { self.ledEnd = sim.t + s; ledPending = s; },
    frame(now) {
      const c = comp();
      if (!c?.ledRed) return;
      const on = sim.supplied;
      c.ledRed.material.emissiveIntensity = on && sim.battery.voltage() > 2.6 ? 2.2 : 0;
      if (ledPending) {
        if (sim.speed <= 3600) ledUntil = now + Math.max((ledPending / Math.max(sim.speed, 1)) * 1000, 250);
        ledPending = 0;
      }
      c.ledBlue.material.emissiveIntensity = on && (now < ledUntil || sim.t < self.ledEnd) ? 3 : 0;
    },
  };
  return self;
}
