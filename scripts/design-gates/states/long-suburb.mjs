const FIELD = '#wz-docket-suburb'
const SUBURB = 'Lovemore Heights, Gqeberha'
const PRESSED = '.wz-symptom-slip[data-symptom="other"][aria-pressed="true"]'
// The driver presses the first shown match, so a second slip, docket or field
// has to leave the state unreached.
const SECOND = [
  '.wz-symptom-slip[data-symptom="other"]',
  '.wz-docket',
  '.wz-docket-suburb',
]
  .map((selector) => `${selector} ~ ${selector}`)
  .join()

export default {
  name: 'long-suburb',
  sizes: [1280, 1440, 390],
  actions: [
    // The tile is named "Something else", without the question mark.
    { press: { role: 'button', name: 'Something else?' } },
    { press: FIELD },
    { type: SUBURB },
  ],
  // One selector proves both: it needs the slip pressed, and the attribute the
  // field's text. A step that depends on the text reads the value again.
  ready: {
    selector: `.wz-needs:has(${PRESSED}):not(:has(${SECOND})) ${FIELD}`,
    attribute: 'value',
    value: SUBURB,
  },
}
