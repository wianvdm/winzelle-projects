// The three ways a chosen slip changes: dropped, swapped for another slip
// (which reveals the sheet) and taken over by a tile.
const slipOf = (symptom) => `.wz-symptom-slip[data-symptom="${symptom}"]`
const COLLECT_MS = 900
// In order, from Water coming in? chosen. `slips` and `tiles` are what is
// pressed afterwards.
const ACTS = [
  {
    name: 'press the chosen slip',
    target: slipOf('water'),
    slips: [],
    tiles: ['damp'],
  },
  {
    name: 'press another slip',
    target: slipOf('crack'),
    slips: ['crack'],
    tiles: ['cracks'],
  },
  {
    name: 'press the Paving tile',
    target: '.wz-tile[data-kind="paving"]',
    slips: [],
    tiles: ['paving'],
  },
]

const PRESSED = `(() => {
  const pressed = (selector, key) =>
    [...document.querySelectorAll(selector + '[aria-pressed="true"]')].map(
      (element) => element.dataset[key],
    )
  return {
    slips: pressed('.wz-symptom-slip', 'symptom'),
    tiles: pressed('.wz-tile', 'kind'),
  }
})()`

async function watch(page, act) {
  // Scrolls to the target first, so that does not count as the act's motion.
  const point = await page.pressPoint(await page.pressId(act.target))
  await page.call('armMotion')
  await page.click(point)
  const motion = await page.call('collectMotion', COLLECT_MS)
  // An act that changed nothing would pass the gate without measuring it.
  const pressed = await page.evaluate(PRESSED)
  const expected = { slips: act.slips, tiles: act.tiles }
  if (JSON.stringify(pressed) !== JSON.stringify(expected))
    throw new Error(
      `${act.name} left ${JSON.stringify(pressed)} pressed, expected ${JSON.stringify(expected)}`,
    )
  return { name: act.name, ...motion }
}

export default {
  gate: 'G10',
  sizes: [1280, 1440, 390],
  states: ['slip-chosen'],
  async run(page, context) {
    await context.reach({ reducedMotion: true })
    const atRest = await page.call('motionAtRest')
    const interactions = []
    for (const act of ACTS) interactions.push(await watch(page, act))
    return { atRest, interactions }
  },
}
