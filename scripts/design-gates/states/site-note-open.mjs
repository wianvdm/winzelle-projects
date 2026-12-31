const STRIP = '.wz-site-note .wz-fold-button'

export default {
  name: 'site-note-open',
  sizes: [1280, 1440, 390],
  actions: [{ press: '.wz-tile[data-kind="roofs"]' }, { press: STRIP }],
  ready: { selector: STRIP, attribute: 'aria-expanded', value: 'true' },
}
