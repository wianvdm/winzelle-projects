// The flight to a pressed suburb is the one moving thing (#144).
const CENTRAL_TAG = '.wz-key-list > li:first-child .wz-key-tag'
const SPOT = '.wz-map-spot[data-suburb="Central"]'
const PRESS_CENTRAL = { press: CENTRAL_TAG }
const SAMPLE = { ms: 1500 }
// The flight takes 0.9 s and ends on the first frame after that, with the note
// and the labels placed again. The sampler reads the whole page in each frame,
// which makes frames of 50 ms: the budget has room for two. Under load they
// take up to 150 ms and a flight can end past it: run the step again when the
// computer is quiet, and keep the budget.
const FLIGHT_SETTLE_MS = 1000
// A dot seen at fewer places between start and goal jumped there.
const MIN_FLIGHT_STEPS = 3
const MIN_TRAVEL_PX = 10
const SAME_PX = 0.5
const GOAL_PX = 2
const EDGE_PX = 0.5
// What Leaflet draws, or the frame around it.
const IN_FRAME =
  /\.(leaflet-[\w-]+|wz-map-(frame|bay|spot|place|pin|business)(?![\w-]))/
// The status gets the suburb's words and the strip gets "Back", so the print
// and what is under its frame, and the page with them, may move once.
const UNDER_FRAME =
  /^html$|\.wz-map-print(\.[\w-]+|:nth-of-type\(\d+\))*$|\.(wz-map-(show|open|back|hint|key|status|status-name|caption|osm-credit|edge-credit)|wz-key-[\w-]+)(?![\w-])/
const LAYOUT_FRAMES = 1

const AT_BAY = `!!document.querySelector('${SPOT}:not([data-shown])')`
// A marker's place is its own translate and the map pane's.
const RECORD = `(() => {
  const shift = (selector) =>
    new DOMMatrix(getComputedStyle(document.querySelector(selector)).transform)
  const point = () => {
    const marker = shift('${SPOT}')
    const pane = shift('.leaflet-map-pane')
    return [marker.m41 + pane.m41, marker.m42 + pane.m42]
  }
  const record = { before: point(), frames: [] }
  const trace = () => {
    record.frames.push(point())
    record.frame = requestAnimationFrame(trace)
  }
  record.frame = requestAnimationFrame(trace)
  window.__g19Map = record
})()`
const READ_TRACE = `(() => {
  const { before, frames, frame } = window.__g19Map
  cancelAnimationFrame(frame)
  delete window.__g19Map
  return { before, frames }
})()`
const READ_NOTE = `(() => {
  const box = (element) => {
    if (!element) return null
    const { left, top, right, bottom } = element.getBoundingClientRect()
    return { left, top, right, bottom }
  }
  return {
    note: box(document.querySelector('${SPOT}[data-shown]')),
    frame: box(document.querySelector('.wz-map-frame')),
  }
})()`
// The labels, dots, pin and drawing in view, which one flight carries together.
// Counted before the press: at the goal's zoom more labels show.
const COUNT_CARRIED = `[...document.querySelectorAll('.wz-map-frame .leaflet-pane > :not(.leaflet-pane)')]
  .filter((element) => element.getClientRects().length).length`

const endsInside = (note, frame) =>
  note.left >= frame.left - EDGE_PX &&
  note.top >= frame.top - EDGE_PX &&
  note.right <= frame.right + EDGE_PX &&
  note.bottom <= frame.bottom + EDGE_PX

async function expectNoteInFrame(page, when) {
  const { note, frame } = await page.evaluate(READ_NOTE)
  if (!note || !frame)
    throw new Error(`G19 ${when}: the press did not show Central's photo note`)
  if (!endsInside(note, frame))
    throw new Error(
      `G19 ${when}: the photo note ${JSON.stringify(note)} ends outside the frame ${JSON.stringify(frame)}`,
    )
}

const isUnderFrame = ({ selector }) =>
  !IN_FRAME.test(selector) && UNDER_FRAME.test(selector)

// The verdict counts movers and never names them, so it passes a sample in
// which something else moved along.
function expectOnlyTheMap(sample, when) {
  const movers = sample.frames.flatMap((frame) => frame.movers)
  const strays = movers
    .map((mover) => mover.selector)
    .filter(
      (selector) => !IN_FRAME.test(selector) && !UNDER_FRAME.test(selector),
    )
  if (strays.length)
    throw new Error(
      `G19 ${when}: moved outside the map: ${[...new Set(strays)].join(', ')}`,
    )
  const layouts = sample.frames.filter((frame) =>
    frame.movers.some(isUnderFrame),
  )
  if (layouts.length > LAYOUT_FRAMES)
    throw new Error(
      `G19 ${when}: the layout under the frame moved in ${layouts.length} frames: ${[...new Set(movers.filter(isUnderFrame).map((mover) => mover.selector))].join(', ')}`,
    )
  // The jump that keeps the map clear of the sticky bar is one step.
  if (sample.documentScroll.length > 1)
    throw new Error(
      `G19 ${when}: the page scrolled in ${sample.documentScroll.length} steps`,
    )
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])

// Where the dot came to rest, and at how many places it was seen on the way.
function travelOf({ before, frames }, when) {
  const goal = frames.at(-1)
  if (!goal || distance(before, goal) < MIN_TRAVEL_PX)
    throw new Error(`G19 ${when}: Central's dot did not travel`)
  const between = frames.filter(
    (point) =>
      distance(point, before) > SAME_PX && distance(point, goal) > SAME_PX,
  )
  const steps = new Set(between.map((point) => point.join()))
  return { goal, steps: steps.size }
}

function expectFlight(trace) {
  const { goal, steps } = travelOf(trace, 'with motion')
  if (steps < MIN_FLIGHT_STEPS)
    throw new Error(
      `G19 with motion: Central's dot reached its goal through ${steps} places, not in a flight`,
    )
  return goal
}

function expectJump(trace, flownTo) {
  const { goal, steps } = travelOf(trace, 'under reduced motion')
  if (steps)
    throw new Error(
      `G19 under reduced motion: Central's dot moved through ${steps} places, not in one jump`,
    )
  if (distance(goal, flownTo) > GOAL_PX)
    throw new Error(
      `G19 under reduced motion: Central's dot jumped to ${goal.map(Math.round)}, and the flight ended at ${flownTo.map(Math.round)}`,
    )
}

// The scroll to the key brings the sticky bar in, which is not the map's
// motion.
async function scrollToKey(page) {
  await page.pressPoint(await page.pressId(CENTRAL_TAG))
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(
      `G19 before the press: no rest; moving: ${moving.join(', ')}`,
    )
}

async function pressCentral(page, context, when) {
  // A press before the map is there is kept, and shows without a flight.
  if (!(await page.evaluate(AT_BAY)))
    throw new Error(`G19 ${when}: the map is not at the Bay view yet`)
  await scrollToKey(page)
  const carried = await page.evaluate(COUNT_CARRIED)
  await page.evaluate(RECORD)
  const sample = await context.sampleMotion(PRESS_CENTRAL, SAMPLE)
  const trace = await page.evaluate(READ_TRACE)
  await expectNoteInFrame(page, when)
  expectOnlyTheMap(sample, when)
  return { sample, trace, carried }
}

// Also room for what moves under the frame in the same frame as the map.
function maxMovingOf({ sample, carried }) {
  const under = sample.frames.map(
    (frame) => frame.movers.filter(isUnderFrame).length,
  )
  return carried + Math.max(0, ...under)
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const flight = await pressCentral(page, context, 'with motion')
    const goal = expectFlight(flight.trace)
    await context.reach({ reducedMotion: true })
    const jump = await pressCentral(page, context, 'under reduced motion')
    expectJump(jump.trace, goal)
    return [
      {
        name: 'flight',
        sample: flight.sample,
        budget: {
          settleMs: FLIGHT_SETTLE_MS,
          maxMoving: maxMovingOf(flight),
        },
      },
      {
        name: 'flight, reduced motion',
        sample: jump.sample,
        budget: { maxMoving: maxMovingOf(jump) },
      },
    ]
  },
}
