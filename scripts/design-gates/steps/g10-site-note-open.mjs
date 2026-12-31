// G19 judges the scripted motion itself; G10 sees CSS motion and scrolling.
const STRIP = '.wz-site-note .wz-fold-button'
const PART = '.wz-note-part[data-part="a"]'
const COLLECT_MS = 900

const isTrue = (value) => value === 'true'
const isFalse = (value) => value === 'false'
// In order: each act leaves the note where the next one can use it. `done`
// reads the `attribute` of `on` once the act has worked.
const ACTS = [
  {
    name: 'hover part a',
    hover: PART,
    on: PART,
    attribute: 'class',
    done: (value) => value.split(' ').includes('wz-hot'),
  },
  // This one may scroll to the drawing, which G10 allows only as one jump.
  {
    name: 'hold part a',
    click: PART,
    on: PART,
    attribute: 'aria-pressed',
    done: isTrue,
  },
  {
    name: 'Escape releases part a',
    key: 'Escape',
    on: PART,
    attribute: 'aria-pressed',
    done: isFalse,
  },
  {
    name: 'Escape folds the note',
    key: 'Escape',
    on: STRIP,
    attribute: 'aria-expanded',
    done: isFalse,
  },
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
  states: ['site-note-open'],
  async run(page, context) {
    await context.reach({ reducedMotion: true })
    const atRest = await page.call('motionAtRest')
    const interactions = []
    for (const act of ACTS) interactions.push(await watch(page, act))
    return { atRest, interactions }
  },
}
