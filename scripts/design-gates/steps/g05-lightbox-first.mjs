// The built-in lightbox runs name no controls; this one is in the state at all
// three sizes and stops when one of the dialog's five is not measured.
const CONTROLS = [
  '#wz-lightbox .wz-lb-close',
  '#wz-lightbox .wz-lb-prev',
  '#wz-lightbox .wz-lb-caption a.wz-whatsapp',
  '#wz-lightbox .wz-lb-caption a.wz-fb-link',
  '#wz-lightbox .wz-lb-next',
]

export default {
  gate: 'G5',
  sizes: [1280, 1440, 390],
  states: ['lightbox-first'],
  async run(page) {
    await page.mouseAway()
    const targets = await page.call('targets', { root: 'dialog[open]' })
    const measured = new Set(targets.map((item) => item.id))
    for (const selector of CONTROLS)
      if (!measured.has(await page.pressId(selector)))
        throw new Error(`${selector} is not among the targets`)
    return { targets }
  },
}
