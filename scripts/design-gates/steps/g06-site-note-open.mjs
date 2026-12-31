// The probe's reflow phase measures the page at load. A state is reached at
// three sizes only, so each one also takes the window to a neighbouring reflow
// width with the note still open.
import { reflowViewport } from '../gates.mjs'

const STRIP = '.wz-site-note .wz-fold-button'
const BODY = '#wz-site-body'
const WIDTHS_BY_SIZE = {
  1280: [1280, 768],
  1440: [1440, 1920],
  390: [390, 320],
}

function setWindow(page, { width, height, mobile }) {
  return page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
    screenWidth: width,
    screenHeight: height,
  })
}

// A phone window widens to fit what overflows it. Narrowed in one go, it kept
// the width the fixed bar had before, and the bar kept filling it. A desktop
// window does not widen, so it lays the page out at the new width first; an
// overflow that is still there then widens the phone window as ever.
async function resize(page, width) {
  const viewport = reflowViewport(width)
  await setWindow(page, { ...viewport, mobile: false })
  await page.call('settle')
  await setWindow(page, viewport)
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(
      `no rest at width ${width}; moving: ${moving.join(', ') || 'document scroll'}`,
    )
}

// A layout change can fold the note, and a folded note would reflow cleanly.
function isNoteOpen(page) {
  return page.evaluate(`(() => {
    const strip = document.querySelector(${JSON.stringify(STRIP)})
    const body = document.querySelector(${JSON.stringify(BODY)})
    return strip?.getAttribute('aria-expanded') === 'true' &&
      !!body && window.__probe.shared.isShown(body)
  })()`)
}

export default {
  gate: 'G6',
  sizes: [1280, 1440, 390],
  states: ['site-note-open'],
  async run(page, context) {
    const runs = []
    for (const width of WIDTHS_BY_SIZE[context.size]) {
      await resize(page, width)
      if (!(await isNoteOpen(page)))
        throw new Error(`the note is not open at width ${width}`)
      runs.push({ width, ...(await page.call('reflow')) })
    }
    return { runs }
  },
}
