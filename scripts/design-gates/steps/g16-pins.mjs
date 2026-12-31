export default {
  gate: 'G16',
  sizes: [1280, 1440, 390],
  states: 'all',
  run: (page) => page.call('g16.measurePins'),
}
