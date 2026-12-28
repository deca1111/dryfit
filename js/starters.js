// Ready-made circuits to start a project from, on its empty blueprint: parts of
// the library and their connections, meant to be changed. Each one adds to the
// first: an ESP32-C3 on a battery.
//   board: on the perfboard, at [column, row]; parts: on the mat, at [x, z] mm, with options
//   holes: where the connectors of the cables go on the board
import { tr } from './i18n.js';
const BASE = {
  board: { esp: ['boards/esp32-c3-supermini', 'ESP32-C3', [6, 3]] },
  parts: {
    cell: ['power/18650-holder', tr('18650 cell'), [-85, 45], { cell: 'generic-2600' }],
    charger: ['power/tp4056-usb-c', tr('TP4056 charger'), [-85, 0]],
    switch: ['switches/kcd11-rocker', tr('Switch'), [-85, -40]],
  },
  links: [['cell.+', 'charger.B+'], ['cell.-', 'charger.B-'], ['charger.OUT+', 'switch.1'], ['switch.2', 'esp.5V'], ['charger.OUT-', 'esp.GND']],
  holes: { switch: [0, 3], charger: [0, 6] },
};
const more = (o) => ({ board: BASE.board, parts: { ...BASE.parts, ...o.parts }, links: [...BASE.links, ...o.links], holes: { ...BASE.holes, ...o.holes } });
export const STARTERS = [
  { id: 'battery', name: tr('A board on a battery'), text: tr('An ESP32-C3, a rechargeable 18650 cell, its USB-C charger and a switch.'), ...BASE },
  { id: 'sensor', name: tr('A sensor that logs'), text: tr('The same, with a temperature, humidity and pressure sensor. Pressure also gives the altitude.'),
    ...more({ parts: { sensor: ['sensors/aht20-bmp280', 'AHT20 + BMP280', [75, 0]] },
      links: [['sensor.VDD', 'esp.3V3'], ['sensor.GND', 'esp.GND'], ['sensor.SCL', 'esp.GPIO21'], ['sensor.SDA', 'esp.GPIO20']] }) },
  { id: 'display', name: tr('A small display'), text: tr('The same as the first, with a 2.9" e-paper screen and a push button.'),
    ...more({ parts: { screen: ['displays/weact-epaper-2in9', tr('E-paper screen'), [85, 20]], button: ['switches/pbs110-push-button', tr('Button'), [75, -45]] },
      links: [['screen.VCC', 'esp.3V3'], ['screen.GND', 'esp.GND'], ['screen.BUSY', 'esp.GPIO10'], ['screen.RES', 'esp.GPIO3'], ['screen.D/C', 'esp.GPIO1'],
        ['screen.CS', 'esp.GPIO7'], ['screen.SCL', 'esp.GPIO4'], ['screen.SDA', 'esp.GPIO6'], ['button.1', 'esp.GPIO5'], ['button.2', 'esp.GND']],
      holes: { button: [19, 3], 'button-2': [19, 6] } }) },
];
export const partsOf = (s) => [...Object.values(s.board), ...Object.values(s.parts)].map(([part]) => part);
