// G17 reads real pixels, one window at a time: the board's light is fixed to
// the window, so a capture taller than the window would stretch it.
import {
  SIZES,
  edgeSamples,
  pinDistance,
} from '../gates/g17-board-contrast.mjs'

// More than the sticky bar and a sample pair, so every point also shows below
// the bar in some window.
const WINDOW_OVERLAP_PX = 128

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

async function measureWindow(page) {
  const { subjects, pins } = await page.call('g17.scan')
  const samples = subjects.flatMap((subject) =>
    edgeSamples(subject.corners).map((sample) => ({
      ...sample,
      id: subject.id,
      selector: subject.selector,
      pinDistance: pinDistance(sample, pins),
    })),
  )
  const standings = await page.call('g17.onBoard', samples)
  const standing = (...wanted) =>
    samples.filter((_, index) => wanted.includes(standings[index]))
  const candidates = standing('board')
  const pixels = await readWindow(page, candidates)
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
      } = candidates[index]
      return { id, selector, edge, x, y, pinDistance: fromPin, ...colours }
    }),
    lighter: pixels.lighter,
    board: pixels.board,
    settled: standing('board', 'offBoard'),
    undecided: standing('undecided'),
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

function windowTops(scrollHeight, height) {
  const last = Math.max(0, scrollHeight - height)
  const stride = height - WINDOW_OVERLAP_PX
  const tops = []
  for (let top = 0; top < last; top += stride) tops.push(top)
  return [...tops, last]
}

async function measureBoard(page, { height }) {
  await page.call('lazyImagesLoaded')
  const { scrollHeight } = await page.call('pageSize')
  const subjects = new Map()
  const points = []
  const lighter = { count: 0, positions: [] }
  const views = []
  let board = null
  for (const top of windowTops(scrollHeight, height)) {
    const scrolled = await page.call('scrollToY', top)
    const view = await measureWindow(page)
    views.push(view)
    for (const { id, selector } of view.subjects) subjects.set(id, { selector })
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
