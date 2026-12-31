const DOCKET = '.wz-docket'
const FIELD = '#wz-docket-suburb'
const LONG_SUBURB = 'Lovemore Heights, Gqeberha'
const EVERY_SIZE = [1280, 1440, 390]

// A pair measures the first shown match only, so every slip, tile and print
// is named by itself.
const SLIPS = ['water', 'crack', 'paving', 'paint', 'other'].map(
  (id) => `.wz-symptom-slip[data-symptom="${id}"]`,
)
const TILES = [
  'paving',
  'walls',
  'roofs',
  'damp',
  'cracks',
  'painting',
  'kitchens',
  'plumbing',
  'pools',
  'other',
].map((id) => `.wz-tile[data-kind="${id}"]`)
const PRINTS = [
  'paving-forecourt',
  'roof-verge-paint',
  'kitchenette-l',
  'waterproof-curve',
].map((id) => `.wz-cluster .wz-opening-${id}`)

const NEIGHBOURS = ['#wz-what-title', ...SLIPS, ...TILES, '.wz-act', ...PRINTS]
const PAIRS = NEIGHBOURS.map((neighbour) => ({
  a: DOCKET,
  b: neighbour,
  sizes: EVERY_SIZE,
  states: 'all',
}))

// The lists above are only every one while the page has no more than they do.
const COUNTED = [
  { selector: '.wz-symptom-slip', listed: SLIPS.length },
  { selector: '.wz-tile', listed: TILES.length },
  { selector: '.wz-cluster .wz-print', listed: PRINTS.length },
]

async function expectAllListed(page) {
  for (const { selector, listed } of COUNTED) {
    const found = await page.evaluate(
      `document.querySelectorAll(${JSON.stringify(selector)}).length`,
    )
    if (found !== listed)
      throw new Error(
        `${found} elements match ${selector}; the pairs list ${listed}`,
      )
  }
}

// The overlap library measures the first shown match and passes a hidden side,
// so each side has to be one shown element before anything is measured.
const SIDES = [DOCKET, ...NEIGHBOURS]

async function expectEachOneShown(page) {
  const wrong =
    await page.evaluate(`${JSON.stringify(SIDES)}.flatMap((selector) => {
    const found = [...document.querySelectorAll(selector)]
    const shown = found.filter(window.__probe.shared.isShown).length
    if (found.length === 1 && shown === 1) return []
    return [selector + ' (' + found.length + ' found, ' + shown + ' shown)']
  })`)
  if (wrong.length)
    throw new Error(`not one shown element: ${wrong.join(', ')}`)
}

async function expectLongSuburb(page) {
  const value = await page.evaluate(
    `document.querySelector(${JSON.stringify(FIELD)})?.value`,
  )
  if (value !== LONG_SUBURB)
    throw new Error(`the suburb field holds ${value}, not ${LONG_SUBURB}`)
}

export default {
  gate: 'G20',
  sizes: EVERY_SIZE,
  states: ['load', 'slip-chosen', 'long-suburb'],
  async run(page, context) {
    await expectAllListed(page)
    await expectEachOneShown(page)
    if (context.state === 'long-suburb') await expectLongSuburb(page)
    return context.overlapPairs(PAIRS)
  },
}
