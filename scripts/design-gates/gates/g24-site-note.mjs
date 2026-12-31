// What the step has to do and find, and the verdict on it. The step takes the
// acts from here and returns plain readings, so what it left out shows up here
// as a gap, never as a pass.
export const STATE = 'roofs-chosen'
export const TRADES = ['roofs', 'damp']
export const HANGING_SIZES = [1280, 1440]
export const FLOW_SIZES = [390]

export const STRIP = '.wz-site-note .wz-fold-button'
const PART = '.wz-note-part[data-part="a"]'
const KEY_BUTTON = '.wz-key-btn[data-part="a"]'
// Text on the bare sheet, above the note and beside its print.
const PAPER = '.wz-panel-foot .wz-involves'

export const HIT_POINTS = [
  { name: 'centre', across: 0.5, down: 0.5 },
  { name: 'upper left', across: 0.25, down: 0.25 },
  { name: 'upper right', across: 0.75, down: 0.25 },
  { name: 'lower left', across: 0.25, down: 0.75 },
  { name: 'lower right', across: 0.75, down: 0.75 },
]

// Where focus may be; the names are those the page extension reads.
const OFF_THE_NOTE = ['key', 'other']
const OFF_THE_STRIP = ['page', 'key', 'other']

const FOLDED = { note: 'folded', held: [] }
const OPEN = { note: 'open', focus: ['strip'], held: [] }
const FOLDED_FROM_STRIP = { note: 'folded', focus: ['strip'], held: [] }
const PRESS_STRIP = {
  does: 'pressing the strip',
  act: { press: STRIP },
  leaves: OPEN,
}

// Every sequence starts on a folded note, and each one leaves it folded for
// the next. Holding a part ends in two Escapes at every size.
const HOLD_A_PART = {
  name: 'part button',
  acts: [
    PRESS_STRIP,
    {
      does: 'pressing part a',
      act: { press: PART },
      leaves: { note: 'open', focus: ['part'], held: ['a'] },
    },
    {
      does: 'the first Escape',
      act: { key: 'Escape' },
      leaves: { note: 'open', focus: ['part'], held: [] },
    },
    {
      does: 'the second Escape',
      act: { key: 'Escape' },
      leaves: FOLDED_FROM_STRIP,
    },
  ],
}
const ESCAPE = {
  name: 'Escape',
  acts: [
    PRESS_STRIP,
    { does: 'Escape', act: { key: 'Escape' }, leaves: FOLDED_FROM_STRIP },
  ],
}
const HANGING_SEQUENCES = [
  {
    name: 'Fold up',
    acts: [
      PRESS_STRIP,
      {
        does: 'pressing Fold up',
        act: { press: STRIP },
        leaves: FOLDED_FROM_STRIP,
      },
    ],
  },
  ESCAPE,
  {
    name: 'click on paper',
    acts: [
      PRESS_STRIP,
      {
        does: 'a click on paper',
        act: { press: PAPER },
        leaves: FOLDED_FROM_STRIP,
      },
    ],
  },
  {
    name: 'Shift+Tab',
    acts: [
      PRESS_STRIP,
      {
        does: 'Shift+Tab',
        act: { key: 'Shift+Tab' },
        leaves: { note: 'open', focus: OFF_THE_NOTE, held: [] },
      },
      {
        does: 'a click on paper after Shift+Tab',
        act: { press: PAPER },
        leaves: { note: 'folded', focus: OFF_THE_STRIP, held: [] },
      },
    ],
  },
  HOLD_A_PART,
  // Last, because the key button keeps its part held.
  {
    name: 'key button',
    acts: [
      PRESS_STRIP,
      {
        does: 'a click on key button a',
        act: { press: KEY_BUTTON },
        leaves: { note: 'folded', focus: ['key'], held: ['a'] },
      },
    ],
  },
]
const FLOW_SEQUENCES = [
  ESCAPE,
  HOLD_A_PART,
  // Last, because it leaves the note open.
  {
    name: 'click on paper',
    acts: [
      PRESS_STRIP,
      {
        does: 'a click on paper',
        act: { press: PAPER },
        leaves: { note: 'open', focus: OFF_THE_STRIP, held: [] },
      },
    ],
  },
]

export const hangsAt = (size) => HANGING_SIZES.includes(size)
export const sequencesAt = (size) =>
  hangsAt(size) ? HANGING_SEQUENCES : FLOW_SEQUENCES

const HANGING_TOLERANCE_PX = 0.5
const FLOW_TOLERANCE_PX = 1
// Where a box lies to the folded note. A page without one of these was not
// compared as a whole.
const PLACES = ['before', 'around', 'after']
const DELTAS = ['left', 'top', 'width', 'height']
const STRIP_LEVEL = 'h4'
const BODY_LEVELS = ['h5', 'h5']

const isBox = (box) =>
  [box?.left, box?.top, box?.right, box?.bottom].every(Number.isFinite)
const isReading = (reading) =>
  typeof reading?.note === 'string' &&
  typeof reading.focus === 'string' &&
  Array.isArray(reading.held?.keys) &&
  Array.isArray(reading.held.parts)

// A check is one rule on one reading. `problems` runs only on a measured one.
const check = (subject, measured, problems) => ({ subject, measured, problems })

function readingProblems(reading, wanted) {
  const { note, focus, held } = reading
  const heldText = wanted.held.join(', ') || 'nothing'
  return [
    note !== wanted.note && `the note is ${note}, expected ${wanted.note}`,
    wanted.focus &&
      !wanted.focus.includes(focus) &&
      `focus is on ${reading.focusSelector ?? focus}, expected ${wanted.focus.join(' or ')}`,
    ...['keys', 'parts'].map(
      (list) =>
        held[list].join() !== wanted.held.join() &&
        `the ${list} hold ${held[list].join(', ') || 'nothing'}, expected ${heldText}`,
    ),
  ].filter(Boolean)
}

const readingCheck = (subject, reading, wanted) =>
  check(subject, isReading(reading), () => readingProblems(reading, wanted))

function sequenceChecks(sequences, { name, acts }) {
  const run = sequences?.find((sequence) => sequence.name === name)
  return [
    readingCheck(`${name}, before`, run?.start, FOLDED),
    ...acts.map(({ does, leaves }, index) =>
      readingCheck(`${name}, after ${does}`, run?.after?.[index], leaves),
    ),
  ]
}

const heightOf = (box) => box.bottom - box.top

// In the flow, what follows the note drops by its growth and what holds it
// grows by as much. Everything else, and everything under a hanging note,
// stays.
function shiftWanted(place, growth) {
  const still = { left: 0, top: 0, width: 0, height: 0 }
  if (place === 'after') return { ...still, top: growth }
  if (place === 'around') return { ...still, height: growth }
  return still
}

function boxProblems({ boxes, noteBefore, noteAfter }, hangs) {
  const growth = hangs ? 0 : heightOf(noteAfter) - heightOf(noteBefore)
  const tolerance = hangs ? HANGING_TOLERANCE_PX : FLOW_TOLERANCE_PX
  const moved = boxes.groups.flatMap((group) => {
    const wanted = shiftWanted(group.place, growth)
    return DELTAS.filter(
      (key) => Math.abs(group[key] - wanted[key]) > tolerance,
    ).map(
      (key) =>
        `${group.count} boxes (${group.place}), such as ${group.selector}, changed ${key} by ${group[key]}px, expected ${wanted[key]}px`,
    )
  })
  const came = boxes.appeared.map((selector) => `${selector} appeared`)
  const went = boxes.vanished.map((selector) => `${selector} vanished`)
  return [...moved, ...came, ...went]
}

function isCompared(boxes) {
  if (!Array.isArray(boxes?.groups)) return false
  const isGroup = (group) =>
    group.count > 0 && DELTAS.every((key) => Number.isFinite(group[key]))
  return (
    Array.isArray(boxes.appeared) &&
    Array.isArray(boxes.vanished) &&
    boxes.groups.every(isGroup) &&
    PLACES.every((place) => boxes.groups.some((group) => group.place === place))
  )
}

function headingProblems({ strip, body, skips }) {
  return [
    strip !== STRIP_LEVEL &&
      `the strip is in ${strip ?? 'no heading'}, expected ${STRIP_LEVEL}`,
    body.join() !== BODY_LEVELS.join() &&
      `the body's headings are ${body.join(', ') || 'none'}, expected ${BODY_LEVELS.join(', ')}`,
    ...skips.map(({ from, to }) => `heading level skipped: ${from} to ${to}`),
  ].filter(Boolean)
}

const isHitTested = (hits) =>
  Array.isArray(hits) &&
  HIT_POINTS.every(({ name }) => {
    const hit = hits.find((candidate) => candidate.point === name)
    return hit?.onNote === true || Boolean(hit?.receiver)
  })

const hitProblems = (hits) =>
  hits
    .filter((hit) => !hit.onNote)
    .map((hit) => `the ${hit.point} point is received by ${hit.receiver}`)

const meet = (a, b) =>
  a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top

function edgeProblems({ strip, sheet }) {
  const crosses =
    strip.top < sheet.bottom &&
    strip.bottom > sheet.bottom &&
    strip.left < sheet.right &&
    strip.right > sheet.left
  if (crosses) return []
  return [
    `the strip runs from ${strip.top}px to ${strip.bottom}px, the sheet ends at ${sheet.bottom}px`,
  ]
}

function hangingChecks({ strip, sheet, whatsapp, noteAfter, hits }) {
  return [
    check("strip over the sheet's edge", isBox(strip) && isBox(sheet), () =>
      edgeProblems({ strip, sheet }),
    ),
    check('hits on the open body', isHitTested(hits), () => hitProblems(hits)),
    check('explorer WhatsApp', isBox(whatsapp) && isBox(noteAfter), () =>
      meet(whatsapp, noteAfter) ? ['the note lies over it'] : [],
    ),
  ]
}

function openingChecks(opening, hangs) {
  const { before, after, noteBefore, noteAfter, boxes, headings } =
    opening ?? {}
  const hasNote = isBox(noteBefore) && isBox(noteAfter)
  return [
    readingCheck('opening, before', before, FOLDED),
    readingCheck('opening, after pressing the strip', after, OPEN),
    check('growth of the note', hasNote, () =>
      heightOf(noteAfter) > heightOf(noteBefore) ? [] : ['the note never grew'],
    ),
    check('boxes outside the note', hasNote && isCompared(boxes), () =>
      boxProblems(opening, hangs),
    ),
    check(
      'headings with the note open',
      Array.isArray(headings?.body) && Array.isArray(headings.skips),
      () => headingProblems(headings),
    ),
    ...(hangs ? hangingChecks(opening ?? {}) : []),
  ]
}

const isStop = (stop) =>
  isReading(stop) &&
  typeof stop.underNote === 'boolean' &&
  Number.isFinite(stop.focusId)

// The note stays open up to the first stop it covers, and folds on that one.
function tabProblems({ stops, focusIdAtRest }) {
  const first = stops.findIndex((stop) => stop.underNote)
  if (first === -1)
    return [`none of ${stops.length} stops lay under the open note`]
  const early = stops
    .slice(0, first)
    .filter((stop) => stop.note !== 'open')
    .map((stop) => `the note is ${stop.note} on ${stop.focusSelector}`)
  const covered = stops[first]
  return [
    ...early,
    covered.note !== 'folded' &&
      `the note is ${covered.note} with focus on ${covered.focusSelector} under it`,
    focusIdAtRest !== covered.focusId &&
      `focus did not stay on ${covered.focusSelector}`,
  ].filter(Boolean)
}

function tabChecks(walk) {
  const measured =
    Array.isArray(walk?.stops) &&
    walk.stops.length > 0 &&
    walk.stops.every(isStop) &&
    Number.isFinite(walk.focusIdAtRest)
  return [
    // The key button's part may still be held here.
    check('Tab, before', isReading(walk?.start), () =>
      walk.start.note === 'folded' ? [] : [`the note is ${walk.start.note}`],
    ),
    check('Tab, after pressing the strip', isReading(walk?.opened), () => {
      const { note, focus } = walk.opened
      if (note === 'open' && focus === 'strip') return []
      return [`the note is ${note} with focus on ${focus}`]
    }),
    check('Tab', measured, () => tabProblems(walk)),
  ]
}

function checksOf(reading, size) {
  const hangs = hangsAt(size)
  const { trade, chosen } = reading
  return [
    check('chosen trade', typeof chosen === 'string', () =>
      chosen === trade ? [] : [`the sheet shows ${chosen}`],
    ),
    ...openingChecks(reading.opening, hangs),
    ...sequencesAt(size).flatMap((sequence) =>
      sequenceChecks(reading.sequences, sequence),
    ),
    ...(hangs ? tabChecks(reading.tabWalk) : []),
  ]
}

function judge({ reading, size, label }) {
  if (reading?.found === false)
    return { gaps: [], failures: [{ label, size, reason: 'no site note' }] }
  if (reading?.found !== true) return { gaps: [label], failures: [] }
  const checks = checksOf(reading, size)
  return {
    gaps: checks
      .filter(({ measured }) => !measured)
      .map(({ subject }) => `${label}: ${subject}`),
    failures: checks
      .filter(({ measured }) => measured)
      .flatMap(({ subject, problems }) =>
        problems().map((problem) => ({
          label,
          size,
          reason: `${subject}: ${problem}`,
        })),
      ),
  }
}

// One subject for every trade of every entry, and for every size and trade no
// entry covers.
function subjectsOf(entries) {
  const sizes = [...HANGING_SIZES, ...FLOW_SIZES]
  const absent = sizes
    .filter((size) => !entries.some((entry) => entry.size === size))
    .map((size) => ({ size, result: null }))
  return [...entries, ...absent].flatMap(({ size, result }) =>
    TRADES.map((trade) => ({
      size,
      label: `${trade} at ${size}`,
      reading: result?.trades?.find((candidate) => candidate.trade === trade),
    })),
  )
}

function statusOf({ failures, gaps }) {
  if (failures.length) return 'fail'
  return gaps.length ? 'unknown' : 'pass'
}

function summaryOf({ subjects, failures, gaps }) {
  const counts = `${subjects.length} runs; ${failures.length} failures`
  return gaps.length ? `${counts}; not measured: ${gaps.join(', ')}` : counts
}

export default {
  id: 'G24',
  title: 'Site note',
  verdict(parts) {
    const entries = (parts.G24 || []).filter((entry) => entry.state === STATE)
    const subjects = subjectsOf(entries)
    if (subjects.every(({ reading }) => reading?.found === false))
      return {
        status: 'skipped',
        summary: 'no site note on the page',
        failures: [],
        manual: [],
      }
    const judged = subjects.map(judge)
    const failures = judged.flatMap((result) => result.failures)
    const gaps = judged.flatMap((result) => result.gaps)
    return {
      status: statusOf({ failures, gaps }),
      summary: summaryOf({ subjects, failures, gaps }),
      measured: subjects.map(({ size, reading }) => ({
        viewport: size,
        ...reading,
      })),
      failures: failures.map(({ label, size, reason }) => ({
        selector: '.wz-site-note',
        text: `${label}: ${reason}`,
        reason,
        viewport: size,
      })),
      manual: [],
    }
  },
}
