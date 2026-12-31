const WATER = '.wz-symptom-slip[data-symptom="water"]'

export default {
  name: 'slip-chosen',
  sizes: [1280, 1440, 390],
  actions: [{ press: { role: 'button', name: 'Water coming in?' } }],
  ready: { selector: WATER, attribute: 'aria-pressed', value: 'true' },
}
