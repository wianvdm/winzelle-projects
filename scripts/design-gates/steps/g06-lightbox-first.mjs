// The probe's reflow phase measures the page at load. A state is reached at
// three sizes only, so each one also takes the window to a neighbouring reflow
// width with the photo still open. The wash is not opaque: on the phone the page
// behind it must also keep the boxes it has with the photo closed.
import { reflowViewport } from '../gates.mjs'
import { ALL_PARTS, requireParts } from '../lib/lightbox-parts.mjs'

const DIALOG = '#wz-lightbox'
const WIDTHS_BY_SIZE = {
  1280: [1280, 768],
  1440: [1440, 1920],
  390: [390, 320],
}
const PHONE = 390
const RAIL = '.wz-rail-tags'
const MOVED_NAMED = 5
// Boxes land on fractions of a pixel.
const EDGE_TOLERANCE_PX = 1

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

// Every box outside the dialog, in page coordinates. The rail has to be among
// them: a lock that turns body into a scroll container drops this sticky part
// back to its place in the flow.
const BEHIND = `(() => {
  const { selectorOf } = window.__probe.shared
  const elements = [...document.querySelectorAll('body, body *')].filter(
    (element) => !element.closest('${DIALOG}, [data-probe-ignore]'),
  )
  const boxOf = (element) => {
    if (!element.getClientRects().length) return null
    const { left, top, width, height } = element.getBoundingClientRect()
    return [left + scrollX, top + scrollY, width, height]
  }
  return {
    isOpen: document.querySelector('${DIALOG}').open,
    scroll: scrollX + ',' + scrollY,
    elements: elements.map((element) => ({
      selector: selectorOf(element),
      box: boxOf(element),
      isRail: element.matches('${RAIL}'),
    })),
  }
})()`

function isSameBox(open, closed) {
  if (!open || !closed) return open === closed
  return open.every(
    (edge, index) => Math.abs(edge - closed[index]) <= EDGE_TOLERANCE_PX,
  )
}

function boxText(box) {
  if (!box) return 'no box'
  const [left, top, width, height] = box.map(Math.round)
  return `${left},${top} ${width}x${height}`
}

function requireComparable(open, closed) {
  if (!open?.isOpen || closed?.isOpen !== false)
    throw new Error('the page was not measured with the photo open and closed')
  if (open.scroll !== closed.scroll)
    throw new Error(
      `closing the photo scrolled the page from ${open.scroll} to ${closed.scroll}`,
    )
  const isSamePage =
    open.elements.length === closed.elements.length &&
    open.elements.every(
      (element, index) => element.selector === closed.elements[index].selector,
    )
  if (!isSamePage) throw new Error('closing the photo changed the elements')
  const rails = closed.elements.filter((element) => element.isRail)
  if (rails.length !== 1 || !rails[0].box)
    throw new Error(`not one ${RAIL} with a box behind the photo`)
}

/** What the open photo moves behind it, as `clipped` entries of a run. */
export function behindFindings(open, closed) {
  requireComparable(open, closed)
  const moved = open.elements
    .map((element, index) => ({
      ...element,
      closedBox: closed.elements[index].box,
    }))
    .filter(({ box, closedBox }) => !isSameBox(box, closedBox))
  // The rail leads, so the cut below never drops it.
  moved.sort((first, second) => second.isRail - first.isRail)
  return moved.slice(0, MOVED_NAMED).map(({ selector, box, closedBox }) => ({
    selector,
    text: `moved behind the open photo (boxes moved: ${moved.length}): ${boxText(box)} open, ${boxText(closedBox)} closed`,
    axis: 'page',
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
  await requireRest(page, `at width ${width}`)
}

async function requireRest(page, when) {
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(
      `no rest ${when}; moving: ${moving.join(', ') || 'document scroll'}`,
    )
}

// Closing is the only way to see the page without the photo, so the state is
// reached again for the widths.
async function measureBehind(page, context) {
  // A lightbox short of a part is not the photo to measure behind.
  await requireParts(page, { parts: ALL_PARTS, when: 'before closing it' })
  // A print under the pointer would lift once the wash is gone.
  await page.mouseAway()
  await requireRest(page, 'with the photo open')
  const open = await page.evaluate(BEHIND)
  // Closed by script: a press or a key could bring a hover or a focus ring.
  await page.evaluate(`document.querySelector('${DIALOG}').close()`)
  await requireRest(page, 'with the photo closed')
  const closed = await page.evaluate(BEHIND)
  await context.reach()
  return behindFindings(open, closed)
}

export default {
  gate: 'G6',
  sizes: [1280, 1440, 390],
  states: ['lightbox-first'],
  async run(page, context) {
    const behind =
      context.size === PHONE ? await measureBehind(page, context) : []
    const runs = []
    for (const width of WIDTHS_BY_SIZE[context.size]) {
      await resize(page, width)
      // A closed dialog, or one short of a part, would reflow cleanly.
      await requireParts(page, {
        parts: ALL_PARTS,
        when: `at width ${width}`,
      })
      const reflowed = await page.call('reflow')
      const inDialog = dialogFindings(await page.evaluate(MEASURE))
      runs.push({
        width,
        ...reflowed,
        clipped: [
          ...reflowed.clipped,
          ...inDialog,
          ...(width === PHONE ? behind : []),
        ],
      })
    }
    return { runs }
  },
}
