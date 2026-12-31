// G19 judges the scripted motion itself; G10 sees CSS motion and scrolling.
const STRIP = '.wz-job-note .wz-fold-button'
const FIRST_STEP = '.wz-step[data-step="1"]'
const SECOND_HOLD = '.wz-step[data-step="2"] .wz-step-hold'
const COLLECT_MS = 900

const isTrue = (value) => value === 'true'
const isFalse = (value) => value === 'false'
// In order: each act leaves the note where the next one can use it. `done`
// reads the `attribute` of `on` once the act has worked.
const ACTS = [
  {
    name: 'hover step 1',
    hover: `${FIRST_STEP} .wz-step-leaf`,
    on: FIRST_STEP,
    attribute: 'data-hot',
    done: (value) => value !== null,
  },
  {
    name: 'hold step 2',
    click: SECOND_HOLD,
    on: SECOND_HOLD,
    attribute: 'aria-pressed',
    done: isTrue,
  },
  {
    name: 'Escape releases step 2',
    key: 'Escape',
    on: SECOND_HOLD,
    attribute: 'aria-pressed',
    done: isFalse,
  },
  {
    name: 'fold the note',
    click: STRIP,
    on: STRIP,
    attribute: 'aria-expanded',
    done: isFalse,
  },
  // On a computer this one scrolls too, which G10 allows only as one jump.
  {
    name: 'open the note',
    click: STRIP,
    on: STRIP,
    attribute: 'aria-expanded',
    done: isTrue,
  },
]

// Scrolls to the target first, so that does not count as the act's motion.
async function ready(page, act) {
  if (act.key) return () => page.press(act.key)
  const id = await page.pressId(act.hover || act.click)
  const { x, y } = await page.pressPoint(id)
  if (act.click) return () => page.click({ x, y })
  return () =>
    page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
}

async function hasWorked(page, act) {
  const value = await page.evaluate(
    `document.querySelector(${JSON.stringify(act.on)}).getAttribute(${JSON.stringify(act.attribute)})`,
  )
  return act.done(value)
}

async function watch(page, act) {
  const run = await ready(page, act)
  // An act that changes nothing would pass the gate without measuring it.
  if (await hasWorked(page, act))
    throw new Error(`${act.name} had nothing to change`)
  await page.call('armMotion')
  await run()
  const motion = await page.call('collectMotion', COLLECT_MS)
  if (!(await hasWorked(page, act))) throw new Error(`${act.name} did not work`)
  return { name: act.name, ...motion }
}

export default {
  gate: 'G10',
  sizes: [1280, 1440, 390],
  states: ['job-note-open'],
  async run(page, context) {
    await context.reach({ reducedMotion: true })
    const atRest = await page.call('motionAtRest')
    const interactions = []
    for (const act of ACTS) interactions.push(await watch(page, act))
    return { atRest, interactions }
  },
}
