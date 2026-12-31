// Every sheet and print edge on the board must stand out from the board, and
// nothing on the board may be lighter than the plain light it is painted with.
// The sample geometry lives here so it can be tested without a browser.
export const SIZES = [1280, 1440, 390]
const MIN_RATIO = 1.6
const PIN_CLEARANCE_PX = 10
const LIGHTER_POSITIONS_SHOWN = 5
const SAMPLE_OFFSET_PX = 4
const SAMPLE_SPACING_PX = 16
const CORNER_CLEARANCE_PX = 12
const EDGES = ['top', 'right', 'bottom', 'left']
// An edge lined for its whole width by the subject's own bar has no point that
// reads as paper. Each entry names one element, edge and size whose edge is
// judged by the ink line on it, and the device scale the line is read at: at
// scale 1 a tilted 1px line that falls between two pixels reads far fainter
// than the phones at that size draw it.
export const INK_LINE_EDGES = [
  { element: '.wz-docket', edge: 'top', size: 390, scale: 2 },
]
// Across the edge, far enough each way to cross a border that a tilt or a half
// pixel has shifted.
const LINE_OFFSETS_PX = [-1.5, -1, -0.5, 0, 0.5, 1, 1.5]

// Positions along an edge, the leftover length split between its two ends.
function alongEdge(length) {
  const usable = length - 2 * CORNER_CLEARANCE_PX
  if (usable < 0) return []
  const count = Math.floor(usable / SAMPLE_SPACING_PX) + 1
  const start = (length - (count - 1) * SAMPLE_SPACING_PX) / 2
  return Array.from(
    { length: count },
    (_, index) => start + index * SAMPLE_SPACING_PX,
  )
}

function samplesOfEdge(edge, [from, to], centre) {
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  if (!length) return []
  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length }
  const outward =
    along.y * (from.x - centre.x) - along.x * (from.y - centre.y) < 0 ? -1 : 1
  const normal = { x: along.y * outward, y: -along.x * outward }
  return alongEdge(length).map((distance, place) => {
    const x = from.x + along.x * distance
    const y = from.y + along.y * distance
    const offset = (sign) => ({
      x: x + sign * SAMPLE_OFFSET_PX * normal.x,
      y: y + sign * SAMPLE_OFFSET_PX * normal.y,
    })
    return { edge, place, x, y, inside: offset(-1), outside: offset(1) }
  })
}

// corners run top-left, top-right, bottom-right, bottom-left in the element's
// own frame, so a rotated box keeps its edge names and normals.
export function edgeSamples(corners) {
  const centre = {
    x: (corners[0].x + corners[2].x) / 2,
    y: (corners[0].y + corners[2].y) / 2,
  }
  return EDGES.flatMap((edge, index) =>
    samplesOfEdge(edge, [corners[index], corners[(index + 1) % 4]], centre),
  )
}

// Positions across the edge, from just inside it to just outside.
export function acrossEdge({ x, y, inside, outside }) {
  const normal = {
    x: (outside.x - inside.x) / (2 * SAMPLE_OFFSET_PX),
    y: (outside.y - inside.y) / (2 * SAMPLE_OFFSET_PX),
  }
  return LINE_OFFSETS_PX.map((offset) => ({
    x: x + offset * normal.x,
    y: y + offset * normal.y,
  }))
}

// From the nearest pin's rim; null on a page without pins.
export function pinDistance(point, pins) {
  if (!pins.length) return null
  return Math.min(
    ...pins.map(
      (pin) => Math.hypot(point.x - pin.x, point.y - pin.y) - pin.radius,
    ),
  )
}

const clearOfPins = (point) =>
  point.pinDistance === null || point.pinDistance >= PIN_CLEARANCE_PX

// Cut, not rounded: a failing 1.5999 must not read as 1.6.
const shownRatio = (ratio) => Math.floor(ratio * 1000) / 1000

const lowestFirst = (a, b) => a.ratio - b.ratio

function worstPerEdge(points) {
  const byEdge = new Map()
  for (const point of [...points].sort(lowestFirst)) {
    const key = `${point.selector} ${point.edge}`
    if (!byEdge.has(key)) byEdge.set(key, point)
  }
  return [...byEdge.values()]
}

const edgeReport = (point) => ({
  selector: point.selector,
  edge: point.edge,
  ratio: shownRatio(point.ratio),
  inside: point.inside,
  outside: point.outside,
})

// A point on the subject's own photo, line, text or cast shadow is no reading
// of its paper.
const counts = (point) => clearOfPins(point) && !point.content

export const inkLineEntry = ({ named, edge }, size) =>
  INK_LINE_EDGES.find(
    (entry) =>
      entry.element === named && entry.edge === edge && entry.size === size,
  )

// Only the reading at the entry's own scale judges; the one at scale 1 is shown.
function readsLine(point, size) {
  const entry = inkLineEntry(point, size)
  if (!entry || !clearOfPins(point)) return false
  return point.scaledLine?.scale === entry.scale
}

const keyOf = (point) => `${point.id} ${point.edge}`

// Edges with a point on the board, or one that no window could decide, but of
// which not one point could be counted.
function blindEdges({ points, undecided }, size) {
  const read = (point) => counts(point) || readsLine(point, size)
  const seen = new Set(points.filter(read).map(keyOf))
  const blind = [...points, ...undecided].filter(
    (point) => clearOfPins(point) && !seen.has(keyOf(point)),
  )
  return [
    ...new Map(
      blind.map((point) => [keyOf(point), `${point.selector} ${point.edge}`]),
    ).values(),
  ]
}

const ofEdge = (inked, points) =>
  points.filter((point) => keyOf(point) === keyOf(inked) && clearOfPins(point))

// No place of a named edge is passed over: none read at all, one on the board
// without its reading, or one that no window could decide or show.
function isUnread(inked, { points, undecided }, size) {
  const own = ofEdge(inked, points)
  const read = new Set(
    own.filter((point) => readsLine(point, size)).map((point) => point.place),
  )
  if (!read.size || ofEdge(inked, undecided).length) return true
  return own.some((point) => !read.has(point.place))
}

const entriesAt = (size) =>
  INK_LINE_EDGES.filter((entry) => entry.size === size)

// The entry covers one edge of one element: anything but one such element on the
// page, shown and measured, leaves nothing to judge.
function onlyEdge({ element, edge }, { inked, total, shown }) {
  if (total[element] !== 1 || shown[element] !== 1) return undefined
  const matches = inked.filter(
    (each) => each.named === element && each.edge === edge,
  )
  return matches.length === 1 ? matches[0] : undefined
}

// Starts from the list, not from what was measured, so that an element that is
// gone, hidden or no sheet any more cannot pass without a word.
function unreadEntries(result, size) {
  return entriesAt(size).filter((entry) => {
    const inked = onlyEdge(entry, result)
    return !inked || isUnread(inked, result, size)
  })
}

function gapsIn({ result, size }) {
  if (!result) return ['no result']
  const unread = unreadEntries(result, size).map(
    ({ element, edge }) => `no reading of the ink line on ${element} ${edge}`,
  )
  if (!result.subjects.length) return ['no subject', ...unread]
  if (!result.points.some(counts)) return ['no counted point', ...unread]
  return [
    ...blindEdges(result, size).map((edge) => `no counted point on ${edge}`),
    ...unread,
  ]
}

// The worst place decides, as with paper. The paper's own ratios are shown
// beside the line's and fail nothing here: a paper point that counts is still
// judged by the ordinary rule, on top of the line, so nothing is excused.
function inkLine(inked, points, size) {
  const own = ofEdge(inked, points)
  const readings = own.filter((point) => readsLine(point, size))
  const read = new Set(readings.map((point) => point.place)).size
  const [worst] = readings
    .map((point) => point.scaledLine)
    .sort((a, b) => a.ratio - b.ratio)
  const paper = readings.map((point) => point.ratio).sort((a, b) => a - b)
  const [faintest] = own
    .flatMap((point) => (point.line ? [point.line.ratio] : []))
    .sort((a, b) => a - b)
  return {
    selector: inked.selector,
    edge: inked.edge,
    scale: inkLineEntry(inked, size).scale,
    ratio: worst ? shownRatio(worst.ratio) : null,
    line: worst?.colour ?? null,
    outside: worst?.outside ?? null,
    ratioAtScale1: faintest === undefined ? null : shownRatio(faintest),
    paper: worst
      ? { low: shownRatio(paper[0]), high: shownRatio(paper.at(-1)) }
      : null,
    read,
    skipped: inked.places - read,
  }
}

function inkLinesOf(size, results) {
  const points = results.flatMap((result) => result.points)
  return entriesAt(size)
    .flatMap((entry) => results.map((result) => onlyEdge(entry, result)))
    .filter(Boolean)
    .map((inked) => inkLine(inked, points, size))
}

function lighterFailure(viewport, lighter) {
  const at = lighter.positions.map((spot) => `(${spot.x}, ${spot.y})`).join(' ')
  return {
    viewport,
    reason: 'board lighter than the plain light',
    text: `${lighter.count} lighter pixels, first at ${at}`,
  }
}

function edgeFailure(viewport, point) {
  const { selector, edge, ratio, inside, outside } = edgeReport(point)
  return {
    viewport,
    selector,
    edge,
    ratio,
    need: MIN_RATIO,
    fg: inside,
    bg: outside,
    text: `${edge} edge ${ratio}:1, paper ${inside} on board ${outside}`,
  }
}

function lineFailure(viewport, reading) {
  const { selector, edge, scale, ratio, line, outside } = reading
  return {
    viewport,
    selector,
    edge,
    ratio,
    need: MIN_RATIO,
    fg: line,
    bg: outside,
    text: `${edge} edge ink line ${ratio}:1 at device scale ${scale}, ${line} on board ${outside}`,
  }
}

function judgeSize(viewport, entries) {
  const results = entries.map((entry) => entry.result).filter(Boolean)
  const all = results.flatMap((result) => result.points)
  const clear = all.filter(clearOfPins)
  const points = clear.filter(counts)
  const lighter = {
    count: results.reduce((total, result) => total + result.lighter.count, 0),
    positions: results
      .flatMap((result) => result.lighter.positions)
      .slice(0, LIGHTER_POSITIONS_SHOWN),
  }
  const [worst] = [...points].sort(lowestFirst)
  const failures = worstPerEdge(
    points.filter((point) => point.ratio < MIN_RATIO),
  ).map((point) => edgeFailure(viewport, point))
  const inkLines = inkLinesOf(viewport, results)
  failures.push(
    ...inkLines
      .filter((reading) => reading.read && reading.ratio < MIN_RATIO)
      .map((reading) => lineFailure(viewport, reading)),
  )
  if (lighter.count) failures.push(lighterFailure(viewport, lighter))
  return {
    failures,
    measured: {
      viewport,
      subjects: new Set(
        results.flatMap((result) =>
          result.subjects.map((subject) => subject.selector),
        ),
      ).size,
      points: points.length,
      nearPins: all.length - clear.length,
      content: clear.length - points.length,
      undecided: results.reduce(
        (total, result) => total + result.undecided.length,
        0,
      ),
      lighter: lighter.count,
      board: results[0]?.board ?? null,
      worst: worst ? edgeReport(worst) : null,
      inkLines,
    },
  }
}

function lineSummary(reading) {
  const { selector, edge, scale, ratio, line, outside, paper } = reading
  const { read, skipped, ratioAtScale1 } = reading
  const worst = read
    ? `worst ${ratio}:1 (${line} on ${outside}), paper ${paper.low} to ${paper.high}:1`
    : 'no reading'
  const unscaled =
    ratioAtScale1 === null ? 'not read' : `worst ${ratioAtScale1}:1`
  return `${selector} ${edge} judged by its ink line at device scale ${scale}: ${worst}, ${read} places read, ${skipped} skipped, at device scale 1 ${unscaled}`
}

function sizeSummary(size) {
  const { viewport, worst, subjects, points, content, lighter, board } = size
  const { undecided } = size
  const edge = worst
    ? `worst ${worst.ratio}:1 ${worst.selector} ${worst.edge} (${worst.inside} on ${worst.outside})`
    : 'no edge measured'
  const totals = `${viewport}: ${edge}, ${subjects} subjects, ${points} points, ${content} on content, ${undecided} undecided, ${lighter} lighter px, board ${board}`
  return [totals, ...size.inkLines.map(lineSummary)].join(', ')
}

function statusOf({ failures, gaps, noSubject }) {
  if (failures.length) return 'fail'
  if (noSubject) return 'skipped'
  return gaps.length ? 'unknown' : 'pass'
}

export default {
  id: 'G17',
  title: 'Board contrast',
  verdict(parts) {
    const entries = parts.G17 || []
    const judged = SIZES.map((size) =>
      judgeSize(
        size,
        entries.filter((entry) => entry.size === size),
      ),
    )
    const missing = SIZES.filter(
      (size) => !entries.some((entry) => entry.size === size),
    ).map((size) => `${size}: not measured`)
    const gaps = [
      ...missing,
      ...entries.flatMap((entry) =>
        gapsIn(entry).map((gap) => `${entry.size}: ${gap}`),
      ),
    ]
    const failures = judged.flatMap((size) => size.failures)
    const noSubject =
      !missing.length &&
      entries.every((entry) => entry.result && !entry.result.subjects.length)
    const status = statusOf({ failures, gaps, noSubject })
    const summary =
      status === 'skipped'
        ? 'no sheet or print at any size'
        : [...judged.map((size) => sizeSummary(size.measured)), ...gaps].join(
            '; ',
          )
    return {
      status,
      summary,
      measured: judged.map((size) => size.measured),
      failures,
      manual: [],
    }
  },
}
