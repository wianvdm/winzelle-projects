// The verdict counts movers and never names them, so this step proves that the
// right thing moved. A press that chooses a slip lands the new drawing; the
// press that drops it moves nothing. The words around them may reflow at once,
// which the sampler reports as the page or the tray moving, so what those
// movers can hide is measured before and after.
const SLIP = '.wz-symptom-slip[data-symptom="water"]'
const PRESS_SLIP = { press: SLIP }
const SAMPLE = { ms: 800 }
const LANDING = 'div.wz-panel-drawing.wz-landing'
// What may move in one instant frame, when its height changes, by the last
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

const MEASURED = [
  ...PARTS.map((part) => part.selector),
  ...Object.values(REFLOWING),
]
const BOXES = `(() => Object.fromEntries(${JSON.stringify(MEASURED)}.map(
  (selector) => [selector, [...document.querySelectorAll(selector)].map((element) => {
    const { left, top, width, height } = element.getBoundingClientRect()
    return { x: left + scrollX, y: top + scrollY, w: width, h: height }
  })],
)))()`
const CHOICE = `(() => ({
  pressed: document.querySelector('${SLIP}')?.getAttribute('aria-pressed'),
  shown: document.querySelector('.wz-tile[data-wz-shown]')?.dataset.kind,
}))()`

const AT_LOAD = { pressed: 'false', shown: 'paving' }
const CHOSEN = { pressed: 'true', shown: 'damp' }
const DROPPED = { pressed: 'false', shown: 'damp' }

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

function reflowProblems(sample, { before, after }) {
  const frames = sample.frames.filter((frame) =>
    frame.movers.some((mover) => nameOf(mover.selector) in REFLOWING),
  )
  const problems = frames
    .flatMap((frame) => frame.movers)
    .filter((mover) => nameOf(mover.selector) in REFLOWING)
    .filter((mover) => {
      const measured = REFLOWING[nameOf(mover.selector)]
      const grew = heightOf(after, measured) - heightOf(before, measured)
      const onlyBox = mover.changed.join() === 'box'
      return !onlyBox || Math.abs(grew) <= STILL_PX
    })
    .map((mover) => `${mover.selector} moved`)
  if (frames.length > 1)
    problems.push(`the layout changed in ${frames.length} frames, not one`)
  return problems
}

function moverProblems(sample, lands) {
  const movers = sample.frames.flatMap((frame) => frame.movers)
  const others = movers.filter((mover) => {
    const name = nameOf(mover.selector)
    if (name in REFLOWING) return false
    return !(lands && name === LANDING)
  })
  const problems = [...new Set(others.map((mover) => mover.selector))].map(
    (selector) => `${selector} moved`,
  )
  const landed = movers.some(
    (mover) =>
      nameOf(mover.selector) === LANDING && mover.changed.includes('transform'),
  )
  if (lands && !landed) problems.push(`the drawing (${LANDING}) did not land`)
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
    const shift = shiftOf(part, change)
    const astray = now.filter((box, index) => !isAt(box, was[index], shift))
    return astray.length ? [`${part.selector} changed place or size`] : []
  })
}

async function pressSlip(page, context, press) {
  await hoverSlip(page)
  const before = await page.evaluate(BOXES)
  const sample = await context.sampleMotion(PRESS_SLIP, SAMPLE)
  await rest(page)
  const boxes = { before, after: await page.evaluate(BOXES) }
  await expectChoice(page, press.choice, press.when)
  const problems = [
    ...moverProblems(sample, press.lands),
    ...reflowProblems(sample, boxes),
    ...placeProblems(boxes),
  ]
  if (problems.length)
    throw new Error(`G19 ${press.when}: ${problems.join('; ')}`)
  return { name: press.name, sample }
}

async function pressTwice(page, context, mode) {
  await expectChoice(page, AT_LOAD, `before the press${mode.when}`)
  const choose = await pressSlip(page, context, {
    name: `slips${mode.name}`,
    when: `after the press${mode.when}`,
    choice: CHOSEN,
    lands: mode.animated,
  })
  const drop = await pressSlip(page, context, {
    name: `slips drop${mode.name}`,
    when: `after the second press${mode.when}`,
    choice: DROPPED,
    lands: false,
  })
  return [choose, drop]
}

const MOTION = { name: '', when: '', animated: true }
const REDUCED = {
  name: ' reduced',
  when: ' under reduced motion',
  animated: false,
}

export default {
  gate: 'G19',
  sizes: [1280, 1440, 390],
  states: ['load'],
  async run(page, context) {
    const moving = await pressTwice(page, context, MOTION)
    // Reaching the state loads the page again, so no slip is chosen again.
    await context.reach({ reducedMotion: true })
    const reduced = await pressTwice(page, context, REDUCED)
    return [...moving, ...reduced]
  },
}
