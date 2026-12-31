const FILTER = '#wz-work .wz-tag:nth-of-type(2)'

export default {
  name: 'work-filtered',
  sizes: [1280, 1440, 390],
  actions: [{ press: FILTER }],
  ready: { selector: FILTER, attribute: 'aria-pressed', value: 'true' },
}
