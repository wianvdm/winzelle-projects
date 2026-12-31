// The Tab walk runs on the page at load, so it never enters the open lightbox:
// its five controls get their rings measured here, on the wash and the print.
const CONTROLS = [
  '#wz-lightbox .wz-lb-close',
  '#wz-lightbox .wz-lb-prev',
  '#wz-lightbox .wz-lb-caption a.wz-whatsapp',
  '#wz-lightbox .wz-lb-caption a.wz-fb-link',
  '#wz-lightbox .wz-lb-next',
]
// The dialog traps Tab, so a few rounds of its five controls are enough.
const MAX_TAB_PRESSES = 20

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
  states: ['lightbox-first'],
  async run(page) {
    // Opening the photo focused Close, and the press that opened it left a
    // hover behind; both would end up in the unfocused baselines.
    await page.mouseAway()
    await page.evaluate('document.activeElement?.blur()')
    const open = await page.evaluate(
      `!!document.querySelector('#wz-lightbox[open]')`,
    )
    if (!open) throw new Error('the lightbox closed before the Tab walk')
    await page.call('captureBaselines')
    const stops = []
    for (const selector of CONTROLS) stops.push(await tabTo(page, selector))
    return { stops }
  },
}
