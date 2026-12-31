// The Tab walk runs on the page at load, so it never sees the ring on the
// film's two ends with the film pulled.
const ENDS = ['.wz-film-leaf', '.wz-film-tab']
const MAX_TAB_PRESSES = 400

// Real Tab presses: a ring shown only on :focus-visible does not appear for a
// script's focus after the pointer pressed the tab.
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
  states: ['film-pulled'],
  async run(page) {
    // The press that pulled the film left its focus and hover behind, and both
    // would end up in the unfocused baselines.
    await page.mouseAway()
    await page.evaluate('document.activeElement?.blur()')
    await page.call('captureBaselines')
    const stops = []
    for (const selector of ENDS) stops.push(await tabTo(page, selector))
    return { stops }
  },
}
