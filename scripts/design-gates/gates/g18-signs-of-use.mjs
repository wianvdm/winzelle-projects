// Old pinholes, patches, a chip, a dent and a paint sliver keep clear of every
// sheet and pin. Geometry and judging live here, tested without a browser.
export const SIZES = [1280, 1440, 390]
export const MAX_RETRIES = 4
// By name, so a section that lost or gained its marks cannot pass unseen.
const MARKED_SECTIONS = {
  1280: ['wz-work', 'wz-story', 'wz-contact'],
  1440: ['wz-what', 'wz-work', 'wz-story', 'wz-contact'],
  390: ['wz-what', 'wz-work', 'wz-story', 'wz-contact'],
}
export const SECTION_IDS = [...new Set(Object.values(MARKED_SECTIONS).flat())]
const CLEARANCE_PX = 28
const MERGE_PX = 1.5
const PINHOLE_MAX_PX = 13
const HOLE_LAYER_PX = 8
const MAX_OTHERS_ON_SCREEN = 2
const GUTTER = { size: 390, width: 16 }
// Chrome paints a layer on whole pixels, up to half a pixel from its box.
const SNAP_PX = 0.5
// The last scroll position that still shows a mark leaves a sliver of it.
const LEAST_SHOWN_PX = 0.01
const LENGTH_TERM = /([+-])?\s*([\d.]+)(px|%)/g

const DECIMALS = 1000
// From a pixel's corner to its middle.
const HALF_PIXEL = 0.5

const round = (value) => Math.round(value * DECIMALS) / DECIMALS

// ---------- background layers ----------

// Separators inside a function part nothing.
function splitOutside(text, separator) {
  const parts = ['']
  let depth = 0
  for (const char of text) {
    if (char === '(') depth++
    if (char === ')') depth--
    if (char === separator && !depth) parts.push('')
    else parts[parts.length - 1] += char
  }
  return parts.map((part) => part.trim()).filter(Boolean)
}

function resolveLength(text, basis) {
  let total = 0
  const rest = text.replace(LENGTH_TERM, (_, sign, number, unit) => {
    const length = unit === '%' ? (number / 100) * basis : Number(number)
    total += sign === '-' ? -length : length
    return ''
  })
  if (rest.replace(/calc|[()\s]/g, ''))
    throw new Error(`background length is not supported: ${text}`)
  return total
}

// Null when the layer takes the size of a picture that did not load.
function layerSize(size, natural, box) {
  if (size === 'auto') return natural
  const [width, height] = splitOutside(size, ' ')
  if (!height) throw new Error(`background size is not supported: ${size}`)
  return {
    width: resolveLength(width, box.width),
    height: resolveLength(height, box.height),
  }
}

function layerKind(image, size) {
  if (image.startsWith('url(')) return /([^/]+)"\)$/.exec(image)[1]
  if (image.startsWith('linear-gradient(')) return 'patch'
  const isHole =
    image.startsWith('radial-gradient(') &&
    size.width === HOLE_LAYER_PX &&
    size.height === HOLE_LAYER_PX
  return isHole ? 'hole' : 'gradient'
}

// Every background layer of a section with its box in page coordinates, from
// the computed values. `natural` holds the size of each picture by its url().
export function layersOf({ id, selector, box, background, natural }) {
  if (background.image === 'none') return []
  const list = (text) => splitOutside(text, ',')
  const [sizes, xs, ys] = [background.size, background.x, background.y].map(
    list,
  )
  // A shorter list starts over, as in CSS.
  const nth = (values, index) => values[index % values.length]
  return list(background.image).map((image, index) => {
    const own = image.startsWith('url(') ? natural[image] : box
    const size = layerSize(nth(sizes, index), own, box)
    const kind = layerKind(image, size)
    const name = `${kind} ${index + 1}`
    const layer = { section: id, selector, kind, name }
    if (!size) return { ...layer, box: null }
    const left =
      box.left + resolveLength(nth(xs, index), box.width - size.width)
    const top =
      box.top + resolveLength(nth(ys, index), box.height - size.height)
    return {
      ...layer,
      box: { left, top, right: left + size.width, bottom: top + size.height },
      // Our work is shorter while it is filtered, and ends above its last marks.
      cutOff: top + SNAP_PX >= box.top + box.height,
    }
  })
}

// ---------- marks ----------

// A run is a row of changed pixels, [y, from, to), as squares on the page.
const runBox = ([y, from, to]) => ({
  left: from,
  top: y,
  right: to,
  bottom: y + 1,
})

const boxGap = (a, b) =>
  Math.hypot(
    Math.max(0, b.left - a.right, a.left - b.right),
    Math.max(0, b.top - a.bottom, a.top - b.bottom),
  )

// The first run's mark. Touching pixels, corners included, are 0 apart, so one
// distance covers the 8-connected area and the merge.
function gather(first, remaining, rows) {
  const mark = [first]
  const reach = Math.ceil(MERGE_PX)
  // The list grows while it is walked.
  for (const run of mark) {
    const near = Array.from({ length: 2 * reach + 1 }, (_, index) =>
      rows.get(run[0] - reach + index),
    )
      .flatMap((row) => row ?? [])
      .filter((other) => boxGap(runBox(run), runBox(other)) <= MERGE_PX)
    mark.push(...near.filter((other) => remaining.delete(other)))
  }
  return mark
}

export function marksOf(runs) {
  const rows = Map.groupBy(runs, ([y]) => y)
  const remaining = new Set(runs)
  const marks = []
  for (const run of runs)
    if (remaining.delete(run)) marks.push(gather(run, remaining, rows))
  return marks
}

function boxOf(runs) {
  const boxes = runs.map(runBox)
  return {
    left: Math.min(...boxes.map((box) => box.left)),
    top: Math.min(...boxes.map((box) => box.top)),
    right: Math.max(...boxes.map((box) => box.right)),
    bottom: Math.max(...boxes.map((box) => box.bottom)),
  }
}

const holdsPixel = (box, x, y) =>
  x + HALF_PIXEL > box.left - SNAP_PX &&
  x + HALF_PIXEL < box.right + SNAP_PX &&
  y + HALF_PIXEL > box.top - SNAP_PX &&
  y + HALF_PIXEL < box.bottom + SNAP_PX

const surrounds = (outer, inner) =>
  outer.left <= inner.left &&
  outer.top <= inner.top &&
  outer.right >= inner.right &&
  outer.bottom >= inner.bottom

const pixelsOf = (runs) =>
  runs.flatMap(([y, from, to]) =>
    Array.from({ length: to - from }, (_, index) => ({ x: from + index, y })),
  )

// The layers under a mark, those that a pixel of it proves painted, and the
// pixels under which no layer lies. A pixel where two layers overlap proves
// neither, unless one lies wholly inside the other, as a hole does in a patch.
function layersUnder(runs, box, layers) {
  const near = layers.filter(
    (layer) => layer.box && boxGap(layer.box, box) <= SNAP_PX,
  )
  const under = new Set()
  const seen = new Set()
  let loose = 0
  for (const { x, y } of pixelsOf(runs)) {
    const holding = near.filter((layer) => holdsPixel(layer.box, x, y))
    if (!holding.length) loose++
    for (const layer of holding) under.add(layer)
    const proven = holding.filter((layer) =>
      holding.every((other) => surrounds(other.box, layer.box)),
    )
    for (const layer of proven) seen.add(layer)
  }
  return { under: [...under], seen: [...seen], loose }
}

function markName(under, box) {
  const at = `at (${box.left}, ${box.top}) ${box.right - box.left}x${box.bottom - box.top}`
  if (!under.length) return at
  const layers = under.map((layer) => layer.name).join(', ')
  return `${layers} ${at}`
}

function describeMark(runs, layers) {
  const box = boxOf(runs)
  const { under, seen, loose } = layersUnder(runs, box, layers)
  const across = Math.max(box.right - box.left, box.bottom - box.top)
  return {
    runs,
    box,
    seen,
    loose,
    selector: under.length ? under[0].selector : 'body',
    name: markName(under, box),
    // The faded dent can look smaller than 13px, so the layer decides too.
    pinhole:
      across <= PINHOLE_MAX_PX &&
      under.length > 0 &&
      under.every((layer) => layer.kind === 'hole'),
  }
}

// ---------- clearance ----------

const edgesOf = (corners) =>
  corners.map((from, index) => [from, corners[(index + 1) % corners.length]])

function pointToEdge(point, [from, to]) {
  const along = { x: to.x - from.x, y: to.y - from.y }
  const length = along.x ** 2 + along.y ** 2
  const share = length
    ? ((point.x - from.x) * along.x + (point.y - from.y) * along.y) / length
    : 0
  const held = Math.min(1, Math.max(0, share))
  return Math.hypot(
    point.x - from.x - held * along.x,
    point.y - from.y - held * along.y,
  )
}

// Whether a line along one of a's edges parts the two shapes.
function isParted(a, b) {
  return edgesOf(a).some(([from, to]) => {
    const across = ({ x, y }) => x * (to.y - from.y) - y * (to.x - from.x)
    const [own, others] = [a.map(across), b.map(across)]
    return (
      Math.max(...own) < Math.min(...others) ||
      Math.max(...others) < Math.min(...own)
    )
  })
}

// Between two convex shapes; a single point counts as one.
export function shapeDistance(a, b) {
  if (!isParted(a, b) && !isParted(b, a)) return 0
  const toEdges = (points, shape) =>
    points.flatMap((point) =>
      edgesOf(shape).map((edge) => pointToEdge(point, edge)),
    )
  return Math.min(...toEdges(a, b), ...toEdges(b, a))
}

function boundsOf(corners, margin = 0) {
  const [xs, ys] = [corners.map(({ x }) => x), corners.map(({ y }) => y)]
  return {
    left: Math.min(...xs) - margin,
    top: Math.min(...ys) - margin,
    right: Math.max(...xs) + margin,
    bottom: Math.max(...ys) + margin,
  }
}

const cornersOfBox = ({ left, top, right, bottom }) => [
  { x: left, y: top },
  { x: right, y: top },
  { x: right, y: bottom },
  { x: left, y: bottom },
]

// A sticky thing passes every place between the ends of its travel while the
// page scrolls.
export function sweptCorners({ corners, travel }) {
  if (!travel) return corners
  const bounds = boundsOf(corners)
  return cornersOfBox({
    ...bounds,
    top: bounds.top - travel.up,
    bottom: bounds.bottom + travel.down,
  })
}

function obstacleOf(thing) {
  const corners = sweptCorners(thing)
  const radius = thing.radius ?? 0
  return { ...thing, corners, radius, box: boundsOf(corners, radius) }
}

function clearance({ runs }, { corners, radius, box }) {
  let nearest = Infinity
  for (const run of runs) {
    const square = runBox(run)
    if (boxGap(square, box) >= nearest) continue
    const distance = shapeDistance(cornersOfBox(square), corners) - radius
    nearest = Math.min(nearest, Math.max(0, distance))
  }
  // Rounded so that a turned edge at 28px does not fail on its last decimals.
  return round(nearest)
}

const isInWindow = (box, { top, height }) =>
  box.top < top + height && box.bottom > top

// An open dialog stands still over the window, and the page under it does not
// scroll, so its parts face only the marks the window holds.
const faces = (obstacle, mark, window) =>
  !obstacle.inDialog || isInWindow(mark.box, window)

function nearestTo(mark, obstacles, window) {
  const byGap = obstacles
    .filter((obstacle) => faces(obstacle, mark, window))
    .map((obstacle) => ({ obstacle, gap: boxGap(mark.box, obstacle.box) }))
    .sort((a, b) => a.gap - b.gap)
  let nearest = null
  for (const { obstacle, gap } of byGap) {
    if (nearest && gap >= nearest.distance) break
    const distance = clearance(mark, obstacle)
    if (!nearest || distance < nearest.distance)
      nearest = { distance, selector: obstacle.selector }
  }
  return nearest
}

// ---------- screens ----------

// The scroll position that shows the most marks. Such a window can always be
// moved down until one of them is about to leave it at the top.
export function fullestScreen(marks, { pageHeight, windowHeight }) {
  const last = Math.max(0, pageHeight - windowHeight)
  const screens = marks.map(({ box }) => {
    const top = Math.min(last, box.bottom - LEAST_SHOWN_PX)
    const window = { top, height: windowHeight }
    return {
      top: Math.floor(top),
      marks: marks.filter((mark) => isInWindow(mark.box, window)),
    }
  })
  return screens.reduce(
    (fullest, screen) =>
      screen.marks.length > fullest.marks.length ? screen : fullest,
    { top: 0, marks: [] },
  )
}

// ---------- one run ----------

const isInGutter = ({ box }, { size, pageWidth }) =>
  size === GUTTER.size &&
  (box.right <= GUTTER.width || box.left >= pageWidth - GUTTER.width)

function sheetReason(mark, { distance, selector }) {
  if (mark.exempt)
    return distance > 0 ? null : `touches or lies under ${selector}`
  if (distance >= CLEARANCE_PX) return null
  return `${distance}px from ${selector} (limit ${CLEARANCE_PX}px)`
}

const pinReason = ({ distance, selector }) =>
  distance >= CLEARANCE_PX
    ? null
    : `${distance}px from the pin of ${selector} (limit ${CLEARANCE_PX}px)`

function markFailures(mark, windowHeight) {
  const reasons = [
    mark.toSheet && sheetReason(mark, mark.toSheet),
    mark.toPin && pinReason(mark.toPin),
    mark.loose && `${mark.loose} changed pixels under which no layer lies`,
    !mark.pinhole &&
      mark.box.top < windowHeight &&
      'no pinhole, yet on the first screen',
  ]
  return reasons
    .filter(Boolean)
    .map((reason) => ({ selector: mark.selector, name: mark.name, reason }))
}

function screenFailures({ top, marks }) {
  if (marks.length <= MAX_OTHERS_ON_SCREEN) return []
  return [
    {
      selector: 'body',
      name: marks.map((mark) => `${mark.selector} ${mark.name}`).join('; '),
      reason: `${marks.length} marks that are no pinhole on one screen, scrolled to ${top} (limit ${MAX_OTHERS_ON_SCREEN})`,
    },
  ]
}

function sectionReason({ total, shown }, layers) {
  if (!total) return 'the section is not on the page'
  if (total > 1) return `the section is on the page ${total} times`
  if (!shown) return 'the section is not shown'
  return layers.length ? null : 'the section has no mark layer'
}

function sectionFailures(size, { named }, layers) {
  const expected = MARKED_SECTIONS[size]
  const ofSection = Map.groupBy(layers, (layer) => layer.section)
  const broken = expected.map((id) => ({
    selector: `#${id}`,
    name: 'section',
    reason: sectionReason(named[id], ofSection.get(id) ?? []),
  }))
  const unexpected = [...ofSection]
    .filter(([id]) => !expected.includes(id))
    .map(([, [{ selector }]]) => ({
      selector,
      name: 'section',
      reason: 'the section has mark layers, and none belong here at this size',
    }))
  return [...broken.filter(({ reason }) => reason), ...unexpected]
}

function layerFailures(layers, marks) {
  const seen = new Set(marks.flatMap((mark) => mark.seen))
  return layers
    .filter((layer) => !seen.has(layer) && !layer.cutOff)
    .map((layer) => ({
      selector: layer.selector,
      name: layer.name,
      reason: layer.box
        ? 'the layer changes no pixel of its own'
        : 'the picture of the layer did not load',
    }))
}

function gapsIn({ result }) {
  if (!result) return ['no result']
  const { differing, retries, runs, papers, pins } = result
  if (differing)
    return [
      `the renders with the marks still differ in ${differing} pixels after ${retries} retries`,
    ]
  return [
    !runs.length && 'no mark on the page',
    !papers.length && 'no opaque element on the page',
    !pins.length && 'no pin on the page',
  ].filter(Boolean)
}

function readMarks(size, result, layers) {
  const papers = result.papers.map(obstacleOf)
  const pins = result.pins.map(obstacleOf)
  return marksOf(result.runs).map((runs) => {
    const mark = describeMark(runs, layers)
    return {
      ...mark,
      exempt:
        mark.pinhole &&
        isInGutter(mark, { size, pageWidth: result.page.width }),
      toSheet: nearestTo(mark, papers, result.window),
      toPin: nearestTo(mark, pins, result.window),
    }
  })
}

// What only partly covers the board is no sheet, but close to a mark it is
// named, so that a person can judge it.
function seeThroughNear(marks, { seeThrough, window }) {
  return seeThrough.map(obstacleOf).flatMap((thing) => {
    const [distance] = marks
      .map((mark) => nearestTo(mark, [thing], window)?.distance ?? Infinity)
      .sort((a, b) => a - b)
    return distance < CLEARANCE_PX
      ? [{ selector: thing.selector, distance }]
      : []
  })
}

const NOTHING_JUDGED = {
  marks: [],
  failures: [],
  seeThrough: [],
  cutOff: [],
  inSection: [],
  retries: 0,
  screen: { top: 0, marks: [] },
}

const namesOf = (layers) =>
  layers.map(({ selector, name }) => ({ selector, name }))

function judgeRun({ state, size, result }) {
  const run = { ...NOTHING_JUDGED, state, size }
  if (!result) return run
  const layers = result.sections
    .filter((section) => section.shown)
    .flatMap(layersOf)
  const marks = readMarks(size, result, layers)
  const others = marks.filter((mark) => !mark.pinhole)
  const { height: windowHeight } = result.window
  const screen = fullestScreen(others, {
    pageHeight: result.page.height,
    windowHeight,
  })
  return {
    ...run,
    marks,
    screen,
    retries: result.retries,
    seeThrough: seeThroughNear(marks, result),
    cutOff: namesOf(layers.filter((layer) => layer.cutOff)),
    inSection: namesOf(layers.filter((layer) => !layer.cutOff)),
    // Without a mark there is nothing to judge, which is a gap and no failure.
    failures: marks.length
      ? [
          ...sectionFailures(size, result, layers),
          ...layerFailures(layers, marks),
          ...marks.flatMap((mark) => markFailures(mark, windowHeight)),
          ...screenFailures(screen),
        ]
      : [],
  }
}

// ---------- by size ----------

const layerKey = ({ selector, name }) => `${selector} ${name}`

// A layer below the end of its section in every state is never painted.
function neverPainted(runs) {
  const painted = new Set(runs.flatMap((run) => run.inSection).map(layerKey))
  return runs.flatMap((run) =>
    run.cutOff
      .filter((layer) => !painted.has(layerKey(layer)))
      .map((layer) => ({
        ...layer,
        state: run.state,
        reason: 'the layer lies below the end of its section in every state',
      })),
  )
}

// One line for a fault that several states share.
function failuresOf(viewport, runs) {
  const found = [
    ...runs.flatMap((run) =>
      run.failures.map((failure) => ({ ...failure, state: run.state })),
    ),
    ...neverPainted(runs),
  ]
  const alike = Map.groupBy(found, ({ selector, name, reason }) =>
    [selector, name, reason].join('\n'),
  )
  return [...alike.values()].map((same) => {
    const [{ selector, name, reason }] = same
    const states = same.map((failure) => failure.state).join(', ')
    return { viewport, selector, text: `${name} in ${states}`, reason }
  })
}

function closest(runs, distanceOf) {
  const all = runs.flatMap((run) =>
    run.marks.flatMap((mark) => {
      const nearest = distanceOf(mark)
      if (!nearest) return []
      const name = `${mark.selector} ${mark.name}`
      return [{ ...nearest, mark: name, state: run.state }]
    }),
  )
  return all.reduce(
    (best, one) => (!best || one.distance < best.distance ? one : best),
    null,
  )
}

function closestSeeThrough(runs) {
  const nearest = new Map()
  for (const { selector, distance } of runs.flatMap((run) => run.seeThrough))
    nearest.set(selector, Math.min(distance, nearest.get(selector) ?? Infinity))
  return [...nearest].map(([selector, distance]) => ({ selector, distance }))
}

// The counts of all states, one number when they agree.
const countsOf = (runs, filter) => [
  ...new Set(runs.map((run) => run.marks.filter(filter).length)),
]

function measureSize(viewport, runs) {
  const fullest = runs.reduce(
    (most, run) =>
      !most || run.screen.marks.length > most.screen.marks.length ? run : most,
    null,
  )
  return {
    viewport,
    states: runs.length,
    marks: countsOf(runs, () => true),
    pinholes: countsOf(runs, (mark) => mark.pinhole),
    others: countsOf(runs, (mark) => !mark.pinhole),
    nearestSheet: closest(runs, (mark) => !mark.exempt && mark.toSheet),
    nearestSheetToGutter: closest(runs, (mark) => mark.exempt && mark.toSheet),
    nearestPin: closest(runs, (mark) => mark.toPin),
    fullestScreen: fullest && {
      others: fullest.screen.marks.length,
      top: fullest.screen.top,
      state: fullest.state,
    },
    cutOff: runs
      .filter((run) => run.cutOff.length)
      .map((run) => ({ state: run.state, layers: run.cutOff.map(layerKey) })),
    retries: runs.reduce((total, run) => total + run.retries, 0),
    seeThrough: closestSeeThrough(runs),
  }
}

const nearestText = (what, nearest) =>
  nearest
    ? `nearest ${what} ${nearest.distance}px (${nearest.mark} to ${nearest.selector}, ${nearest.state})`
    : `no distance to a ${what}`

function sizeSummary(size) {
  if (!size.states) return `${size.viewport}: no state`
  const count = (counts) => counts.join(' or ')
  const { fullestScreen: screen, nearestSheetToGutter: gutter } = size
  return [
    `${size.viewport}: ${size.states} states, ${count(size.marks)} marks (${count(size.pinholes)} pinholes, ${count(size.others)} others)`,
    nearestText('sheet', size.nearestSheet),
    ...(gutter ? [nearestText('sheet to a gutter hole', gutter)] : []),
    nearestText('pin', size.nearestPin),
    `at most ${screen.others} others on a screen (${screen.state}, scrolled to ${screen.top})`,
    ...size.cutOff.map(
      ({ state, layers }) =>
        `${layers.length} layers below the end of their section in ${state}`,
    ),
    `${size.retries} retries`,
    `${size.seeThrough.length} see-through elements within ${CLEARANCE_PX}px`,
  ].join(', ')
}

export default {
  id: 'G18',
  title: 'Signs of use',
  verdict(parts) {
    const entries = parts.G18 || []
    const gaps = [
      ...SIZES.filter(
        (size) => !entries.some((entry) => entry.size === size),
      ).map((size) => `${size}: not measured`),
      ...entries.flatMap((entry) =>
        gapsIn(entry).map((gap) => `${entry.size} ${entry.state}: ${gap}`),
      ),
    ]
    const runs = entries.map(judgeRun)
    const bySize = SIZES.map((size) => ({
      size,
      runs: runs.filter((run) => run.size === size),
    }))
    const measured = bySize.map(({ size, runs: own }) => measureSize(size, own))
    const failures = bySize.flatMap(({ size, runs: own }) =>
      failuresOf(size, own),
    )
    const withoutFailure = gaps.length ? 'unknown' : 'pass'
    return {
      status: failures.length ? 'fail' : withoutFailure,
      summary: [...measured.map(sizeSummary), ...gaps].join('; '),
      measured,
      failures,
      manual: [],
    }
  },
}
