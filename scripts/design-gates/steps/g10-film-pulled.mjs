// G19 judges the scripted slide itself; G10 sees CSS motion and scrolling.
const LEAF = '.wz-film-leaf'
const TAB = '.wz-film-tab'
const COLLECT_MS = 900
// In order: each act leaves the film where the next one can move it. `pulled`
// is the tab's aria-pressed afterwards.
const ACTS = [
  { name: 'press The problem', end: LEAF, pulled: 'false' },
  { name: 'press the Fixed tab', end: TAB, pulled: 'true' },
  {
    name: 'ArrowRight on the tab',
    end: TAB,
    key: 'ArrowRight',
    pulled: 'false',
  },
  { name: 'ArrowLeft on the tab', end: TAB, key: 'ArrowLeft', pulled: 'true' },
]

// Scrolls to or focuses the end first, so neither counts as the act's motion.
async function ready(page, act) {
  const id = await page.pressId(act.end)
  if (!act.key) {
    const point = await page.pressPoint(id)
    return () => page.click(point)
  }
  if (!(await page.call('focusById', id)))
    throw new Error(`${act.end} cannot be focused`)
  return () => page.press(act.key)
}

async function watch(page, act) {
  const run = await ready(page, act)
  await page.call('armMotion')
  await run()
  const motion = await page.call('collectMotion', COLLECT_MS)
  // An act that moved nothing would pass the gate without measuring it.
  const tab = await page.pressId(TAB)
  if ((await page.call('pressedState', tab)) !== act.pulled)
    throw new Error(`${act.name} did not move the film`)
  return { name: act.name, ...motion }
}

export default {
  gate: 'G10',
  sizes: [1280, 1440, 390],
  states: ['film-pulled'],
  async run(page, context) {
    await context.reach({ reducedMotion: true })
    const atRest = await page.call('motionAtRest')
    const interactions = []
    for (const act of ACTS) interactions.push(await watch(page, act))
    return { atRest, interactions }
  },
}
