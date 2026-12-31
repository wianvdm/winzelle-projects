import {
  BY_BACK,
  BY_ESCAPE,
  mapJumps,
  TO_BUSINESS,
  TO_CHARLO,
} from './g10-map-suburb.mjs'

const ACTS = [BY_ESCAPE, TO_BUSINESS, BY_BACK, TO_CHARLO]

export default {
  gate: 'G10',
  sizes: [1280, 1440, 390],
  states: ['map-business'],
  run: (page, context) => mapJumps(page, context, ACTS),
}
