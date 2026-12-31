// The Tab walk runs on the page at load, so it never sees the ring on the two
// links of the business note, which the map's frame could clip.
const LINKS = [
  '.wz-map-business-links > a:nth-child(1)',
  '.wz-map-business-links > a:nth-child(2)',
]
const MAX_TAB_PRESSES = 400

// Real Tab presses: a ring shown only on :focus-visible does not appear for a
// script's focus after a pointer press.
async function tabTo(page, selector) {
  const id = await page.pressId(selector)
  for (let press = 0; press < MAX_TAB_PRESSES; press++) {
    await page.press('Tab')
    if (await page.call('isActive', id)) return page.call('focusRing')
  }
  throw new Error(`Tab never focused ${selector}`)
}

export default {
  gate: 'G4',
  sizes: [1280, 1440, 390],
  states: ['map-business'],
  async run(page) {
    // Reaching the state focused the first link, which would end up in the
    // unfocused baselines.
    await page.mouseAway()
    await page.evaluate('document.activeElement?.blur()')
    await page.call('captureBaselines')
    const stops = []
    for (const selector of LINKS) stops.push(await tabTo(page, selector))
    return { stops }
  },
}
