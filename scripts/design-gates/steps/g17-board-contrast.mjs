// G17 reads real pixels, one window at a time: the board's light is fixed to
// the window, so a capture taller than the window would stretch it.
import {
  INK_LINE_EDGES,
  SIZES,
  acrossEdge,
  edgeSamples,
  inkLineEntry,
  pinDistance,
} from '../gates/g17-board-contrast.mjs'

// More than the sticky bar and a sample pair, so every point also shows below
// the bar in some window.
const WINDOW_OVERLAP_PX = 128
// Elements with an edge to read by its line. Which size that counts at is the
// verdict's to decide.
const INKED_ELEMENTS = [
  ...new Set(INK_LINE_EDGES.map((entry) => entry.element)),
]

async function capture(page) {
  const { data } = await page.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
  })
  return data
}

// The board with its section backgrounds, and the board's plain light alone.
async function strippedPair(page) {
  const pair = {}
  try {
    for (const layer of ['board', 'plain']) {
      await page.call('g17.strip', layer)
      pair[layer] = await capture(page)
    }
  } finally {
    await page.call('g17.restore')
  }
  return pair
}

// Chrome dithers gradients, so a lighter pixel must show in a second pair of
// renders too before it counts.
async function readWindow(page, samples) {
  await page.call('g17.liftBarShadows')
  const shots = {
    page: await capture(page),
    pairs: [await strippedPair(page)],
  }
  const first = await page.call('g17.read', shots, samples)
  if (!first.lighter.count) return first
  shots.pairs.push(await strippedPair(page))
  return page.call('g17.read', shots, samples)
}

function setDeviceScale(page, viewport, deviceScaleFactor) {
  const { width, height, mobile } = viewport
  return page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    mobile,
    deviceScaleFactor,
    screenWidth: width,
    screenHeight: height,
  })
}

// The page at another device scale, at rest and laid out as the sample places
// were taken from it.
async function captureAtScale(page, expected) {
  const { rest, moving } = await page.call('motion.waitForRest')
  if (!rest)
    throw new Error(`G17: the page does not rest: ${JSON.stringify(moving)}`)
  const boxes = await page.call('g17.boxes', expected.ids)
  if (JSON.stringify(boxes) !== JSON.stringify(expected.boxes))
    throw new Error('G17: the layout moved with the device scale')
  await page.call('g17.liftBarShadows')
  return capture(page)
}

// The named edges' lines read at their entry's device scale, by sample: only in
// a window that shows such an edge at the entry's size.
async function scaledLines(page, viewport, candidates) {
  const lined = candidates.filter((sample) =>
    inkLineEntry(sample, viewport.width),
  )
  if (!lined.length) return new Map()
  const { scale } = inkLineEntry(lined[0], viewport.width)
  const ids = [...new Set(lined.map((sample) => sample.id))]
  const boxes = await page.call('g17.boxes', ids)
  try {
    await setDeviceScale(page, viewport, scale)
    const shot = await captureAtScale(page, { ids, boxes })
    const readings = await page.call('g17.readLines', shot, {
      samples: lined,
      scale,
    })
    return new Map(lined.map((sample, index) => [sample, readings[index]]))
  } finally {
    // Every capture after this one, here and in later steps, is at scale 1.
    await setDeviceScale(page, viewport, 1)
    await page.call('g17.restore')
  }
}

function samplesOf({ id, selector, named, corners }, pins) {
  const inked = new Set(
    INK_LINE_EDGES.filter((entry) => entry.element === named).map(
      (entry) => entry.edge,
    ),
  )
  return edgeSamples(corners).map((sample) => ({
    ...sample,
    id,
    selector,
    pinDistance: pinDistance(sample, pins),
    ...(inked.has(sample.edge) && { named, across: acrossEdge(sample) }),
  }))
}

// Each edge read by its line, with how many places it has in all.
function inkedEdges(samples) {
  const edges = new Map()
  for (const { id, selector, named, edge, across } of samples) {
    if (!across) continue
    const places = (edges.get(`${id} ${edge}`)?.places ?? 0) + 1
    edges.set(`${id} ${edge}`, { id, selector, named, edge, places })
  }
  return [...edges.values()]
}

async function measureWindow(page, viewport) {
  const { subjects, pins, total, shown } = await page.call(
    'g17.scan',
    INKED_ELEMENTS,
  )
  const samples = subjects.flatMap((subject) => samplesOf(subject, pins))
  const standings = await page.call('g17.onBoard', samples)
  const standing = (...wanted) =>
    samples.filter((_, index) => wanted.includes(standings[index]))
  const candidates = standing('board')
  const pixels = await readWindow(page, candidates)
  const scaled = await scaledLines(page, viewport, candidates)
  return {
    subjects,
    points: pixels.points.map(({ index, ...colours }) => {
      const {
        id,
        selector,
        edge,
        x,
        y,
        pinDistance: fromPin,
        named,
        place,
      } = candidates[index]
      return {
        id,
        selector,
        edge,
        x,
        y,
        pinDistance: fromPin,
        ...(named && { named, place }),
        ...colours,
        scaledLine: scaled.get(candidates[index]),
      }
    }),
    inked: inkedEdges(samples),
    total,
    shown,
    lighter: pixels.lighter,
    board: pixels.board,
    settled: standing('board', 'offBoard'),
    // A place of a named edge that no window shows is as open as an undecided
    // one.
    undecided: [
      ...standing('undecided'),
      ...standing('outside').filter((sample) => sample.across),
    ],
  }
}

// One point of the page, whichever window shows it.
const placeOf = ({ id, edge, place }) => `${id} ${edge} ${place}`

// The points that were undecided in some window and that no window settled.
function neverSettled(views) {
  const settled = new Set(views.flatMap((view) => view.settled.map(placeOf)))
  const open = new Map(
    views
      .flatMap((view) => view.undecided)
      .filter((sample) => !settled.has(placeOf(sample)))
      .map((sample) => [placeOf(sample), sample]),
  )
  return [...open.values()].map(({ id, selector, edge, pinDistance }) => ({
    id,
    selector,
    edge,
    pinDistance,
  }))
}

// The most of each named selector that any window counted.
function mostCounted(perWindow) {
  const most = {}
  for (const [name, count] of perWindow.flatMap(Object.entries))
    most[name] = Math.max(most[name] ?? 0, count)
  return most
}

function windowTops(scrollHeight, height) {
  const last = Math.max(0, scrollHeight - height)
  const stride = height - WINDOW_OVERLAP_PX
  const tops = []
  for (let top = 0; top < last; top += stride) tops.push(top)
  return [...tops, last]
}

async function measureBoard(page, viewport) {
  await page.call('lazyImagesLoaded')
  const { scrollHeight } = await page.call('pageSize')
  const subjects = new Map()
  const points = []
  const lighter = { count: 0, positions: [] }
  const views = []
  const inked = new Map()
  let board = null
  for (const top of windowTops(scrollHeight, viewport.height)) {
    const scrolled = await page.call('scrollToY', top)
    const view = await measureWindow(page, viewport)
    views.push(view)
    for (const { id, selector } of view.subjects) subjects.set(id, { selector })
    for (const edge of view.inked) inked.set(`${edge.id} ${edge.edge}`, edge)
    const inDocument = (spot) => ({ ...spot, y: spot.y + scrolled })
    points.push(...view.points.map(inDocument))
    lighter.count += view.lighter.count
    lighter.positions.push(...view.lighter.positions.map(inDocument))
    board ??= view.board
  }
  await page.call('scrollToY', 0)
  return {
    subjects: [...subjects.values()],
    points,
    undecided: neverSettled(views),
    inked: [...inked.values()],
    total: mostCounted(views.map((view) => view.total)),
    shown: mostCounted(views.map((view) => view.shown)),
    lighter,
    board,
  }
}

export default {
  gate: 'G17',
  sizes: SIZES,
  states: ['load'],
  run: (page, { viewport }) => measureBoard(page, viewport),
}
