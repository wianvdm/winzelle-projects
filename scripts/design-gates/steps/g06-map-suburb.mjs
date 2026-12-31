// The probe's reflow phase measures the page at load. A state is reached at
// three sizes only, so each one also takes the window to a neighbouring reflow
// width with the state still open.
import { reflowViewport } from '../gates.mjs'

const WIDTHS_BY_SIZE = {
  1280: [1280, 768],
  1440: [1440, 1920],
  390: [390, 320],
}
const CENTRAL_OPEN = [
  '.wz-map-spot[data-suburb="Central"][data-shown]',
  '.wz-key-tag[aria-pressed="true"]',
]

async function resize(page, width) {
  const { height, mobile } = reflowViewport(width)
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile,
    screenWidth: width,
    screenHeight: height,
  })
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(
      `no rest at width ${width}; moving: ${moving.join(', ') || 'document scroll'}`,
    )
}

const allShown = (page, selectors) =>
  page.evaluate(`${JSON.stringify(selectors)}.every((selector) =>
    [...document.querySelectorAll(selector)].some(window.__probe.shared.isShown))`)

/**
 * Reflow at this size's widths. `selectors` must still be shown at each: a
 * width that lost the state would reflow cleanly.
 */
export async function reflowOpen(page, context, selectors) {
  const runs = []
  for (const width of WIDTHS_BY_SIZE[context.size]) {
    await resize(page, width)
    if (!(await allShown(page, selectors)))
      throw new Error(`${context.state} is not open at width ${width}`)
    runs.push({ width, ...(await page.call('reflow')) })
  }
  return { runs }
}

export default {
  gate: 'G6',
  sizes: [1280, 1440, 390],
  states: ['map-suburb'],
  run: (page, context) => reflowOpen(page, context, CENTRAL_OPEN),
}
