import {
  FLOW_SIZES,
  HANGING_SIZES,
  HIT_POINTS,
  STATE,
  STRIP,
  TRADES,
  hangsAt,
  sequencesAt,
} from '../gates/g24-site-note.mjs'

// The note's part buttons come first, then whatever follows the sheet.
const MAX_TAB_STOPS = 40
const SHIFT_MODIFIER = 8
const TAB_KEY = { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 }

const read = (page) => page.call('g24.read')

async function rest(page) {
  const { rest: isAtRest, moving } = await page.call('motion.waitForRest')
  if (!isAtRest)
    throw new Error(
      `no rest; moving: ${moving.join(', ') || 'document scroll'}`,
    )
}

async function shiftTab(page) {
  const event = { ...TAB_KEY, modifiers: SHIFT_MODIFIER }
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event })
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
}

async function perform(page, context, { press, key }) {
  if (press) await context.press(press)
  else if (key === 'Shift+Tab') await shiftTab(page)
  else await context.key(key)
  await rest(page)
}

// The pointer is on the strip before the boxes are taken, so what it hovered
// until then does not count as moved by the press.
async function measureOpening(page, size) {
  const { x, y } = await page.pressPoint(await page.pressId(STRIP))
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y })
  await rest(page)
  const { box: noteBefore, ...before } = await page.call('g24.rememberBoxes')
  await page.click({ x, y })
  await rest(page)
  const opening = {
    before,
    noteBefore,
    boxes: await page.call('g24.compareBoxes'),
    after: await read(page),
    ...(await page.call('g24.openLayout')),
  }
  if (!hangsAt(size)) return opening
  const centre = await page.call('g24.bodyCentre')
  await page.call('scrollToY', centre - page.viewport.height / 2)
  return { ...opening, hits: await page.call('g24.hits', HIT_POINTS) }
}

// Ends where the note is not as wanted: a later act may then have nothing to
// press, and its error would lose the reading that shows the fault.
async function runSequence(page, context, { name, acts }) {
  const start = await read(page)
  const after = []
  if (start.note !== 'folded') return { name, start, after }
  for (const { act, leaves } of acts) {
    await perform(page, context, act)
    const reading = await read(page)
    after.push(reading)
    if (reading.note !== leaves.note) break
  }
  return { name, start, after }
}

async function walkTabs(page, context) {
  const start = await read(page)
  await perform(page, context, { press: STRIP })
  const opened = await read(page)
  // The open box that the stops are held against.
  await page.call('g24.openLayout')
  const stops = []
  while (stops.length < MAX_TAB_STOPS) {
    await context.key('Tab')
    await page.call('settle')
    const stop = await page.call('g24.tabStop')
    stops.push(stop)
    if (stop.underNote || stop.note !== 'open') break
  }
  await rest(page)
  return { start, opened, stops, focusIdAtRest: (await read(page)).focusId }
}

async function measureTrade(page, context, trade) {
  await context.press(`.wz-tile[data-kind="${trade}"]`)
  await rest(page)
  if (!(await page.call('g24.exists'))) return { trade, found: false }
  const chosen = await page.call('g24.chosenTrade')
  const opening = await measureOpening(page, context.size)
  // Back to a folded note, which the first sequence reads for itself.
  await perform(page, context, { press: STRIP })
  const sequences = []
  for (const sequence of sequencesAt(context.size))
    sequences.push(await runSequence(page, context, sequence))
  const reading = { trade, chosen, found: true, opening, sequences }
  if (!hangsAt(context.size)) return reading
  return { ...reading, tabWalk: await walkTabs(page, context) }
}

export default {
  gate: 'G24',
  sizes: [...HANGING_SIZES, ...FLOW_SIZES],
  states: [STATE],
  async run(page, context) {
    const trades = []
    for (const trade of TRADES) {
      if (trades.length) await context.reach()
      trades.push(await measureTrade(page, context, trade))
    }
    return { trades }
  },
}
