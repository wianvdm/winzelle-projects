// G18 finds the marks by rendering the board with and without them, everything
// on it hidden: a mark under a sheet would otherwise pass unseen, and turned
// print edges and the dithered light would make equal renders differ. The
// clearance comes from the page's geometry instead.
import { MAX_RETRIES, SECTION_IDS, SIZES } from '../gates/g18-signs-of-use.mjs'

// Chrome paints no taller capture in one piece.
const MAX_CAPTURE_PX = 16000
const REST_MS = 900

function tilesOf({ width, height }) {
  return Array.from(
    { length: Math.ceil(height / MAX_CAPTURE_PX) },
    (_, index) => {
      const top = index * MAX_CAPTURE_PX
      return { top, width, height: Math.min(MAX_CAPTURE_PX, height - top) }
    },
  )
}

// A capture taller than its window sometimes dithers the marks differently from
// one render to the next. In a window as tall as the capture they repeat.
function setWindowHeight(page, { width, height, mobile }, tall) {
  return page.send('Emulation.setDeviceMetricsOverride', {
    width,
    height: tall,
    mobile,
    deviceScaleFactor: 1,
    screenWidth: width,
    screenHeight: height,
  })
}

async function capture(page, { top, width, height }) {
  const { data } = await page.send('Page.captureScreenshot', {
    format: 'png',
    optimizeForSpeed: true,
    captureBeyondViewport: true,
    clip: { x: 0, y: top, width, height, scale: 1 },
  })
  return data
}

async function captureBoard(page, layer, tiles) {
  await page.call('g18.strip', layer)
  const shots = []
  for (const tile of tiles) shots.push(await capture(page, tile))
  return shots
}

// The changed pixels between the board with and without its marks, and how many
// pixels differ between two renders with them.
async function readPair(page, tiles) {
  const marked = await captureBoard(page, 'marked', tiles)
  const bare = await captureBoard(page, 'bare', tiles)
  const again = await captureBoard(page, 'marked', tiles)
  const reading = { differing: 0, runs: [] }
  for (const [index, tile] of tiles.entries()) {
    const shots = {
      marked: marked[index],
      bare: bare[index],
      again: again[index],
    }
    const { differing, runs } = await page.call('g18.read', shots, tile)
    reading.differing += differing
    reading.runs.push(...runs)
  }
  return reading
}

async function readUntilEqual(page, tiles) {
  let reading = await readPair(page, tiles)
  let retries = 0
  while (reading.differing && retries < MAX_RETRIES) {
    retries++
    reading = await readPair(page, tiles)
  }
  return { ...reading, retries }
}

async function measureMarks(page, { viewport }) {
  await page.call('lazyImagesLoaded')
  await page.call('settle', REST_MS)
  // Before the window grows: the sheets lie where the state left them.
  const scene = await page.call('g18.scene', SECTION_IDS)
  const tiles = tilesOf(scene.page)
  try {
    await setWindowHeight(page, viewport, tiles[0].height)
    return { ...scene, ...(await readUntilEqual(page, tiles)) }
  } finally {
    await setWindowHeight(page, viewport, viewport.height)
    await page.call('g18.restore', scene.window.top)
    // An open dialog fades in again once its animation is back.
    await page.call('settle', REST_MS)
  }
}

export default {
  gate: 'G18',
  sizes: SIZES,
  states: 'all',
  run: measureMarks,
}
