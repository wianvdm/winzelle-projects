// The verdict counts movers and never names them, so this step proves that the
// right thing moved and that it shows. A press that chooses a slip lands the
// new drawing; the press that drops it moves nothing. The words around them may
// reflow at once, which the sampler reports as the page or the tray moving, or
// as the sheet's head column widening, so what those movers can hide is
// measured before and after.
const SLIP = '.wz-symptom-slip[data-symptom="water"]'
const PRESS_SLIP = { press: SLIP }
const SAMPLE = { ms: 800 }
const LANDING = 'div.wz-panel-drawing.wz-landing'
// The properties the landing may change. Anything else that moves, by element
// or by property, is a second thing.
const LANDING_MAY = ['transform', 'opacity', 'box']
// What may reflow in one instant frame, when its height changes, by the last
// step of its path; the value finds it among the measured boxes.
const REFLOWING = {
  html: 'html',
  '#wz-what': '#wz-what',
  'div.wz-tray': '.wz-tray',
}
// How far each part may move in page coordinates: not at all, its height by the
// status line's own change, or down by that change. An html frame could also
// hide a sideways or resizing move further on, so x and width never change
// there either: the sheet keeps its top beside the tiles and follows the status
// line when stacked under them, and what comes after may shift vertically as
// the sheet and Our work change height.
const PARTS = [
  { selector: '.wz-opening', moves: 'nothing' },
  // Above the tray: it keeps its box whatever its job row and carbon copy say.
  // Hidden or doubled it would count as unmoved, so it has to be one shown box.
  { selector: '.wz-docket', moves: 'nothing', alone: true },
  { selector: '#wz-what-title', moves: 'nothing' },
  { selector: '.wz-tray-how', moves: 'nothing' },
  { selector: '.wz-symptom-lead:not(.wz-tiles-lead)', moves: 'nothing' },
  { selector: '.wz-symptom-slip', moves: 'nothing' },
  { selector: '.wz-symptom-status', moves: 'height' },
  { selector: '.wz-tray', moves: 'height' },
  { selector: '.wz-tiles-lead', moves: 'down' },
  { selector: '.wz-tile', moves: 'down' },
  { selector: '#wz-panel', moves: 'sheet' },
  { selector: '.wz-unsure', moves: 'vertically' },
  { selector: '#wz-sticky', moves: 'vertically' },
  { selector: '#wz-work', moves: 'vertically' },
  { selector: '#wz-story', moves: 'vertically' },
  { selector: '#wz-contact', moves: 'vertically' },
  { selector: '.wz-ft', moves: 'vertically' },
]
const STATUS = '.wz-symptom-status'
const STILL_PX = 0.5

// The sheet's head column holds the trade's words and, on a computer, the
// WhatsApp action with its helper note.
const COMPUTER_SIZES = [1280, 1440]
const COLUMN = '.wz-panel-head > div'
// The column is a bare div, so only the whole tail of a mover's path names it.
const COLUMN_PATH = / > div\.wz-panel-head(:nth-of-type\(\d+\))? > div$/
const EXAMPLE = '.wz-panel-example'
const NAME = '.wz-panel-name'
const LINE = '.wz-panel-line'
const WHATSAPP = '#wz-panel-wa'
const NOTE = '.wz-panel-ask-note'
const ON_EVERY_SIZE = [COLUMN, NAME, LINE, WHATSAPP]
const UNWIDENED = { x: 0, y: 0, h: 0 }

const MEASURED = [
  ...PARTS.map((part) => part.selector),
  ...Object.values(REFLOWING),
  ...ON_EVERY_SIZE,
  EXAMPLE,
  NOTE,
]
const MEASURED_LIST = MEASURED.map((selector) => `'${selector}'`).join()
const BOXES = `(() => Object.fromEntries([${MEASURED_LIST}].map(
  (selector) => [selector, [...document.querySelectorAll(selector)].map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    const shown = window.__probe.shared.isShown(element)
    const text = element.matches('${NOTE}') ? element.textContent : null
    return { x: left + scrollX, y: top + scrollY, w: width, h: height, shown, text }
  })],
)))()`
const CHOICE = `(() => ({
  pressed: document.querySelector('${SLIP}')?.getAttribute('aria-pressed'),
  shown: document.querySelector('.wz-tile[data-wz-shown]')?.dataset.kind,
}))()`

const AT_LOAD = { pressed: 'false', shown: 'paving' }
const CHOSEN = { pressed: 'true', shown: 'damp' }
const DROPPED = { pressed: 'false', shown: 'damp' }

// What a press does to the head. `examples` counts the example line before and
// after, which shows only while nothing is picked. `holds` is what may not
// change on a computer: choosing changes the trade, so the words under the
// example line move up and may wrap anew; dropping moves nothing.
const CHOOSING = {
  examples: [1, 0],
  holds: {
    [COLUMN]: { x: 0, y: 0 },
    [NAME]: { x: 0 },
    [LINE]: { x: 0 },
    [WHATSAPP]: { x: 0, w: 0, h: 0 },
  },
}
const DROPPING = {
  examples: [0, 0],
  holds: {
    [COLUMN]: UNWIDENED,
    [NAME]: UNWIDENED,
    [LINE]: UNWIDENED,
    [WHATSAPP]: { x: 0, y: 0, w: 0, h: 0 },
  },
}

const CHOOSE = {
  ...CHOOSING,
  when: 'after the press',
  choice: CHOSEN,
  lands: true,
}
const DROP = {
  ...DROPPING,
  when: 'after the second press',
  choice: DROPPED,
  lands: false,
}
const REDUCED_CHOOSE = {
  ...CHOOSING,
  when: 'after the press under reduced motion',
  choice: CHOSEN,
  lands: false,
}
const REDUCED_DROP = {
  ...DROPPING,
  when: 'after the second press under reduced motion',
  choice: DROPPED,
  lands: false,
}

// The keyframes in trades.css, as Chrome prints them, run once and forwards. A
// start event alone proves none of that shows.
const DRAWING = '#wz-panel .wz-panel-drawing'
const ANIMATION = 'wz-land'
const DURATION = '0.22s'
const RUN = {
  frames: ['translate(-16px, -4px) at 0.25', 'none at 1'],
  direction: 'normal',
  delay: 0,
  iterations: 1,
}
const FROM = { x: -16, y: -4, opacity: 0.25 }
const TO = { x: 0, y: 0, opacity: 1 }
const SIDES = Object.keys(TO)
const MAX_ATTEMPTS = 3
// Every animation that starts on the sheet, and the drawing's pose in every
// frame: a stronger style rule or a second animation can override keyframes
// that read right.
const LISTEN = `(() => {
  const record = { starts: [], steps: [] }
  record.listener = ({ animationName, target }) => {
    if (!target.closest('#wz-panel')) return
    const effect = target
      .getAnimations()
      .find((animation) => animation.animationName === animationName)?.effect
    record.starts.push({
      name: animationName,
      onDrawing: target.matches('${DRAWING}'),
      duration: getComputedStyle(target).animationDuration,
      run: effect && {
        frames: effect.getKeyframes().map((frame) => frame.transform + ' at ' + frame.opacity),
        direction: effect.getTiming().direction,
        delay: effect.getTiming().delay,
        iterations: effect.getTiming().iterations,
      },
    })
  }
  const trace = () => {
    const drawing = document.querySelector('#wz-panel .wz-landing')
    if (drawing) {
      const { transform, opacity } = getComputedStyle(drawing)
      const box = drawing.getBoundingClientRect()
      record.steps.push({
        transform,
        opacity: Number(opacity),
        shown: window.__probe.shared.isShown(drawing),
        inView: box.bottom > 0 && box.right > 0 &&
          box.top < innerHeight && box.left < innerWidth,
      })
    }
    record.frame = requestAnimationFrame(trace)
  }
  document.addEventListener('animationstart', record.listener, true)
  trace()
  window.__g19Slips = record
})()`
const READ_RECORD = `(() => {
  const { starts, steps, listener, frame } = window.__g19Slips
  document.removeEventListener('animationstart', listener, true)
  cancelAnimationFrame(frame)
  delete window.__g19Slips
  return { starts, steps }
})()`

// A mover's selector is the path to it, ending in the element itself.
const nameOf = (selector) =>
  selector
    .split(' > ')
    .at(-1)
    .replace(/:nth-of-type\(\d+\)$/, '')

async function expectChoice(page, expected, when) {
  const choice = await page.evaluate(CHOICE)
  if (choice.pressed === expected.pressed && choice.shown === expected.shown)
    return
  throw new Error(
    `G19 ${when}: the water slip's aria-pressed is ${choice.pressed} and the sheet shows ${choice.shown}, expected ${expected.pressed} and ${expected.shown}`,
  )
}

async function rest(page) {
  const { rest: atRest, moving } = await page.call('motion.waitForRest')
  if (atRest) return
  throw new Error(`G19: the page did not come to rest: ${moving.join(', ')}`)
}

// The pointer's arrival lifts the slip by its hover rule, which is not the
// press: it gets there and the page rests before anything is measured.
async function hoverSlip(page) {
  const { x, y } = await page.pressPoint(await page.pressId(SLIP))
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await rest(page)
}

const heightOf = (boxes, selector) => boxes[selector][0].h

const isReflow = (mover) => nameOf(mover.selector) in REFLOWING

const isColumn = (mover) => COLUMN_PATH.test(mover.selector)

function mayChange(mover, { lands, widens }) {
  if (isReflow(mover) || (widens && isColumn(mover))) return ['box']
  return lands && nameOf(mover.selector) === LANDING ? LANDING_MAY : []
}

function moverProblems(sample, allowed) {
  const strays = sample.frames
    .flatMap((frame) => frame.movers)
    .flatMap((mover) =>
      mover.changed
        .filter((property) => !mayChange(mover, allowed).includes(property))
        .map((property) => `${mover.selector} moved its ${property}`),
    )
  return [...new Set(strays)]
}

function reflowProblems(sample, { before, after }) {
  const frames = sample.frames.filter((frame) =>
    frame.movers.some((mover) => isReflow(mover) || isColumn(mover)),
  )
  const problems = frames
    .flatMap((frame) => frame.movers)
    .filter(isReflow)
    .filter((mover) => {
      const measured = REFLOWING[nameOf(mover.selector)]
      const grew = heightOf(after, measured) - heightOf(before, measured)
      return Math.abs(grew) <= STILL_PX
    })
    .map((mover) => `${mover.selector} moved`)
  if (frames.length > 1)
    problems.push(`the layout changed in ${frames.length} frames, not one`)
  return problems
}

// On one column the sheet starts where the tray ends.
function isStacked(boxes) {
  const [tray] = boxes['.wz-tray']
  return boxes['#wz-panel'][0].y >= tray.y + tray.h - STILL_PX
}

// The change each side of a part's box must show. A side left out is free.
function shiftOf(part, { grown, stacked }) {
  if (part.moves === 'vertically') return { x: 0, w: 0 }
  if (part.moves === 'sheet') return { x: 0, w: 0, y: stacked ? grown : 0 }
  return {
    x: 0,
    y: part.moves === 'down' ? grown : 0,
    w: 0,
    h: part.moves === 'height' ? grown : 0,
  }
}

function isAt(box, was, shift) {
  return Object.entries(shift).every(
    ([side, by]) => Math.abs(box[side] - was[side] - by) <= STILL_PX,
  )
}

const isOneShownBox = (boxes) =>
  boxes.length === 1 && boxes[0].shown && boxes[0].w > 0 && boxes[0].h > 0

function placeProblems({ before, after }) {
  const change = {
    grown: heightOf(after, STATUS) - heightOf(before, STATUS),
    stacked: isStacked(before),
  }
  return PARTS.flatMap((part) => {
    const was = before[part.selector]
    const now = after[part.selector]
    // A renamed class must not switch its check off.
    if (!was.length || was.length !== now.length)
      return [`${part.selector} is not on the page as before`]
    if (part.alone && !(isOneShownBox(was) && isOneShownBox(now)))
      return [`${part.selector} is not one shown box`]
    const shift = shiftOf(part, change)
    const astray = now.filter((box, index) => !isAt(box, was[index], shift))
    return astray.length ? [`${part.selector} changed place or size`] : []
  })
}

// The column is as wide as its longest line, so it may widen or narrow when the
// helper note says something else.
function isReworded({ before, after }) {
  const measured = [NOTE, COLUMN].every(
    (selector) =>
      isOneShownBox(before[selector]) && isOneShownBox(after[selector]),
  )
  if (!measured) return false
  return (
    before[NOTE][0].text !== after[NOTE][0].text &&
    isAt(after[COLUMN][0], before[COLUMN][0], UNWIDENED)
  )
}

const hasExamples = (boxes, count) =>
  count ? isOneShownBox(boxes) : boxes.length === 0

function headProblems(boxes, press, isComputer) {
  const { before, after } = boxes
  const shownAlways = isComputer ? [...ON_EVERY_SIZE, NOTE] : ON_EVERY_SIZE
  const problems = shownAlways
    .filter(
      (selector) =>
        !isOneShownBox(before[selector]) || !isOneShownBox(after[selector]),
    )
    .map((selector) => `${selector} is not one shown box`)
  const [atFirst, atLast] = press.examples
  if (
    !hasExamples(before[EXAMPLE], atFirst) ||
    !hasExamples(after[EXAMPLE], atLast)
  )
    problems.push(`${EXAMPLE} is not shown only while nothing is picked`)
  // On one column the head moves with the sheet, which PARTS follows.
  if (problems.length || !isComputer) return problems
  return Object.entries(press.holds)
    .filter(
      ([selector, held]) =>
        !isAt(after[selector][0], before[selector][0], held),
    )
    .map(([selector]) => `${selector} changed place or size`)
}

async function pressSlip(page, context, press) {
  await hoverSlip(page)
  const before = await page.evaluate(BOXES)
  await page.evaluate(LISTEN)
  const sample = await context.sampleMotion(PRESS_SLIP, SAMPLE)
  await rest(page)
  const record = await page.evaluate(READ_RECORD)
  const boxes = { before, after: await page.evaluate(BOXES) }
  await expectChoice(page, press.choice, press.when)
  const isComputer = COMPUTER_SIZES.includes(context.size)
  const widens = isComputer && isReworded(boxes)
  const problems = [
    ...moverProblems(sample, { lands: press.lands, widens }),
    ...reflowProblems(sample, boxes),
    ...placeProblems(boxes),
    ...headProblems(boxes, press, isComputer),
  ]
  if (problems.length)
    throw new Error(`G19 ${press.when}: ${problems.join('; ')}`)
  return { sample, ...record }
}

// A press that lands nothing: no animation may start on the sheet.
async function pressStill(page, context, press) {
  const { sample, starts } = await pressSlip(page, context, press)
  if (starts.length)
    throw new Error(
      `G19 ${press.when}: ${starts.map((start) => start.name).join(', ')} started on the sheet`,
    )
  return sample
}

const runText = ({ frames, direction, delay, iterations }) =>
  `${frames.join(' to ')}, ${direction}, delay ${delay}, iterations ${iterations}`

const startText = ({ name, onDrawing, duration }) =>
  `${name} on ${onDrawing ? 'the drawing' : 'something else'} for ${duration}`

// An animation already gone at its start event has no run to read; sawLanding
// then counts the attempt as one that saw nothing.
function expectStarted(starts) {
  const wanted = startText({
    name: ANIMATION,
    onDrawing: true,
    duration: DURATION,
  })
  const seen = starts.map(startText).join(', ') || 'none'
  if (seen !== wanted)
    throw new Error(
      `G19 ${CHOOSE.when}: expected one start, ${wanted}, saw ${seen}`,
    )
  const [{ run }] = starts
  if (run && runText(run) !== runText(RUN))
    throw new Error(
      `G19 ${CHOOSE.when}: ${ANIMATION} runs ${runText(run)}; expected ${runText(RUN)}`,
    )
}

// NaN for any transform but a plain shift.
function poseOf({ transform, opacity }) {
  if (transform === 'none') return { x: 0, y: 0, opacity }
  const shift = /^matrix\(1, 0, 0, 1, ([\d.e+-]+), ([\d.e+-]+)\)$/.exec(
    transform,
  )
  return { x: Number(shift?.[1] ?? NaN), y: Number(shift?.[2] ?? NaN), opacity }
}

const isPartway = (pose) =>
  SIDES.some((side) => pose[side] > FROM[side] && pose[side] < TO[side])

function expectOnlyTowardsRest(steps) {
  const poses = steps.map(poseOf)
  const astray = poses.some((pose, index) => {
    const last = poses[index - 1] ?? FROM
    return !SIDES.every(
      (side) => pose[side] >= last[side] && pose[side] <= TO[side],
    )
  })
  const end = poses.at(-1)
  if (!astray && end && SIDES.every((side) => end[side] === TO[side])) return
  const path = steps.map((step) => `${step.transform} at ${step.opacity}`)
  throw new Error(
    `G19 ${CHOOSE.when}: the drawing does not go only towards rest and end there: ${path.join(', ') || 'never traced'}`,
  )
}

// Where the press scrolls the page, as on one column, the scroll is still
// carrying the sheet in while the drawing lands, so there the drawing has to be
// in the window once the page rests.
function expectInWindow(sample, steps) {
  const moving = steps.filter((step) => isPartway(poseOf(step)))
  const watched = sample.documentScroll.length ? steps.slice(-1) : moving
  if (
    moving.every((step) => step.shown) &&
    watched.every((step) => step.inView)
  )
    return
  throw new Error(
    `G19 ${CHOOSE.when}: the landing drawing is hidden or outside the window`,
  )
}

const hasLandingMoved = (sample) =>
  sample.frames
    .flatMap((frame) => frame.movers)
    .some(
      (mover) =>
        nameOf(mover.selector) === LANDING &&
        mover.changed.includes('transform'),
    )

// False only where nothing is wrong and yet no frame caught the landing.
function sawLanding({ sample, starts, steps }) {
  expectStarted(starts)
  expectOnlyTowardsRest(steps)
  expectInWindow(sample, steps)
  return (
    Boolean(starts[0].run) &&
    hasLandingMoved(sample) &&
    steps.map(poseOf).some(isPartway)
  )
}

// The landing counts from the press, so a first frame slower than it hides a
// right one, as a loaded computer shows. Only that earns a fresh page; a fault
// throws at once.
async function watchLanding(page, context) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    if (attempt > 1) await context.reach({ reducedMotion: false })
    await expectChoice(page, AT_LOAD, 'before the press')
    const opening = await pressSlip(page, context, CHOOSE)
    if (sawLanding(opening)) return opening.sample
  }
  throw new Error(
    `G19 ${CHOOSE.when}: the landing was not seen in ${MAX_ATTEMPTS} attempts: ${ANIMATION} started, but no frame caught the drawing partway`,
  )
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const chosen = await watchLanding(page, context)
    const dropped = await pressStill(page, context, DROP)
    // Reaching the state loads the page again, so no slip is chosen again.
    await context.reach({ reducedMotion: true })
    await expectChoice(page, AT_LOAD, 'before the press under reduced motion')
    const reduced = await pressStill(page, context, REDUCED_CHOOSE)
    const reducedDrop = await pressStill(page, context, REDUCED_DROP)
    return [
      { name: 'slips', sample: chosen },
      { name: 'slips drop', sample: dropped },
      { name: 'slips reduced', sample: reduced },
      { name: 'slips drop reduced', sample: reducedDrop },
    ]
  },
}
