import { CONTROL_PARTS, requireParts } from '../lib/lightbox-parts.mjs'

// The built-in lightbox runs name no controls; this one is in the state at all
// three sizes and stops when one of the dialog's five is not measured.
const CONTROLS = [
  '#wz-lightbox .wz-lb-close',
  '#wz-lightbox .wz-lb-prev',
  '#wz-lightbox .wz-lb-caption a.wz-whatsapp',
  '#wz-lightbox .wz-lb-caption a.wz-fb-link',
  '#wz-lightbox .wz-lb-next',
]
// Hidden ones too: G4 measures the five above and would not know of another.
const COUNT_CONTROLS = `document.querySelectorAll('#wz-lightbox :is(a[href], button, input, select, textarea, summary, [tabindex], [role=button], [role=link])').length`

export default {
  gate: 'G5',
  sizes: [1280, 1440, 390],
  states: ['lightbox-first'],
  async run(page) {
    await page.mouseAway()
    await requireParts(page, { parts: CONTROL_PARTS, when: 'at G5' })
    const count = await page.evaluate(COUNT_CONTROLS)
    if (count !== CONTROLS.length)
      throw new Error(
        `the lightbox holds ${count} controls, not ${CONTROLS.length}`,
      )
    const targets = await page.call('targets', { root: 'dialog[open]' })
    const measured = new Set(targets.map((item) => item.id))
    for (const selector of CONTROLS)
      if (!measured.has(await page.pressId(selector)))
        throw new Error(`${selector} is not among the targets`)
    return { targets }
  },
}
