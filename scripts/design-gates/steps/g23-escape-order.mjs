const STEP = '.wz-step[data-step="2"] .wz-step-hold'
const STRIP = '.wz-job-note .wz-fold-button'

const READ = `(() => {
  const step = document.querySelector(${JSON.stringify(STEP)})
  const strip = document.querySelector(${JSON.stringify(STRIP)})
  return {
    pressed: step?.getAttribute('aria-pressed') === 'true',
    noteOpen: strip?.getAttribute('aria-expanded') === 'true',
    focusOnStep: Boolean(step) && document.activeElement === step,
  }
})()`

export default {
  gate: 'G23',
  sizes: [1280, 1440, 390],
  states: ['job-note-open'],
  run: async (page, context) => {
    const found = await page.evaluate(
      `Boolean(document.querySelector(${JSON.stringify(STEP)}))`,
    )
    if (!found) return { found }
    await context.press(STEP)
    const held = (await page.evaluate(READ)).pressed
    await context.key('Escape')
    return { found, held, afterEscape: await page.evaluate(READ) }
  },
}
