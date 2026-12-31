// G5's own runs measure the page at load, where the map has no selection.
const CONTROLS = [
  '.wz-map-open',
  '.wz-map-back',
  '.wz-key-tag[aria-pressed="true"]',
  '.wz-key-business',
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

/** The page's targets, which must include the controls the state is about. */
export async function targetsWith(page, controls) {
  await page.mouseAway()
  const targets = await targetsTopAndMiddle(page)
  const measured = new Set(targets.map((item) => item.id))
  for (const selector of controls)
    if (!measured.has(await page.pressId(selector)))
      throw new Error(`${selector} is not among the targets`)
  return { targets }
}

export default {
  gate: 'G5',
  sizes: [1280, 1440, 390],
  states: ['map-suburb'],
  run: (page) => targetsWith(page, CONTROLS),
}
