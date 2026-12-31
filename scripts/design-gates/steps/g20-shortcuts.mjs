// The phone tail's sticky shortcut tags against the message previews and the
// WhatsApp row (#148), scrolled through the tail: the rail either clears them
// or steps aside and takes no press.
const PHONE = 390
const SCROLL_STEP_PX = 50
// The rail is judged a frame after a scroll and painted after that, so a
// reading counts once it has held still.
const MIN_FRAMES = 4
const STILL_FRAMES = 3
const MAX_FRAMES = 60

const TAIL = '.wz-tail'
const RAIL = '.wz-rail-tags'
const TAGS = '.wz-rail-up, .wz-rail-down'
const ASK = '.wz-panel-ask'
const PREVIEW = '.wz-message-preview'
const FOOT = `${PREVIEW}[data-wz-preview="foot"]`
const HEAD = '[data-wz-preview="head"]'

// The overlap library measures the first shown match and passes a hidden side,
// so every subject is counted before anything is measured. The rail and its
// tags are away for part of the scroll, so whether they show is read per stop.
function subjectsOf(state) {
  const heads = state === 'slip-chosen' ? 1 : 0
  const oneShown = (selector) => ({ selector, found: 1, shown: 1 })
  return [
    oneShown(TAIL),
    { selector: RAIL, found: 1 },
    { selector: `${TAIL} > ${RAIL}`, found: 1 },
    { selector: '.wz-rail-up', found: 1 },
    { selector: `${RAIL} .wz-rail-up`, found: 1 },
    { selector: '.wz-rail-down', found: 1 },
    { selector: `${RAIL} .wz-rail-down`, found: 1 },
    oneShown(ASK),
    oneShown(FOOT),
    { selector: HEAD, found: heads, shown: heads },
    { selector: PREVIEW, found: 1 + heads, shown: 1 + heads },
  ]
}

async function subjectFault(page, subject) {
  const { selector, found, shown } = subject
  const counted = await page.evaluate(`(() => {
    const found = [...document.querySelectorAll(${JSON.stringify(selector)})]
    return {
      found: found.length,
      shown: found.filter(window.__probe.shared.isShown).length,
    }
  })()`)
  const shownWrong = shown !== undefined && counted.shown !== shown
  if (counted.found === found && !shownWrong) return null
  return `${selector} (${counted.found} found, ${counted.shown} shown)`
}

async function expectSubjects(page, state) {
  const faults = []
  for (const subject of subjectsOf(state))
    faults.push(await subjectFault(page, subject))
  const wrong = faults.filter(Boolean)
  if (wrong.length)
    throw new Error(`G20: subjects not as expected: ${wrong.join(', ')}`)
  const empty = await page.evaluate(
    `[...document.querySelectorAll('${PREVIEW}')].filter((preview) => !preview.textContent.trim()).length`,
  )
  if (empty) throw new Error('G20: a message preview holds no text')
}

async function scrollRange(page) {
  const { top, bottom } = await page.evaluate(`(() => {
    const box = document.querySelector('${TAIL}').getBoundingClientRect()
    return {
      top: box.top + scrollY - innerHeight,
      bottom: box.bottom + scrollY - innerHeight,
    }
  })()`)
  const first = Math.max(0, Math.floor(top))
  // One step past the tail's end, so the rail rests in its own place.
  const last = Math.ceil(bottom) + SCROLL_STEP_PX
  const count = Math.max(0, Math.ceil((last - first) / SCROLL_STEP_PX))
  const before = Array.from(
    { length: count },
    (_, index) => first + index * SCROLL_STEP_PX,
  )
  return [...before, last]
}

// Runs in the page: scrolls, then reads the rail until the reading holds still.
const readStop = (top) => `(async () => {
  const { isShown, opacityChain } = window.__probe.shared
  const rail = document.querySelector('${RAIL}')
  const tags = [...rail.querySelectorAll('${TAGS}')]
  const centreOf = (element) => {
    const box = element.getBoundingClientRect()
    return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
  }
  const inWindow = ({ x, y }) =>
    x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight
  const takesPress = ({ x, y }) =>
    document.elementsFromPoint(x, y).some((element) => rail.contains(element))
  const read = () => {
    const centres = tags.map(centreOf).filter(inWindow)
    return {
      shown: isShown(rail),
      tagsShown: tags.filter(isShown).length,
      tags: tags.length,
      opacities: [rail, ...tags].map(opacityChain),
      centres: centres.length,
      pressed: centres.filter(takesPress).length,
      focused: rail.contains(document.activeElement),
      railTop: Math.round(rail.getBoundingClientRect().top),
      tailBottom: Math.round(document.querySelector('${TAIL}').getBoundingClientRect().bottom),
      height: innerHeight,
    }
  }
  const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
  window.scrollTo({ top: ${top}, behavior: 'instant' })
  let last = ''
  let still = 0
  for (let frames = 1; frames <= ${MAX_FRAMES}; frames++) {
    await frame()
    const reading = read()
    const key = Object.values(reading).join(' ')
    still = key === last ? still + 1 : 1
    last = key
    if (frames >= ${MIN_FRAMES} && still >= ${STILL_FRAMES}) return reading
  }
  return null
})()`

function expectKnown(reading, top) {
  const at = `G20 at scroll ${top}`
  if (!reading) throw new Error(`${at}: the rail never held still`)
  if (reading.focused) throw new Error(`${at}: focus is inside the rail`)
  if (reading.opacities.some((opacity) => opacity > 0 && opacity < 1))
    throw new Error(`${at}: the rail is half transparent`)
  if (reading.tagsShown !== (reading.shown ? reading.tags : 0))
    throw new Error(`${at}: the rail and its tags do not show together`)
  if (!reading.shown && reading.pressed)
    throw new Error(`${at}: the rail stepped aside but still takes a press`)
}

async function measureStop(context, pairs) {
  const measured = await context.overlapPairs(pairs)
  const unmeasured = measured.find((pair) => pair.hidden?.length)
  if (unmeasured)
    throw new Error(`G20: not shown: ${unmeasured.a} / ${unmeasured.b}`)
  return measured
}

/** Each pair once, with its worst area and every side ever missing. */
function worstPerPair(stops) {
  return stops[0].map((_, index) => {
    const readings = stops.map((pairs) => pairs[index])
    const missing = [...new Set(readings.flatMap((pair) => pair.missing ?? []))]
    return {
      ...readings[0],
      area: Math.max(...readings.map((pair) => pair.area)),
      ...(missing.length ? { missing } : {}),
    }
  })
}

// A rail seen only one way proves nothing about the other: it has to show at
// rest in the window, and to have stood aside with a tag in the window.
function expectBothSeen(readings) {
  const end = readings.at(-1)
  if (!end.shown || end.centres !== end.tags || end.tailBottom > end.height)
    throw new Error('G20: the rail is not shown at rest at the tail’s end')
  if (!readings.some((reading) => !reading.shown && reading.centres))
    throw new Error('G20: the rail was never seen aside')
}

export default {
  gate: 'G20',
  sizes: [PHONE],
  states: ['load', 'slip-chosen', 'roofs-chosen'],
  async run(page, context) {
    await expectSubjects(page, context.state)
    const others = [
      ASK,
      FOOT,
      ...(context.state === 'slip-chosen' ? [HEAD] : []),
    ]
    const pairs = others.map((b) => ({
      a: RAIL,
      b,
      sizes: [PHONE],
      states: 'all',
    }))
    const readings = []
    const shownStops = []
    for (const top of await scrollRange(page)) {
      const reading = await page.evaluate(readStop(top))
      expectKnown(reading, top)
      readings.push(reading)
      if (reading.shown) shownStops.push(await measureStop(context, pairs))
    }
    expectBothSeen(readings)
    return worstPerPair(shownStops)
  },
}
