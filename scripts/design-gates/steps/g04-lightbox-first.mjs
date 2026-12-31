import { CONTROL_PARTS, requireParts } from '../lib/lightbox-parts.mjs'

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

// The focused element is read again once it rests, and focus can have moved.
async function ringOf(page, { id, selector }) {
  const stop = await page.call('focusRing')
  if (stop.id !== id)
    throw new Error(`the ring measured is not the one of ${selector}`)
  return stop
}

// Real Tab presses: a ring shown only on :focus-visible does not appear for a
// script's focus after a pointer press.
async function tabTo(page, selector) {
  const id = await page.pressId(selector)
  for (let press = 0; press < MAX_TAB_PRESSES; press++) {
    await page.press('Tab')
    if (await page.call('isActive', id)) return ringOf(page, { id, selector })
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
    await requireParts(page, {
      parts: CONTROL_PARTS,
      when: 'before the Tab walk',
    })
    await page.call('captureBaselines')
    const stops = []
    for (const selector of CONTROLS) stops.push(await tabTo(page, selector))
    return { stops }
  },
}
