// The probe's reflow phase measures the page at load. A state is reached at
// three sizes only, so each one also takes the window to a neighbouring reflow
// width with the suburb still typed.
import { reflowViewport } from '../gates.mjs'

const FIELD = '#wz-docket-suburb'
const SUBURB = 'Lovemore Heights, Gqeberha'
const WIDTHS_BY_SIZE = {
  1280: [1280, 768],
  1440: [1440, 1920],
  390: [390, 320],
}
// Narrower than this the field may cut a long suburb short; its width is
// still reported.
const WHOLE_FROM_PX = 390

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

// reflow() reads text nodes, so it cannot see text cut off inside an input. A
// hidden field keeps its value and measures 0 in 0, which would read as whole.
function readField(page) {
  return page.evaluate(`(() => {
    const fields = document.querySelectorAll(${JSON.stringify(FIELD)})
    if (fields.length > 1) return { problem: fields.length + ' suburb fields' }
    const [field] = fields
    if (!field) return null
    if (!window.__probe.shared.isShown(field))
      return { problem: 'the suburb field is not shown' }
    const { value, scrollWidth, clientWidth } = field
    return { value, scrollWidth, clientWidth }
  })()`)
}

async function measureAt(page, width) {
  const field = await readField(page)
  if (field?.problem) throw new Error(`${field.problem} at width ${width}`)
  if (field?.value !== SUBURB)
    throw new Error(`the suburb field does not hold the text at width ${width}`)
  const { scrollWidth, clientWidth } = field
  if (width >= WHOLE_FROM_PX && scrollWidth > clientWidth)
    throw new Error(
      `the suburb is cut off in its field at width ${width}: ${scrollWidth}px of text in ${clientWidth}px`,
    )
  const suburbField = { scrollWidth, clientWidth }
  return { width, suburbField, ...(await page.call('reflow')) }
}

export default {
  gate: 'G6',
  sizes: [1280, 1440, 390],
  states: ['long-suburb'],
  async run(page, context) {
    const runs = []
    for (const width of WIDTHS_BY_SIZE[context.size]) {
      await resize(page, width)
      runs.push(await measureAt(page, width))
    }
    return { runs }
  },
}
