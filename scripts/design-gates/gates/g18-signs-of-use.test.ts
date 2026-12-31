import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

import step from '../steps/g18-signs-of-use.mjs'
import gate, {
  fullestScreen,
  layersOf,
  marksOf,
  MAX_RETRIES,
  SECTION_IDS,
  shapeDistance,
  SIZES,
  sweptCorners,
} from './g18-signs-of-use.mjs'
import type {
  G18Box,
  G18Point,
  G18Result,
  G18Run,
  G18Scene,
  G18Section,
  G18Thing,
} from './g18-signs-of-use.mjs'

const HOLE = 'radial-gradient(circle closest-side, rgba(16, 38, 58, 0.34) 0px)'
const PATCH =
  'linear-gradient(rgba(16, 38, 58, 0.055), rgba(16, 38, 58, 0.055))'
const CHIP = 'url("http://127.0.0.1:8787/board/wear-chip.svg")'
const CHIP_SIZE = { width: 16, height: 12 }
const HEIGHTS: Record<number, number> = { 1280: 800, 1440: 900, 390: 844 }
const SECTION_HEIGHT = 2000

interface Layer {
  image: string
  // Its box, from the section's top left corner.
  x: number
  y: number
  width: number
  height: number
  // Drawn smaller than its box, or not at all.
  painted?: { width: number; height: number } | null
}

const hole = (x: number, y: number): Layer => ({
  image: HOLE,
  x,
  y,
  width: 8,
  height: 8,
})

const chip = (x: number, y: number): Layer => ({
  image: CHIP,
  x,
  y,
  ...CHIP_SIZE,
})

const patch = (x: number, y: number): Layer => ({
  image: PATCH,
  x,
  y,
  width: 56,
  height: 76,
})

const rows = (box: G18Box): G18Run[] =>
  Array.from({ length: box.bottom - box.top }, (_, index) => [
    box.top + index,
    box.left,
    box.right,
  ])

function sheet(box: G18Box, more: Partial<G18Thing> = {}): G18Thing {
  const { left, top, right, bottom } = box
  return {
    selector: 'div.sheet',
    corners: [
      { x: left, y: top },
      { x: right, y: top },
      { x: right, y: bottom },
      { x: left, y: bottom },
    ],
    inDialog: false,
    travel: null,
    ...more,
  }
}

const pin = (x: number, y: number, radius = 8): G18Thing => ({
  selector: 'div.wz-pin',
  corners: [{ x, y }],
  radius,
  inDialog: false,
  travel: null,
})

const FAR_SHEET = sheet({ left: 600, top: 90, right: 640, bottom: 100 })
const FAR_PIN = pin(620, 90)

// The sections one below the other, each at a multiple of SECTION_HEIGHT.
const topOf = (id: string) => (SECTION_IDS.indexOf(id) + 1) * SECTION_HEIGHT

function sectionWith(id: string, layers: Layer[], width: number): G18Section {
  const all = (pick: (layer: Layer) => string) =>
    layers.map(pick).join(', ') || 'none'
  return {
    id,
    selector: `#${id}`,
    shown: true,
    box: { left: 0, top: topOf(id), width, height: SECTION_HEIGHT },
    background: {
      image: all((layer) => layer.image),
      size: all((layer) =>
        layer.image === CHIP ? 'auto' : `${layer.width}px ${layer.height}px`,
      ),
      x: all((layer) => `${layer.x}px`),
      y: all((layer) => `${layer.y}px`),
    },
    natural: { [CHIP]: CHIP_SIZE },
  }
}

function paintedRuns(id: string, layer: Layer) {
  if (layer.painted === null) return []
  const { width, height } = layer.painted ?? layer
  const [left, top] = [layer.x, topOf(id) + layer.y]
  return rows({ left, top, right: left + width, bottom: top + height })
}

const expectedAt = (size: number) =>
  SECTION_IDS.filter((id) => size !== 1280 || id !== 'wz-what')

// A clean page at one size: one hole in each section that carries marks there,
// apart from the layers a test puts in a section instead.
function page(
  size: number,
  layers: Record<string, Layer[]> = {},
  more: Partial<G18Result> = {},
): G18Result {
  const bySection = SECTION_IDS.map((id) => {
    const own = expectedAt(size).includes(id) ? [hole(200, 1500)] : []
    return { id, layers: layers[id] ?? own }
  })
  return {
    page: { width: size, height: 6 * SECTION_HEIGHT },
    window: { top: 0, height: HEIGHTS[size] },
    named: Object.fromEntries(
      SECTION_IDS.map((id) => [id, { total: 1, shown: 1 }]),
    ),
    sections: bySection.map(({ id, layers: own }) =>
      sectionWith(id, own, size),
    ),
    papers: [FAR_SHEET],
    seeThrough: [],
    pins: [FAR_PIN],
    runs: bySection.flatMap(({ id, layers: own }) =>
      own.flatMap((layer) => paintedRuns(id, layer)),
    ),
    differing: 0,
    retries: 0,
    ...more,
  }
}

const entryOf = (size: number, result: G18Result | null, state = 'load') => ({
  step: 'g18-signs-of-use',
  state,
  size,
  result,
})

// The verdict on one page, with clean ones at the other sizes.
function judge(size: number, result: G18Result | null) {
  const others = SIZES.filter((other) => other !== size)
  return gate.verdict({
    G18: [
      entryOf(size, result),
      ...others.map((other) => entryOf(other, page(other))),
    ],
  })
}

const reasonsOf = (size: number, result: G18Result) =>
  judge(size, result).failures.map((failure) => failure.reason)

const WORK_TOP = topOf('wz-work')
// The clean hole of #wz-work on the page.
const HOLE_BOX = {
  left: 200,
  top: WORK_TOP + 1500,
  right: 208,
  bottom: WORK_TOP + 1508,
}

describe('G18 verdict', () => {
  it('passes a clean page and measures every size', () => {
    const verdict = judge(1280, page(1280))
    expect(verdict.failures).toEqual([])
    expect(verdict.status).toBe('pass')
    expect(verdict.measured.map((size) => size.marks)).toEqual([[3], [4], [4]])
  })

  it('names state, mark, sheet and distance in one line for all states', () => {
    const near = sheet({ ...HOLE_BOX, left: 235, right: 300 })
    const result = page(1280, {}, { papers: [near] })
    const verdict = gate.verdict({
      G18: ['load', 'work-filtered'].map((state) =>
        entryOf(1280, result, state),
      ),
    })
    expect(verdict.failures).toEqual([
      {
        viewport: 1280,
        selector: '#wz-work',
        text: `hole 1 at (200, ${HOLE_BOX.top}) 8x8 in load, work-filtered`,
        reason: '27px from div.sheet (limit 28px)',
      },
    ])
    expect(verdict.measured[0].nearestSheet).toMatchObject({
      distance: 27,
      selector: 'div.sheet',
      state: 'load',
    })
  })
})

describe('G18 clearance', () => {
  it.each([
    [27, ['27px from div.sheet (limit 28px)']],
    [28, []],
  ])('judges a mark %ipx from a sheet edge', (gap, reasons) => {
    const left = HOLE_BOX.right + gap
    const papers = [sheet({ ...HOLE_BOX, left, right: left + 100 })]
    expect(reasonsOf(1280, page(1280, {}, { papers }))).toEqual(reasons)
  })

  // A square on its corner, whose left corner points at the mark.
  const turned = (gap: number) => {
    const x = HOLE_BOX.right + gap
    const y = HOLE_BOX.top + 4
    return sheet(HOLE_BOX, {
      corners: [
        { x, y },
        { x: x + 50, y: y - 50 },
        { x: x + 100, y },
        { x: x + 50, y: y + 50 },
      ],
    })
  }

  it.each([
    [27, 1],
    [28, 0],
  ])('judges a turned sheet %ipx away by its corners', (gap, count) => {
    const papers = [turned(gap)]
    expect(reasonsOf(1280, page(1280, {}, { papers }))).toHaveLength(count)
  })

  it('measures to the turned edge and not to the box around it', () => {
    // The mark lies in the empty corner of the box around the turned sheet.
    const { left, top } = HOLE_BOX
    const papers = [
      sheet(HOLE_BOX, {
        corners: [
          { x: left, y: top + 100 },
          { x: left + 100, y: top },
          { x: left + 200, y: top + 100 },
          { x: left + 100, y: top + 200 },
        ],
      }),
    ]
    expect(reasonsOf(1280, page(1280, {}, { papers }))).toEqual([])
  })

  it.each([
    [27, ['27px from the pin of div.wz-pin (limit 28px)']],
    [28, []],
  ])('judges a mark %ipx from the rim of a pin', (gap, reasons) => {
    const pins = [pin(HOLE_BOX.right + gap + 8, HOLE_BOX.top + 4)]
    expect(reasonsOf(1280, page(1280, {}, { pins }))).toEqual(reasons)
  })

  it('takes a mark under a sheet as 0px away', () => {
    const { left, top, right, bottom } = HOLE_BOX
    const papers = [
      sheet({
        left: left - 90,
        top: top - 90,
        right: right + 90,
        bottom: bottom + 90,
      }),
    ]
    expect(reasonsOf(1280, page(1280, {}, { papers }))).toEqual([
      '0px from div.sheet (limit 28px)',
    ])
  })

  it('takes a sticky sheet at every place of its travel', () => {
    const above = {
      ...HOLE_BOX,
      top: HOLE_BOX.top - 500,
      bottom: HOLE_BOX.top - 300,
    }
    const still = [sheet(above)]
    const sticky = [sheet(above, { travel: { up: 0, down: 280 } })]
    expect(reasonsOf(1280, page(1280, {}, { papers: still }))).toEqual([])
    expect(reasonsOf(1280, page(1280, {}, { papers: sticky }))).toEqual([
      '20px from div.sheet (limit 28px)',
    ])
  })

  it('judges the parts of a dialog against the marks in its window only', () => {
    const papers = [sheet(HOLE_BOX, { inDialog: true })]
    const window = { top: 0, height: 800 }
    const behind = { top: HOLE_BOX.top - 100, height: 800 }
    expect(reasonsOf(1280, page(1280, {}, { papers, window }))).toEqual([])
    const reasons = reasonsOf(1280, page(1280, {}, { papers, window: behind }))
    expect(reasons).toEqual(['0px from div.sheet (limit 28px)'])
  })

  it('names a see-through neighbour without failing it', () => {
    const near = sheet({ ...HOLE_BOX, left: 218, right: 300 })
    const { status, measured } = judge(
      1280,
      page(1280, {}, { seeThrough: [near] }),
    )
    expect(status).toBe('pass')
    expect(measured[0].seeThrough).toEqual([
      { selector: 'div.sheet', distance: 10 },
    ])
  })
})

describe("G18's phone gutter", () => {
  // Holes 4px from the window's left side, and a print that starts 1px on.
  const holes = { 'wz-work': [hole(4, 1500)] }
  const at = (size: number, left: number, layers = holes) =>
    reasonsOf(
      size,
      page(size, layers, {
        papers: [sheet({ ...HOLE_BOX, left, right: 300 })],
      }),
    )

  it('lets a pinhole in the gutter lie close to a sheet', () => {
    expect(at(390, 13)).toEqual([])
  })

  it('lets it lie close on the right as well', () => {
    const layers = { 'wz-work': [hole(374, 1500)] }
    const papers = [sheet({ ...HOLE_BOX, left: 100, right: 373 })]
    expect(reasonsOf(390, page(390, layers, { papers }))).toEqual([])
  })

  it('fails one that touches a sheet', () => {
    expect(at(390, 12)).toEqual(['touches or lies under div.sheet'])
  })

  it('keeps it 28px from a pin all the same', () => {
    const pins = [pin(12 + 27 + 8, HOLE_BOX.top + 4)]
    expect(reasonsOf(390, page(390, holes, { pins }))).toEqual([
      '27px from the pin of div.wz-pin (limit 28px)',
    ])
  })

  it('does not excuse a hole that reaches out of the gutter', () => {
    expect(at(390, 20, { 'wz-work': [hole(9, 1500)] })).toEqual([
      '3px from div.sheet (limit 28px)',
    ])
  })

  it('does not excuse another mark in the gutter', () => {
    expect(at(390, 21, { 'wz-work': [chip(0, 1500)] })).toEqual([
      '5px from div.sheet (limit 28px)',
    ])
  })

  it('has no gutter at a computer size', () => {
    expect(at(1280, 13)).toEqual(['1px from div.sheet (limit 28px)'])
  })
})

describe('G18 marks', () => {
  const square = (left: number, top: number) =>
    rows({ left, top, right: left + 2, bottom: top + 2 })

  it.each([
    ['touch at a corner', 2, 2, 1],
    ['lie one pixel apart', 3, 0, 1],
    ['lie one pixel apart across', 3, 3, 1],
    ['lie two pixels apart', 4, 0, 2],
    ['lie a knight apart', 4, 3, 2],
  ])('merges areas that %s', (_, x, y, count) => {
    const runs = [...square(10, 10), ...square(10 + x, 10 + y)]
    expect(marksOf(runs)).toHaveLength(count)
  })

  it('joins two areas through a third', () => {
    const runs = [...square(0, 0), ...square(6, 0), ...square(3, 0)]
    expect(marksOf(runs)).toHaveLength(1)
  })

  // Two holes make one mark of 8px and the shift between them.
  it.each([
    [5, [1], [0]],
    [6, [0], [1]],
  ])('takes holes %ipx apart by their full width', (shift, ...counts) => {
    const layers = {
      'wz-work': [hole(200, 1500), hole(200 + shift, 1500)],
      'wz-story': [],
      'wz-contact': [],
    }
    const { measured } = judge(1280, page(1280, layers))
    expect([measured[0].pinholes, measured[0].others]).toEqual(counts)
  })

  it('takes a small mark on another layer as no pinhole', () => {
    const faded = { ...chip(200, 1500), painted: { width: 10, height: 10 } }
    const { measured } = judge(1280, page(1280, { 'wz-work': [faded] }))
    expect(measured[0].others).toEqual([1])
  })
})

describe('G18 screens', () => {
  // Chips down #wz-work, clear of the first screen.
  const chips = (...ys: number[]) => ({
    'wz-work': ys.map((y) => chip(200, y)),
  })

  it('passes two marks on one screen that are no pinhole', () => {
    const verdict = judge(1280, page(1280, chips(100, 400)))
    expect(verdict.status).toBe('pass')
    expect(verdict.measured[0].fullestScreen?.others).toBe(2)
  })

  it('fails a third', () => {
    const [reason] = reasonsOf(1280, page(1280, chips(100, 400, 700)))
    expect(reason).toContain('3 marks that are no pinhole on one screen')
  })

  it.each([
    // From the first one's bottom row to the last one's top row.
    ['only one scroll position shows', 900, 1],
    ['no scroll position shows together', 912, 0],
  ])('judges three marks that %s', (_, last, count) => {
    const layers = chips(100, 400, last)
    expect(reasonsOf(1280, page(1280, layers))).toHaveLength(count)
  })

  it('counts a mark that is partly in', () => {
    const at = (top: number) => ({
      box: { left: 0, right: 9, top, bottom: top + 10 },
    })
    const sizes = { pageHeight: 5000, windowHeight: 800 }
    expect(fullestScreen([at(0), at(809)], sizes).marks).toHaveLength(2)
    expect(fullestScreen([at(0), at(810)], sizes).marks).toHaveLength(1)
  })

  it('scrolls no further than the page', () => {
    const marks = [100, 750].map((top) => ({
      box: { left: 0, right: 9, top, bottom: top + 10 },
    }))
    const sizes = { pageHeight: 800, windowHeight: 800 }
    expect(fullestScreen(marks, sizes)).toMatchObject({ top: 0, marks })
  })

  it.each([
    ['fails another mark', chip(200, -1300), 1],
    ['passes a pinhole', hole(200, -1300), 0],
  ])('%s on the first screen', (_, layer, count) => {
    const result = page(1440, { 'wz-what': [layer] })
    // The section starts so far down that only a mark above it comes this high.
    expect(topOf('wz-what') - 1300).toBeLessThan(HEIGHTS[1440])
    expect(reasonsOf(1440, result)).toHaveLength(count)
  })
})

describe('G18 layers', () => {
  const AREA = { left: 0, top: 100, width: 1280, height: 900 }
  const section = (background: Partial<G18Section['background']>) => ({
    ...sectionWith('wz-work', [], 1280),
    box: AREA,
    background: {
      image: HOLE,
      size: '8px 8px',
      x: '0px',
      y: '0px',
      ...background,
    },
  })

  it('places a layer from the centre and from the right', () => {
    const [first, second] = layersOf(
      section({
        image: `${HOLE}, ${CHIP}`,
        size: '8px 8px, auto',
        x: 'calc(50% - 594px), calc(100% - 77px)',
        y: '319px, 420px',
      }),
    )
    expect(first).toMatchObject({
      name: 'hole 1',
      box: { left: 42, top: 419, right: 50, bottom: 427 },
    })
    expect(second).toMatchObject({
      name: 'wear-chip.svg 2',
      box: { left: 1187, top: 520, right: 1203, bottom: 532 },
    })
  })

  it('starts a shorter list of sizes over', () => {
    const layers = layersOf(
      section({ image: `${HOLE}, ${HOLE}`, x: '0px, 20px', y: '0px, 0px' }),
    )
    expect(layers.map((layer) => layer.kind)).toEqual(['hole', 'hole'])
  })

  it.each([
    ['size', { size: 'cover' }],
    ['length', { x: '2em' }],
  ])('refuses a %s it cannot resolve', (_, background) => {
    expect(() => layersOf(section(background))).toThrow('is not supported')
  })

  it('fails a layer that changes no pixel', () => {
    const missing = { ...hole(600, 1500), painted: null }
    const layers = { 'wz-work': [hole(200, 1500), missing] }
    const { failures } = judge(1280, page(1280, layers))
    expect(failures).toMatchObject([
      {
        selector: '#wz-work',
        text: 'hole 2 in load',
        reason: 'the layer changes no pixel of its own',
      },
    ])
  })

  it('does not take a neighbour that overlaps for the layer itself', () => {
    const missing = { ...hole(204, 1503), painted: null }
    const layers = { 'wz-work': [hole(200, 1500), missing] }
    expect(reasonsOf(1280, page(1280, layers))).toEqual([
      'the layer changes no pixel of its own',
    ])
  })

  it('sees a hole inside a patch', () => {
    const layers = { 'wz-work': [patch(200, 1500), hole(204, 1504)] }
    expect(reasonsOf(1280, page(1280, layers))).toEqual([])
  })

  it('fails a picture that did not load', () => {
    const layers = {
      'wz-work': [hole(200, 1500), { ...chip(600, 1500), painted: null }],
    }
    const result = page(1280, layers)
    for (const each of result.sections) each.natural = { [CHIP]: null }
    expect(judge(1280, result).failures).toMatchObject([
      {
        text: 'wear-chip.svg 2 in load',
        reason: 'the picture of the layer did not load',
      },
    ])
  })

  it('fails changed pixels under which no layer lies', () => {
    const result = page(1280)
    const stray = rows({ left: 900, top: 5000, right: 902, bottom: 5002 })
    result.runs = [...result.runs, ...stray]
    expect(reasonsOf(1280, result)).toContain(
      '4 changed pixels under which no layer lies',
    )
  })

  // A layer below the end of the section, as when Our work is filtered.
  const below = { ...hole(200, SECTION_HEIGHT + 10), painted: null }
  const short = page(1280, { 'wz-work': [hole(200, 1500), below] })
  const long = page(1280, {
    'wz-work': [hole(200, 1500), hole(200, SECTION_HEIGHT - 90)],
  })

  it('excuses a layer that another state shows, and says so', () => {
    const { status, failures, measured, summary } = gate.verdict({
      G18: [
        entryOf(1280, long),
        entryOf(1280, short, 'work-filtered'),
        entryOf(1440, page(1440)),
        entryOf(390, page(390)),
      ],
    })
    expect(failures).toEqual([])
    expect(status).toBe('pass')
    expect(measured[0].cutOff).toEqual([
      { state: 'work-filtered', layers: ['#wz-work hole 2'] },
    ])
    expect(summary).toContain(
      '1 layers below the end of their section in work-filtered',
    )
  })

  it('fails one that lies below its section in every state', () => {
    expect(reasonsOf(1280, short)).toEqual([
      'the layer lies below the end of its section in every state',
    ])
  })
})

describe('G18 sections', () => {
  it.each([
    ['missing', { total: 0, shown: 0 }, 'the section is not on the page'],
    ['doubled', { total: 2, shown: 2 }, 'the section is on the page 2 times'],
    [
      'doubled by a hidden one',
      { total: 2, shown: 1 },
      'the section is on the page 2 times',
    ],
    ['hidden', { total: 1, shown: 0 }, 'the section is not shown'],
  ])('fails a section that is %s', (_, counts, reason) => {
    const result = page(1280)
    result.named['wz-story'] = counts
    const { status, failures } = judge(1280, result)
    expect(status).toBe('fail')
    expect(failures).toMatchObject([{ selector: '#wz-story', reason }])
  })

  it('fails a section that lost its marks', () => {
    expect(judge(1440, page(1440, { 'wz-what': [] })).failures).toMatchObject([
      { selector: '#wz-what', reason: 'the section has no mark layer' },
    ])
  })

  it('fails marks in a section that has none at that size', () => {
    const result = page(1280, { 'wz-what': [hole(200, 1500)] })
    expect(judge(1280, result).failures).toMatchObject([
      {
        selector: '#wz-what',
        reason:
          'the section has mark layers, and none belong here at this size',
      },
    ])
  })
})

describe('G18 gaps', () => {
  it.each<[string, Partial<G18Result>, string]>([
    ['no mark', { runs: [] }, 'no mark on the page'],
    ['no opaque element', { papers: [] }, 'no opaque element on the page'],
    ['no pin', { pins: [] }, 'no pin on the page'],
    [
      'renders that never agree',
      { runs: [], differing: 12, retries: 4 },
      'the renders with the marks still differ in 12 pixels after 4 retries',
    ],
  ])('is unknown with %s', (_, more, gap) => {
    const { status, summary } = judge(1280, page(1280, {}, more))
    expect(status).toBe('unknown')
    expect(summary).toContain(`1280 load: ${gap}`)
  })

  it('is unknown without marks in any section', () => {
    const none = Object.fromEntries(SECTION_IDS.map((id) => [id, []]))
    expect(judge(1280, page(1280, none)).status).toBe('unknown')
  })

  it('is unknown for an entry without a result', () => {
    const { status, summary } = judge(1280, null)
    expect(status).toBe('unknown')
    expect(summary).toContain('1280 load: no result')
  })

  it('is unknown when a size was not measured', () => {
    const G18 = [1280, 390].map((size) => entryOf(size, page(size)))
    const { status, summary } = gate.verdict({ G18 })
    expect(status).toBe('unknown')
    expect(summary).toContain('1440: not measured')
  })

  it.each([[{}], [{ G18: [] }]])('is unknown for the parts %j', (parts) => {
    expect(gate.verdict(parts).status).toBe('unknown')
  })
})

describe('G18 shapes', () => {
  const box = (left: number, top: number, side: number): G18Point[] => [
    { x: left, y: top },
    { x: left + side, y: top },
    { x: left + side, y: top + side },
    { x: left, y: top + side },
  ]

  it('is 0 for shapes that touch, cross or hold each other', () => {
    expect(shapeDistance(box(0, 0, 10), box(10, 0, 10))).toBe(0)
    expect(shapeDistance(box(0, 0, 10), box(5, 5, 10))).toBe(0)
    expect(shapeDistance(box(0, 0, 10), box(2, 2, 2))).toBe(0)
    expect(shapeDistance(box(0, 0, 10), [{ x: 5, y: 5 }])).toBe(0)
  })

  it('measures corner to corner', () => {
    expect(shapeDistance(box(0, 0, 10), box(13, 14, 5))).toBe(5)
  })

  it('leaves a thing without travel as it is', () => {
    const corners = box(0, 0, 10)
    expect(sweptCorners({ corners, travel: null })).toBe(corners)
  })
})

describe("G18's step", () => {
  const VIEWPORT = { width: 390, height: 844, mobile: true }
  const SCROLLED = 120

  function sceneOf(height: number): G18Scene {
    const { page: full, window, ...rest } = page(390)
    return {
      ...rest,
      page: { ...full, height },
      window: { ...window, top: SCROLLED },
    }
  }

  // A page that answers the step's calls, and what it was asked in order.
  // `differs` says of each pair in turn whether its two renders disagree.
  function fakePage(differs: boolean[], height = 5000) {
    const asked: string[] = []
    const tiles: unknown[] = []
    let broken = ''
    const ask = (name: string, line: string) => {
      asked.push(line)
      if (name === broken) throw new Error('broken')
    }
    const answers: Record<string, (...args: unknown[]) => unknown> = {
      'g18.scene': () => sceneOf(height),
      'g18.read': (_, tile) => {
        tiles.push(tile)
        const differing = differs.shift() ? 7 : 0
        return { differing, runs: differing ? [] : [[10, 4, 12]] }
      },
    }
    return {
      asked,
      tiles,
      breakAt: (name: string) => {
        broken = name
      },
      call: async (name: string, ...args: unknown[]) => {
        ask(name, [name, ...(name === 'g18.scene' ? [] : args)].join(' '))
        return answers[name]?.(...args) ?? null
      },
      send: async (method: string, params: unknown) => {
        const { height: tall, clip } = params as {
          height?: number
          clip?: { y: number; height: number }
        }
        ask(method, `${method} ${clip ? `${clip.y}+${clip.height}` : tall}`)
        return { data: '' }
      },
    }
  }

  // The window at its own height, the scroll position back and at rest.
  const restored = [
    'Emulation.setDeviceMetricsOverride 844',
    `g18.restore ${SCROLLED}`,
    'settle 900',
  ]

  const countOf = (asked: string[], start: string) =>
    asked.filter((line) => line.startsWith(start)).length

  it('runs in every state at every size', () => {
    expect(step).toMatchObject({ gate: 'G18', sizes: SIZES, states: 'all' })
  })

  it('renders with, without and with the marks in a window as tall as the page', async () => {
    const fake = fakePage([])
    const result = await step.run(fake, { viewport: VIEWPORT })
    expect(result).toMatchObject({
      differing: 0,
      retries: 0,
      runs: [[10, 4, 12]],
      window: { top: SCROLLED },
    })
    const from = fake.asked.indexOf('g18.scene')
    expect(fake.asked.slice(from)).toEqual([
      'g18.scene',
      'Emulation.setDeviceMetricsOverride 5000',
      'g18.strip marked',
      'Page.captureScreenshot 0+5000',
      'g18.strip bare',
      'Page.captureScreenshot 0+5000',
      'g18.strip marked',
      'Page.captureScreenshot 0+5000',
      'g18.read [object Object] [object Object]',
      ...restored,
    ])
  })

  it.each([
    ['takes a pair again that differs', 2, 2, 0],
    ['stops after the last retry', 99, MAX_RETRIES, 7],
  ])('%s', async (_, bad, retries, differing) => {
    const fake = fakePage(Array(bad).fill(true))
    const result = await step.run(fake, { viewport: VIEWPORT })
    expect(result).toMatchObject({ retries, differing })
    expect(countOf(fake.asked, 'g18.read')).toBe(retries + 1)
    expect(countOf(fake.asked, 'Page.captureScreenshot')).toBe(
      3 * (retries + 1),
    )
  })

  it('captures a page above the limit in parts', async () => {
    const fake = fakePage([], 20000)
    const result = await step.run(fake, { viewport: VIEWPORT })
    expect(countOf(fake.asked, 'Page.captureScreenshot 0+16000')).toBe(3)
    expect(countOf(fake.asked, 'Page.captureScreenshot 16000+4000')).toBe(3)
    expect(fake.tiles).toEqual([
      { top: 0, width: 390, height: 16000 },
      { top: 16000, width: 390, height: 4000 },
    ])
    expect(result.runs).toHaveLength(2)
  })

  it.each(['g18.strip', 'g18.read', 'Page.captureScreenshot'])(
    'puts the page back when %s throws',
    async (name) => {
      const fake = fakePage([])
      fake.breakAt(name)
      await expect(step.run(fake, { viewport: VIEWPORT })).rejects.toThrow(
        'broken',
      )
      expect(fake.asked.slice(-restored.length)).toEqual(restored)
    },
  )
})

describe("G18's pixels", () => {
  const INPAGE = readFileSync(
    new URL('../inpage/g18-signs-of-use.js', import.meta.url),
    'utf8',
  )
  const TILE = { top: 100, width: 4, height: 3 }
  const BOARD = [178, 197, 214, 255]

  // An image of the board, with some pixels, by index, a few levels darker.
  function image(darker: Record<number, number[]>) {
    const pixels = Array.from({ length: TILE.width * TILE.height }, (_, at) =>
      BOARD.map((level, channel) => level - (darker[at]?.[channel] ?? 0)),
    )
    return new Uint8ClampedArray(pixels.flat())
  }

  // The page's own reading of three captures, each named by its image.
  async function read(images: Record<string, Uint8ClampedArray>) {
    const functions: Record<string, (...args: unknown[]) => unknown> = {}
    const window = {
      __probe: {
        shared: {},
        extend: (_: string, extension: object) =>
          Object.assign(functions, extension),
      },
    }
    runInNewContext(INPAGE, {
      window,
      Uint8Array: { from: (name: string) => name },
      Uint32Array,
      atob: (name: string) => name,
      Blob: class {
        name: string
        constructor([name]: string[]) {
          this.name = name
        }
      },
      createImageBitmap: async ({ name }: { name: string }) => ({
        ...TILE,
        name,
      }),
      OffscreenCanvas: class {
        getContext() {
          let drawn = ''
          return {
            drawImage: ({ name }: { name: string }) => (drawn = name),
            getImageData: () => ({ data: images[drawn] }),
          }
        }
      },
    })
    const shots = { marked: 'marked', bare: 'bare', again: 'again' }
    return JSON.parse(JSON.stringify(await functions.read(shots, TILE)))
  }

  it('takes a change of 2 levels in any channel as a mark, by row', async () => {
    const marked = image({
      0: [1, 1, 1],
      2: [0, 0, 2],
      3: [2, 0, 0],
      4: [0, 9, 0],
      9: [5, 5, 5],
      11: [5, 5, 5],
    })
    const reading = await read({ marked, bare: image({}), again: marked })
    expect(reading).toEqual({
      differing: 0,
      runs: [
        [100, 2, 4],
        [101, 0, 1],
        [102, 1, 2],
        [102, 3, 4],
      ],
    })
  })

  it('gives no marks when the two renders with them differ', async () => {
    const marked = image({ 5: [9, 9, 9] })
    const again = image({ 5: [9, 9, 8] })
    expect(await read({ marked, bare: image({}), again })).toEqual({
      differing: 1,
      runs: [],
    })
  })
})
