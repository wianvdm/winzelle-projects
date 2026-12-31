const TAB = '.wz-film-tab'

export default {
  name: 'film-pulled',
  sizes: [1280, 1440, 390],
  actions: [{ press: TAB }],
  ready: { selector: TAB, attribute: 'aria-pressed', value: 'true' },
}
