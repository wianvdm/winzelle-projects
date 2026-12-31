// G10 sees CSS motion and scrolling, and not the map's own script: that the
// map lands at once is read from where a dot is in each frame after a press.
const COLLECT_MS = 900
// The press is handled in the event that ends it, so the first frames after it
// already show the goal.
const JUMP_FRAMES = 3
const SAME_PX = 0.5
// The fit's side paddings are equal, so what a press goes to lands in the
// middle of the map.
const LANDING_PX = 2
// Never shown by these presses, so its dot is only ever carried along.
const WITNESS = '.wz-map-spot[data-suburb="Walmer"]'

// A marker's place is its own translate and the map pane's: a fit without a
// flight may move either one.
const POINT_OF = `(selector) => {
  const shift = (element) =>
    new DOMMatrix(getComputedStyle(element).transform)
  const marker = shift(document.querySelector(selector))
  const pane = shift(document.querySelector('.leaflet-map-pane'))
  return [marker.m41 + pane.m41, marker.m42 + pane.m42]
}`
const RECORD = `(() => {
  const point = () => (${POINT_OF})('${WITNESS}')
  const record = { before: point(), frames: [], pressedAt: null }
  record.input = () => { record.pressedAt ??= record.frames.length }
  addEventListener('pointerup', record.input, true)
  addEventListener('keydown', record.input, true)
  const trace = () => {
    record.frames.push(point())
    record.frame = requestAnimationFrame(trace)
  }
  record.frame = requestAnimationFrame(trace)
  window.__g10Map = record
})()`
const READ_TRACE = `(() => {
  const { before, frames, pressedAt, input, frame } = window.__g10Map
  removeEventListener('pointerup', input, true)
  removeEventListener('keydown', input, true)
  cancelAnimationFrame(frame)
  delete window.__g10Map
  return { before, after: pressedAt === null ? [] : frames.slice(pressedAt) }
})()`

const landingOf = (selector) => `(() => ({
  x: (${POINT_OF})('${selector}')[0],
  width: document.querySelector('.wz-map-bay').clientWidth,
}))()`

const has = (selector) => `!!document.querySelector('${selector}')`
const SELECTION = '.wz-map-spot[data-shown], .wz-map-business'
const CHARLO = '.wz-map-spot[data-suburb="Charlo"]'

/** A press on another suburb; Charlo's soft patch is centred on its dot. */
export const TO_CHARLO = {
  name: 'press Charlo',
  press: '.wz-key-list > li:nth-child(2) .wz-key-tag',
  done: has(`${CHARLO}[data-shown]`),
  centred: CHARLO,
}
export const TO_BUSINESS = {
  name: 'press the business entry',
  press: '.wz-key-business',
  done: has('.wz-map-business'),
  centred: '.wz-map-pin',
}
export const BY_BACK = {
  name: 'Back to the whole Bay',
  press: '.wz-map-back',
  done: `!${has(SELECTION)}`,
}
export const BY_ESCAPE = {
  name: 'Escape back to the whole Bay',
  key: 'Escape',
  done: `!${has(SELECTION)}`,
}

// Scrolls to the target first, so that does not count as the act's motion.
async function ready(page, act) {
  if (act.key) return () => page.press(act.key)
  const id = await page.pressId(act.press)
  const point = await page.pressPoint(id)
  return () => page.click(point)
}

/** One act, with what G10 records of it. */
export async function watchAct(page, act) {
  const run = await ready(page, act)
  // An act that changes nothing would pass the gate without measuring it.
  if (await page.evaluate(act.done))
    throw new Error(`${act.name} had nothing to change`)
  await page.call('armMotion')
  await run()
  const motion = await page.call('collectMotion', COLLECT_MS)
  if (!(await page.evaluate(act.done)))
    throw new Error(`${act.name} did not work`)
  return { name: act.name, ...motion }
}

const isNear = (a, b, within) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= within
const textOf = (point) => point.map((value) => Math.round(value)).join(', ')

// Where the dot came to rest, having left its start in one step.
function jumpedTo({ before, after }, name) {
  const goal = after.at(-1)
  if (!goal || isNear(goal, before, SAME_PX))
    throw new Error(`${name} did not move the map`)
  const jump = after.findIndex((point) => !isNear(point, before, SAME_PX))
  if (jump >= JUMP_FRAMES)
    throw new Error(`${name} moved the map only after ${jump} frames`)
  if (!after.slice(jump).every((point) => isNear(point, goal, SAME_PX)))
    throw new Error(
      `${name} moved the map in steps: ${textOf(before)} by ${textOf(after[jump])} to ${textOf(goal)}`,
    )
  return goal
}

async function expectCentred(page, act) {
  const { x, width } = await page.evaluate(landingOf(act.centred))
  if (Math.abs(x - width / 2) <= LANDING_PX) return
  throw new Error(
    `${act.name} landed ${act.centred} at x ${Math.round(x)} of ${width}, not in the middle`,
  )
}

// Every way back to the Bay must end at the same place.
function expectSameBay(bays, name) {
  const [first] = bays
  if (isNear(bays.at(-1), first, LANDING_PX)) return
  throw new Error(
    `${name} left the Bay view at ${textOf(bays.at(-1))}, not at ${textOf(first)}`,
  )
}

/** Presses that move the map, under reduced motion. */
export async function mapJumps(page, context, acts) {
  await context.reach({ reducedMotion: true })
  const atRest = await page.call('motionAtRest')
  const interactions = []
  const bays = []
  for (const act of acts) {
    await page.evaluate(RECORD)
    const motion = await watchAct(page, act)
    const trace = await page.evaluate(READ_TRACE)
    const goal = jumpedTo(trace, act.name)
    if (act.centred) await expectCentred(page, act)
    else {
      bays.push(goal)
      expectSameBay(bays, act.name)
    }
    interactions.push({ ...motion, from: trace.before, to: goal })
  }
  return { atRest, interactions }
}

const ACTS = [TO_CHARLO, BY_BACK, TO_BUSINESS, BY_ESCAPE]

export default {
  gate: 'G10',
  sizes: [1280, 1440, 390],
  states: ['map-suburb'],
  run: (page, context) => mapJumps(page, context, ACTS),
}
