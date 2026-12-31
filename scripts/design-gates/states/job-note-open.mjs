const STRIP = '.wz-job-note .wz-fold-button'

export default {
  name: 'job-note-open',
  sizes: [1280, 1440, 390],
  actions: [{ press: STRIP }],
  ready: { selector: STRIP, attribute: 'aria-expanded', value: 'true' },
}
