import { reflowOpen } from './g06-map-suburb.mjs'

const BUSINESS_OPEN = [
  '.wz-map-business',
  '.wz-key-business[aria-pressed="true"]',
]

export default {
  gate: 'G6',
  sizes: [1280, 1440, 390],
  states: ['map-business'],
  run: (page, context) => reflowOpen(page, context, BUSINESS_OPEN),
}
