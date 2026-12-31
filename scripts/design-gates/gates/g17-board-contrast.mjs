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

// Edges with a point on the board, or one that no window could decide, but of
// which not one point could be counted.
function blindEdges({ points, undecided }) {
  const keyOf = (point) => `${point.id} ${point.edge}`
  const seen = new Set(points.filter(counts).map(keyOf))
  const blind = [...points, ...undecided].filter(
    (point) => clearOfPins(point) && !seen.has(keyOf(point)),
  )
  return [
    ...new Map(
      blind.map((point) => [keyOf(point), `${point.selector} ${point.edge}`]),
    ).values(),
  ]
}

function gapsIn({ result }) {
  if (!result) return ['no result']
  if (!result.subjects.length) return ['no subject']
  if (!result.points.some(counts)) return ['no counted point']
  return blindEdges(result).map((edge) => `no counted point on ${edge}`)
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
    },
  }
}

function sizeSummary(size) {
  const { viewport, worst, subjects, points, content, lighter, board } = size
  const { undecided } = size
  const edge = worst
    ? `worst ${worst.ratio}:1 ${worst.selector} ${worst.edge} (${worst.inside} on ${worst.outside})`
    : 'no edge measured'
  return `${viewport}: ${edge}, ${subjects} subjects, ${points} points, ${content} on content, ${undecided} undecided, ${lighter} lighter px, board ${board}`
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
