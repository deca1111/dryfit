// inkstation content that is still built into the engine: what its perfboard
// carries, the nets under it, and the two board presets. Step 2 of the
// migration (docs/ARCHITECTURE.md) moves this into the inkstation project
// files (dryfit.json and its variants).

export const SCREEN_PINS = ['BUSY', 'RES', 'D/C', 'CS', 'SCL', 'SDA', 'GND', 'VCC'];
export const SENSOR_PINS = ['SCL', 'GND', 'SDA', 'VDD'];

// What can be mounted on the perfboard (see parts/prototyping/perfboard/model.js).
// layoutKey: the field of the board layout that holds the item's mount option.
export const BOARD_ITEMS = {
  esp: { kind: 'module', part: 'boards/esp32-c3-supermini', name: 'The ESP32-C3', layoutKey: 'espMount' },
  screen: {
    kind: 'header', name: 'The screen connector', pins: SCREEN_PINS, dir: 'x', layoutKey: 'screenConn',
    label: { text: 'SCREEN', width: 5 },
  },
  sensor: {
    kind: 'header', name: 'The sensor connector', pins: SENSOR_PINS, dir: 'z', layoutKey: 'sensorConn',
    label: { text: 'SENSOR', width: 6 },
  },
  divider: {
    kind: 'passives', name: 'The voltage divider', size: [8, 3],
    parts: [
      { type: 'resistor', from: [0, 0], to: [4, 0] },
      { type: 'resistor', from: [0, 2], to: [4, 2] },
      { type: 'ceramic-cap', from: [6, 2], to: [7, 2] },
    ],
    pins: { top: [0, 0], mid: [4, 0], r2: [0, 2], r2b: [4, 2], c1: [6, 2], c2: [7, 2] },
    label: { text: '2×1 MΩ + 100 nF' },
  },
  power: { kind: 'pads', name: 'The power pads', pins: { VIN: [0, 0], GND: [0, 2] }, labels: { VIN: 'BAT+', GND: 'GND' } },
  button: { kind: 'pads', name: 'The button pads', pins: { BTN: [0, 0], GND: [0, 2] }, labels: { BTN: 'BTN', GND: 'GND' } },
};

// What must be tied together under the board.
export const BOARD_NETS = [
  { net: 'gnd', name: 'Ground', pins: ['power.GND', 'esp.GND', 'screen.GND', 'sensor.GND', 'divider.r2', 'divider.c2', 'button.GND'] },
  { net: 'v33', name: '3.3 V', pins: ['esp.3V3', 'screen.VCC', 'sensor.VDD'] },
  { net: 'vin', name: 'Battery', pins: ['power.VIN', 'esp.5V', 'divider.top'] },
  { net: 'adc', name: 'Battery sense', pins: ['divider.mid', 'divider.r2b', 'divider.c1', 'esp.GPIO0'] },
  { net: 'spi', name: 'BUSY', pins: ['screen.BUSY', 'esp.GPIO10'] },
  { net: 'spi', name: 'RES', pins: ['screen.RES', 'esp.GPIO3'] },
  { net: 'spi', name: 'D/C', pins: ['screen.D/C', 'esp.GPIO1'] },
  { net: 'spi', name: 'CS', pins: ['screen.CS', 'esp.GPIO7'] },
  { net: 'spi', name: 'SPI clock', pins: ['screen.SCL', 'esp.GPIO4'] },
  { net: 'spi', name: 'SPI data', pins: ['screen.SDA', 'esp.GPIO6'] },
  { net: 'i2c', name: 'I²C SCL', pins: ['sensor.SCL', 'esp.GPIO21'] },
  { net: 'i2c', name: 'I²C SDA', pins: ['sensor.SDA', 'esp.GPIO20'] },
  { net: 'btn', name: 'Wake', pins: ['button.BTN', 'esp.GPIO5'] },
];
export const NET_COLOR = {
  gnd: 0x2b2d31, v33: 0xe67e22, vin: 0xd62c1a, spi: 0x1fb5c4, i2c: 0x2ecc71, adc: 0xa66bd3, btn: 0x3d8bfd,
};

export const PROTO_LAYOUT = {
  cols: 27, rows: 19, espMount: 'socket', screenConn: 'dupont', sensorConn: 'dupont',
  blocks: { esp: [2, 4], screen: [10, 1], sensor: [25, 6], divider: [11, 13], power: [0, 16], button: [24, 16] },
};
export const COMPACT_LAYOUT = {
  cols: 18, rows: 11, espMount: 'solder', screenConn: 'angle', sensorConn: 'solder',
  blocks: { esp: [0, 2], screen: [9, 0], sensor: [17, 3], divider: [9, 4], power: [9, 8], button: [12, 8] },
};

export const boardParams = (layout) => ({ layout, items: BOARD_ITEMS, nets: BOARD_NETS, netColors: NET_COLOR });
