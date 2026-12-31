import { targetsWith } from './g05-map-suburb.mjs'

const CONTROLS = [
  '.wz-map-back',
  '.wz-key-business[aria-pressed="true"]',
  '.wz-map-business-links > a:nth-child(1)',
  '.wz-map-business-links > a:nth-child(2)',
]

export default {
  gate: 'G5',
  sizes: [1280, 1440, 390],
  states: ['map-business'],
  run: (page) => targetsWith(page, CONTROLS),
}
