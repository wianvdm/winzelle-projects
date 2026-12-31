const TILE = '.wz-tile[data-kind="roofs"]'

export default {
  name: 'roofs-chosen',
  sizes: [1280, 1440, 390],
  actions: [{ press: TILE }],
  ready: { selector: TILE, attribute: 'aria-pressed', value: 'true' },
}
