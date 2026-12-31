// G5's own runs measure the page at load; a chosen slip adds a new look and a
// longer status line. #139 also asks 44px of every slip, above G5's own floor.
const SYMPTOMS = ['water', 'crack', 'paving', 'paint', 'other']
const SLIP_MIN_HEIGHT_PX = 44

const slipOf = (symptom) => `.wz-symptom-slip[data-symptom="${symptom}"]`
// The layout height, which a slip's tilt does not inflate.
const heightOf = (symptom) =>
  `document.querySelector('${slipOf(symptom)}').offsetHeight`

// Top and mid-page, as the built-in runs, so the sticky bar counts.
async function targetsTopAndMiddle(page) {
  await page.call('scrollToY', 0, 1200)
  const top = await page.call('targets')
  const { scrollHeight } = await page.call('pageSize')
  await page.call('scrollToY', Math.round(scrollHeight / 2), 1200)
  const middle = await page.call('targets')
  const byId = new Map(top.map((item) => [item.id, item]))
  for (const item of middle) if (!byId.has(item.id)) byId.set(item.id, item)
  return [...byId.values()]
}

async function checkSlip(page, symptom, measured) {
  if (!measured.has(await page.pressId(slipOf(symptom))))
    throw new Error(`${slipOf(symptom)} is not among the targets`)
  const height = await page.evaluate(heightOf(symptom))
  if (height < SLIP_MIN_HEIGHT_PX)
    throw new Error(
      `${slipOf(symptom)} is ${height}px tall, under ${SLIP_MIN_HEIGHT_PX}px`,
    )
}

export default {
  gate: 'G5',
  sizes: [1280, 1440, 390],
  states: ['slip-chosen'],
  async run(page) {
    await page.mouseAway()
    const targets = await targetsTopAndMiddle(page)
    const measured = new Set(targets.map((item) => item.id))
    for (const symptom of SYMPTOMS) await checkSlip(page, symptom, measured)
    return { targets }
  },
}
