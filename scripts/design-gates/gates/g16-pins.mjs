const MAX_OFFSET_PX = 2
// What the open site note hides with Roofs chosen, at 1280 and at 1440.
const MAX_UNDER_SITE_NOTE = 2
// A lost pin must be noticed; a new photo in Our work brings one more.
const PINS_AT_LOAD = 47
const NO_RESULT = { pins: [], misplaced: [], unpositioned: [] }

function staticHosts(result) {
  const fromPins = result.pins
    .filter((pin) => pin.static)
    .map((pin) => pin.selector)
  return [...new Set([...result.unpositioned, ...fromPins])]
}

const subjectOf = (pin) => `${pin.selector}${pin.pseudo}`

const isExcused = (pin) => pin.covered && pin.underSiteNote === true

const isCovered = (pin) => pin.covered && !isExcused(pin)

function pinProblems(pin) {
  const problems = []
  if (Math.abs(pin.offset) > MAX_OFFSET_PX)
    problems.push(
      `pin centre is ${pin.offset}px from the middle of the top edge (limit ${MAX_OFFSET_PX}px)`,
    )
  if (isCovered(pin))
    problems.push(
      `pin centre is covered: ${pin.reason || `hit ${pin.hit || 'nothing'}`}`,
    )
  return problems
}

// The open site note may hide a few pins of the page below it, no more.
function siteNoteFailures(pins) {
  const excused = pins.filter(isExcused)
  if (excused.length <= MAX_UNDER_SITE_NOTE) return []
  return excused.map((pin) => ({
    selector: pin.selector,
    subject: subjectOf(pin),
    reason: `pin is one of ${excused.length} under the open site note (limit ${MAX_UNDER_SITE_NOTE})`,
  }))
}

function entryFailures(entry) {
  const pins = entry.pins.flatMap((pin) =>
    pinProblems(pin).map((reason) => ({
      selector: pin.selector,
      subject: subjectOf(pin),
      reason,
    })),
  )
  const unpositioned = staticHosts(entry).map((selector) => ({
    selector,
    reason: 'host is position: static, so its pin hangs on another box',
  }))
  const misplaced = entry.misplaced.map((item) => ({
    selector: item.selector,
    reason: `.wz-pin::before is no pin on the top edge (top ${item.top}, ${item.width} by ${item.height})`,
  }))
  const underSiteNote = siteNoteFailures(entry.pins)
  return [...pins, ...underSiteNote, ...unpositioned, ...misplaced].map(
    ({ selector, subject = selector, reason }) => ({
      selector,
      text: `${entry.step} / ${entry.state}: ${subject}`,
      reason,
      viewport: entry.viewport,
    }),
  )
}

const emptyEntryFailure = (entry) => ({
  selector: 'body',
  text: `${entry.step} / ${entry.state}: no pin`,
  reason: 'no pin found here while other states or sizes have some',
  viewport: entry.viewport,
})

const hasWrongPinCount = (entry) =>
  entry.state === 'load' && entry.pins.length !== PINS_AT_LOAD

const pinCountFailure = (entry) => ({
  selector: 'body',
  text: `${entry.step} / ${entry.state}: ${entry.pins.length} pins`,
  reason: `expected ${PINS_AT_LOAD}; if Our work gained or lost a photo, change the number with it`,
  viewport: entry.viewport,
})

function worstPin(pins) {
  return pins.reduce(
    (worst, pin) =>
      !worst || Math.abs(pin.offset) > Math.abs(worst.offset) ? pin : worst,
    null,
  )
}

function summarise(entry) {
  const underSiteNote = entry.pins.filter(isExcused).map(subjectOf)
  return {
    state: entry.state,
    viewport: entry.viewport,
    pins: entry.pins.length,
    worstOffset: worstPin(entry.pins)?.offset ?? null,
    covered: entry.pins.filter(isCovered).length,
    unpositioned: staticHosts(entry).length,
    behindModal: entry.pins.filter((pin) => pin.behindModal).length,
    ...(underSiteNote.length && { underSiteNote }),
  }
}

function summaryLine(entries, measured) {
  const counts = measured.map((run) => run.pins)
  const worst = worstPin(
    entries.flatMap((entry) =>
      entry.pins.map((pin) => ({
        ...pin,
        where: `${entry.state} ${entry.viewport} ${pin.selector}`,
      })),
    ),
  )
  const underSiteNote = measured.flatMap((run) =>
    (run.underSiteNote || []).map(
      (subject) => `${run.state} ${run.viewport} ${subject}`,
    ),
  )
  const total = (field) => measured.reduce((sum, run) => sum + run[field], 0)
  return [
    `${entries.length} runs, ${Math.min(...counts)} to ${Math.max(...counts)} pins`,
    worst ? `worst offset ${worst.offset}px (${worst.where})` : 'no pin',
    `${total('covered')} covered`,
    `${total('unpositioned')} unpositioned`,
    ...(underSiteNote.length
      ? [
          `${underSiteNote.length} under the open site note, cover not judged (${underSiteNote.join(', ')})`,
        ]
      : []),
  ].join('; ')
}

export default {
  id: 'G16',
  title: 'Pins',
  verdict(parts) {
    const entries = (parts.G16 || []).map((entry) => ({
      ...NO_RESULT,
      ...entry.result,
      step: entry.step,
      state: entry.state,
      viewport: entry.size,
    }))
    const hasPins = entries.some((entry) => entry.pins.length)
    const found = entries.flatMap(entryFailures)
    // A page whose pins all broke has nothing to count, yet must not skip.
    if (!hasPins && !found.length)
      return {
        status: 'skipped',
        summary: 'no pin found',
        failures: [],
        manual: [],
      }
    const empty = hasPins ? entries.filter((entry) => !entry.pins.length) : []
    const failures = [
      ...found,
      ...empty.map(emptyEntryFailure),
      ...entries.filter(hasWrongPinCount).map(pinCountFailure),
    ]
    const measured = entries.map(summarise)
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: summaryLine(entries, measured),
      measured,
      failures,
      manual: [],
    }
  },
}
