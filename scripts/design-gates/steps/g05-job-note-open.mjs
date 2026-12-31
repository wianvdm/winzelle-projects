// G5's own runs measure the page at load, where the note is folded.
const CONTROLS = [
  '.wz-job-note .wz-fold-button',
  ...[1, 2, 3, 4].map((step) => `.wz-step[data-step="${step}"] .wz-step-hold`),
  '.wz-step-phone',
]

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

export default {
  gate: 'G5',
  sizes: [1280, 1440, 390],
  states: ['job-note-open'],
  async run(page) {
    await page.mouseAway()
    const targets = await targetsTopAndMiddle(page)
    const measured = new Set(targets.map((item) => item.id))
    for (const selector of CONTROLS)
      if (!measured.has(await page.pressId(selector)))
        throw new Error(`${selector} is not among the targets`)
    return { targets }
  },
}
