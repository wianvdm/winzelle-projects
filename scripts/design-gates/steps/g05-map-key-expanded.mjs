import { targetsWith } from './g05-map-suburb.mjs'

// The last tag is one the fold had hidden.
const CONTROLS = [
  '.wz-key-more[aria-expanded="true"]',
  '.wz-key-list > li:last-child .wz-key-tag',
]

export default {
  gate: 'G5',
  sizes: [390],
  states: ['map-key-expanded'],
  run: (page) => targetsWith(page, CONTROLS),
}
