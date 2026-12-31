// The key folds only where its tags pass two rows, which today is the phone.
const MORE = '.wz-key-more'

export default {
  name: 'map-key-expanded',
  sizes: [390],
  actions: [{ press: MORE }],
  ready: { selector: MORE, attribute: 'aria-expanded', value: 'true' },
}
