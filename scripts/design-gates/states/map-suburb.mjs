// Central has a census edge and stands for the suburbs. It is the first of the
// key's alphabetical tags, so every size shows it; a new first suburb fails the
// ready condition.
const CENTRAL_TAG = '.wz-key-list > li:first-child .wz-key-tag'

export default {
  name: 'map-suburb',
  sizes: [1280, 1440, 390],
  actions: [{ press: CENTRAL_TAG }],
  ready: '.wz-map-spot[data-suburb="Central"][data-shown]',
}
