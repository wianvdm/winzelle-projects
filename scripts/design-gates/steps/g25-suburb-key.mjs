// The suburb key and what each entry does to the map (#144). This file presses
// and measures; gates/g25-suburb-key.mjs says what is right.
const PHONE = 390
// Still under the 1100px where the map is made again, and wide enough for every
// tag in two rows.
const WIDE_PHONE_PX = 1000
const LIST_NAME = 'Suburbs from our job photos'
// Real Bay suburbs without a job photo: enough that the key overflows at every
// width.
const STAND_INS = [
  'Mill Park',
  'Summerstrand',
  'Humewood',
  'Framesby',
  'Cotswold',
  'Linkside',
  'Mount Pleasant',
  'Overbaakens',
  'Walmer Downs',
  'Parsons Hill',
  'Sherwood',
  'Greenshields Park',
  'Lovemore Heights',
  'Kamma Park',
  'Skoenmakerskop',
  'Richmond Hill',
]
const MORE = '.wz-key-more'
const BUSINESS_ENTRY = '.wz-key-business'
const tagAt = (index) => `.wz-key-list > li:nth-child(${index + 1}) > button`

async function rest(page) {
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest) throw new Error(`G25: no rest; moving: ${moving.join(', ')}`)
}

async function press(page, context, selector) {
  await context.press(selector)
  await rest(page)
}

async function queryTree(page, objectId, query) {
  const { nodes } = await page.send('Accessibility.queryAXTree', {
    objectId,
    ...query,
  })
  return nodes.filter((node) => !node.ignored)
}

async function readTree(page) {
  const { result } = await page.send('Runtime.evaluate', {
    expression: 'document',
  })
  const [list] = await queryTree(page, result.objectId, {
    role: 'list',
    accessibleName: LIST_NAME,
  })
  if (!list) return { list: false, listitems: 0, buttons: [] }
  const { object } = await page.send('DOM.resolveNode', {
    backendNodeId: list.backendDOMNodeId,
  })
  const items = await queryTree(page, object.objectId, { role: 'listitem' })
  const buttons = await queryTree(page, object.objectId, { role: 'button' })
  return {
    list: true,
    listitems: items.length,
    buttons: buttons.map((button) => button.name?.value ?? ''),
  }
}

async function readKey(page) {
  return { ...(await page.call('g25.key')), tree: await readTree(page) }
}

const distance = (from, to) => Math.hypot(to.x - from.x, to.y - from.y)

// How far the farthest dot is from where it was; a dot that is gone is as far
// as can be.
async function mapShift(page, before) {
  const after = await page.call('g25.dots')
  const shifts = before.map((dot) => {
    const now = after.find((other) => other.suburb === dot.suburb)
    return now ? distance(dot, now) : Number.MAX_SAFE_INTEGER
  })
  return Math.max(...shifts)
}

async function pressMap(page, bayView) {
  const points = await page.call('g25.mapPoints')
  if (!points.some((point) => point.target === 'the home pin'))
    throw new Error('G25: no home pin to press')
  const covered = points.find((point) => !point.overMap)
  if (covered)
    throw new Error(`G25: ${covered.target} is not over the map to be pressed`)
  const presses = []
  for (const { target, x, y } of points) {
    await page.click({ x, y })
    await rest(page)
    const { pressed, spots, notes } = await page.call('g25.target')
    const moved = await mapShift(page, bayView)
    presses.push({ target, pressed, spots: spots.length, notes, moved })
  }
  return presses
}

async function phoneMap(page, context, bayView) {
  const showButton = await page.evaluate(
    "Boolean(document.querySelector('.wz-map-open'))",
  )
  if (!showButton)
    throw new Error('G25: no "Show the map" button, so the map may be live')
  const stops = await page.call('g25.tabStops')
  if (!(await page.call('g25.focusBeforeMap')))
    throw new Error('G25: nothing before the map took focus, so Tab is untried')
  await context.key('Tab')
  const tab = await page.call('g25.tabLanding')
  return { stops, tab, presses: await pressMap(page, bayView) }
}

// Every entry whose tag shows, then the business entry and Escape. A tag that
// does not show cannot be pressed; the verdict misses its entry.
async function pressEntries(page, context, bayView) {
  const { names, counts, shown } = await page.call('g25.key')
  const entries = []
  for (let index = 0; index < shown; index++) {
    await press(page, context, tagAt(index))
    const reading = await page.call('g25.target')
    entries.push({ name: names[index], count: counts[index], ...reading })
  }
  await press(page, context, BUSINESS_ENTRY)
  const business = await page.call('g25.target')
  await context.key('Escape')
  await rest(page)
  const escape = {
    ...(await page.call('g25.target')),
    moved: await mapShift(page, bayView),
  }
  return { entries, business, escape }
}

// Opens or shuts the key.
async function toggle(page, context) {
  await press(page, context, MORE)
  return readKey(page)
}

async function resize(page, viewport, width) {
  await page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: viewport.height,
    deviceScaleFactor: 1,
    mobile: viewport.mobile,
    screenWidth: width,
    screenHeight: viewport.height,
  })
  await rest(page)
  return readKey(page)
}

// A wider phone takes the button away while it has focus; the narrow one then
// hides the last tag while that has focus.
async function resizeRescues(page, context) {
  await page.call('g25.focusMore')
  const wide = await resize(page, context.viewport, WIDE_PHONE_PX)
  await page.call('g25.focusTag', wide.names.length - 1)
  const narrow = await resize(page, context.viewport, context.viewport.width)
  return { wide, narrow }
}

async function phoneRun(page, context, result) {
  const bayView = await page.call('g25.dots')
  result.phoneMap = await phoneMap(page, context, bayView)
  const openable = result.shut.button?.shown
  if (openable) result.open = await toggle(page, context)
  Object.assign(result, await pressEntries(page, context, bayView))
  // Without a button there is nothing to shut and no rescue to try; the
  // verdict says what was wrong with the reading that lacked it.
  if (!result.open?.button?.shown) return result
  result.reshut = await toggle(page, context)
  Object.assign(result, await resizeRescues(page, context))
  return result
}

// Stand-ins put first push the real last tag, which has focus, behind the
// button; taking them away takes the button, which has focus, with them.
async function fixtureRescues(page, lastIndex) {
  await page.call('g25.focusTag', lastIndex)
  await page.call('g25.addStandIns', STAND_INS, 'first')
  await rest(page)
  const tagRescue = await readKey(page)
  await page.call('g25.focusMore')
  await page.call('g25.removeStandIns')
  await rest(page)
  return { tagRescue, buttonRescue: await readKey(page) }
}

async function fixtureRun(page, context, lastIndex) {
  await page.call('g25.addStandIns', STAND_INS, 'last')
  await rest(page)
  const fixtureShut = await readKey(page)
  const readings = { fixtureShut }
  if (fixtureShut.button?.shown)
    readings.fixtureOpen = await toggle(page, context)
  if (readings.fixtureOpen?.button?.shown)
    readings.fixtureReshut = await toggle(page, context)
  await page.call('g25.removeStandIns')
  await rest(page)
  return { ...readings, ...(await fixtureRescues(page, lastIndex)) }
}

async function computerRun(page, context, result) {
  const bayView = await page.call('g25.dots')
  Object.assign(result, await pressEntries(page, context, bayView))
  const lastIndex = result.shut.names.length - 1
  return Object.assign(result, await fixtureRun(page, context, lastIndex))
}

export default {
  gate: 'G25',
  sizes: [1280, 1440, PHONE],
  states: ['load'],
  async run(page, context) {
    const found = await page.evaluate(
      "Boolean(document.querySelector('.wz-map-key'))",
    )
    if (!found) return { found }
    if (!(await page.call('g25.waitForMap')))
      throw new Error('G25: the key is here but the map drew no dots')
    await rest(page)
    const dots = await page.call('g25.dots')
    const result = {
      found,
      dots: dots.map((dot) => dot.suburb),
      shut: await readKey(page),
    }
    if (context.size === PHONE) return phoneRun(page, context, result)
    return computerRun(page, context, result)
  },
}
