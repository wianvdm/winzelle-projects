// The probe's reflow phase measures the page at load. A state is reached at
// three sizes only, so each one also takes the window to a neighbouring reflow
// width with the photo still open.
import { reflowViewport } from '../gates.mjs'

const DIALOG = '#wz-lightbox'
const SHOWN = ['.wz-lb-close', '.wz-lb-print', '.wz-lb-caption a.wz-whatsapp']
const WIDTHS_BY_SIZE = {
  1280: [1280, 768],
  1440: [1440, 1920],
  390: [390, 320],
}
// Boxes land on fractions of a pixel.
const EDGE_TOLERANCE_PX = 1

const IS_OPEN = `(() => {
  const shown = window.__probe.shared.isShown
  return ${JSON.stringify(SHOWN)}.every((part) => {
    const element = document.querySelector('${DIALOG}[open] ' + part)
    return !!element && shown(element)
  })
})()`

// `reflow` reads the document. The dialog is a fixed scroll container, so what
// sticks out of it sideways widens nothing there: it is read here too.
const MEASURE = `(() => {
  const { isShown, selectorOf, clean } = window.__probe.shared
  const dialog = document.querySelector('${DIALOG}')
  const partOf = (element, text, rect) => ({
    selector: selectorOf(element),
    text: clean(text),
    left: rect.left,
    right: rect.right,
  })
  const controls = [...dialog.querySelectorAll('a[href], button')]
    .filter(isShown)
    .map((element) =>
      partOf(element, element.textContent, element.getBoundingClientRect()),
    )
  const walker = document.createTreeWalker(dialog, NodeFilter.SHOW_TEXT)
  const texts = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!node.data.trim() || !isShown(node.parentElement)) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    for (const rect of range.getClientRects())
      texts.push(partOf(node.parentElement, node.data, rect))
  }
  return {
    scrollWidth: dialog.scrollWidth,
    clientWidth: dialog.clientWidth,
    left: dialog.getBoundingClientRect().left + dialog.clientLeft,
    parts: [...controls, ...texts],
  }
})()`

/** What sticks out of the dialog sideways, as `clipped` entries of a run. */
export function dialogFindings({ scrollWidth, clientWidth, left, parts }) {
  // Nothing measured would read as nothing wrong.
  if (!(clientWidth > 0) || !Number.isFinite(scrollWidth) || !parts?.length)
    throw new Error('the lightbox was not measured')
  const right = left + clientWidth
  const scrolled = {
    selector: DIALOG,
    text: `the dialog scrolls sideways: scrollWidth ${scrollWidth} > ${clientWidth}`,
  }
  const outside = parts.filter(
    (part) =>
      part.left < left - EDGE_TOLERANCE_PX ||
      part.right > right + EDGE_TOLERANCE_PX,
  )
  const found = scrollWidth > clientWidth ? [scrolled, ...outside] : outside
  return found.map(({ selector, text }) => ({
    selector,
    text,
    axis: 'x',
    clippedBy: DIALOG,
  }))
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

// A phone window widens to fit what overflows it, so a desktop window lays the
// page out at the new width first.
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

export default {
  gate: 'G6',
  sizes: [1280, 1440, 390],
  states: ['lightbox-first'],
  async run(page, context) {
    const runs = []
    for (const width of WIDTHS_BY_SIZE[context.size]) {
      await resize(page, width)
      // A closed dialog would reflow cleanly.
      if (!(await page.evaluate(IS_OPEN)))
        throw new Error(
          `the lightbox is not open at width ${width} with Close, print and caption link shown`,
        )
      const reflowed = await page.call('reflow')
      const inDialog = dialogFindings(await page.evaluate(MEASURE))
      runs.push({
        width,
        ...reflowed,
        clipped: [...reflowed.clipped, ...inDialog],
      })
    }
    return { runs }
  },
}
