// The card, the job note and the form against what the map print puts near
// them (#144).
const BOARD = ['.wz-contact-board .wz-card', '.wz-job-note', '#wz-form']
// On a computer the open steps hang below the note's own box.
const STEPS = '#wz-steps-body'
const KEY = '.wz-map-key'
const CREDIT = '.wz-map-osm-credit'
const PIN = '.wz-map-pin'
// The note a state pins, if it pins one.
const NOTES = {
  'map-suburb': '.wz-map-spot[data-shown]',
  'map-business': '.wz-map-business',
}
const EVERY_SIZE = [1280, 1440, 390]

const pair = (a, b) => ({ a, b, sizes: EVERY_SIZE, states: 'all' })
const boardOf = (state) =>
  state === 'job-note-open' ? [...BOARD, STEPS] : BOARD

// A suburb far from King Place leaves the home pin outside the frame: clipped,
// so nothing to see, though its box may lie under the card. A missing pin is
// still measured, and so fails.
const PIN_CLIPPED = `(() => {
  const pin = document.querySelector('${PIN}')
  const frame = document.querySelector('.wz-map-frame')
  if (!pin || !frame) return false
  const box = pin.getBoundingClientRect()
  const view = frame.getBoundingClientRect()
  return box.right <= view.left || box.left >= view.right ||
    box.bottom <= view.top || box.top >= view.bottom
})()`

function pairsOf(state, pinClipped) {
  const subjects = [KEY, CREDIT, NOTES[state], pinClipped ? null : PIN].filter(
    Boolean,
  )
  return boardOf(state).flatMap((a) => subjects.map((b) => pair(a, b)))
}

// A hidden side overlaps nothing, so it would pass unmeasured.
function expectAllShown(measured) {
  const unseen = measured.flatMap(({ a, b, hidden = [] }) =>
    hidden.map((side) => (side === 'a' ? a : b)),
  )
  if (unseen.length)
    throw new Error(`G20: not shown: ${[...new Set(unseen)].join(', ')}`)
}

// Recorded as hidden, with why, so the report shows the pin was looked at.
const clippedPairs = (state) =>
  boardOf(state).map((a) => ({
    a,
    b: PIN,
    area: 0,
    hidden: ['b'],
    clipped: true,
  }))

export default {
  gate: 'G20',
  sizes: EVERY_SIZE,
  states: ['load', 'map-suburb', 'map-business', 'job-note-open'],
  async run(page, context) {
    const pinClipped =
      context.state === 'map-suburb' && (await page.evaluate(PIN_CLIPPED))
    const measured = await context.overlapPairs(
      pairsOf(context.state, pinClipped),
    )
    expectAllShown(measured)
    if (!pinClipped) return measured
    return [...measured, ...clippedPairs(context.state)]
  },
}
