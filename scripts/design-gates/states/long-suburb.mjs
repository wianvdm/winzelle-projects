const FIELD = '#wz-docket-suburb'
const SUBURB = 'Lovemore Heights, Gqeberha'
const PRESSED = '.wz-symptom-slip[data-symptom="other"][aria-pressed="true"]'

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
    selector: `.wz-needs:has(${PRESSED}) ${FIELD}`,
    attribute: 'value',
    value: SUBURB,
  },
}
