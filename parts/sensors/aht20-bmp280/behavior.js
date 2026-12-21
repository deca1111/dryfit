// AHT20 (temperature, humidity) + BMP280 (pressure). The module follows the
// air around it with a thermal lag; what warms it (a charger, a mug) counts
// with distance. Same water vapour in warmer air → lower relative humidity.
const LAG = 90; // s
const I_IDLE = 0.001; // mA, both chips idle

export function create({ id, sim }) {
  let T = sim.room.ambient(sim.t);
  const sources = () => sim.all().filter((p) => p.heat && p.id !== id);
  const humidityAt = (temp) => {
    const a = sim.room.ambient(sim.t);
    let rh = (100 * (sim.room.rh / 100) * sim.room.psat(a)) / sim.room.psat(temp);
    for (const s of sources()) if (s.steam) rh += s.steam(sim.distance(id, s.id, s.heat(sim).reach));
    return Math.min(100, Math.max(3, rh));
  };
  return {
    get T() { return T; },
    humidityAt,
    current: () => I_IDLE,
    update(h) {
      const a = sim.room.ambient(sim.t);
      let target = a;
      for (const s of sources()) {
        const q = s.heat(sim);
        target += (q.T - a) * q.gain * Math.exp(-sim.distance(id, s.id, q.reach) / q.scale);
      }
      T += (target - T) * (1 - Math.exp(-h / LAG));
    },
    // a measurement, as the firmware reads it over I²C
    read() {
      return { T: T + sim.noise(0.05), RH: humidityAt(T) + sim.noise(0.4), P: sim.room.pressure(sim.t) + sim.noise(0.08) };
    },
    readouts() {
      return [{ label: 'At the sensor (actual)', text: `${T.toFixed(1)} °C · ${Math.round(humidityAt(T))} %` }];
    },
  };
}
