import { describe, expect, it } from 'vitest'

import gate, {
  INK_LINE_EDGES,
  SIZES,
  acrossEdge,
  edgeSamples,
  pinDistance,
  type G17Entry,
  type G17Point,
  type G17Result,
} from './g17-board-contrast.mjs'

function point(overrides: Partial<G17Point> = {}): G17Point {
  return {
    id: 1,
    content: false,
    selector: 'div.sheet',
    edge: 'left',
    ratio: 1.7,
    inside: '#ffffff',
    outside: '#b2c5d6',
    pinDistance: null,
    ...overrides,
  }
}

const docketTop = {
  id: 2,
  named: '.wz-docket',
  selector: 'div.wz-docket',
  edge: 'top',
}

// The line's reading at device scale 2, the one that judges.
const scaledLine = (ratio: number, scale = 2) => ({
  scale,
  ratio,
  colour: '#102e44',
  outside: '#b2c5d6',
})

// The bar's tag paper inside the edge, the line's readings beside it.
const lined = (ratio: number, overrides: Partial<G17Point> = {}) =>
  point({
    ...docketTop,
    place: 0,
    content: true,
    ratio: 1.58,
    inside: '#edf3f7',
    line: { ratio: 1.5, colour: '#8599a8' },
    scaledLine: scaledLine(ratio),
    ...overrides,
  })

const unlined = (overrides: Partial<G17Point> = {}) =>
  lined(1, { line: undefined, scaledLine: undefined, ...overrides })

// The phone page's one docket, shown and read, as G17's entry asks of it.
function withDocket(result: G17Result): G17Result {
  return {
    ...result,
    subjects: [...result.subjects, { selector: docketTop.selector }],
    points: [...result.points, lined(7)],
    inked: [{ ...docketTop, places: 3 }],
    total: { '.wz-docket': 1 },
    shown: { '.wz-docket': 1 },
  }
}

// A page at 390 gets its docket unless the test says what was inked, or the
// page has no sheet at all.
function entry(size: number, result: Partial<G17Result> = {}): G17Entry {
  const page: G17Result = {
    subjects: [{ selector: 'div.sheet' }],
    points: [point()],
    undecided: [],
    inked: [],
    total: {},
    shown: {},
    lighter: { count: 0, positions: [] },
    board: '#b2c5d6',
    ...result,
  }
  const needsDocket = size === 390 && !result.inked && !!page.subjects.length
  return {
    step: 'g17-board-contrast',
    state: 'load',
    size,
    result: needsDocket ? withDocket(page) : page,
  }
}

const verdict = (...entries: G17Entry[]) => gate.verdict({ G17: entries })

// The given entry at 1280 beside clean entries at the other two sizes.
const at1280 = (result: Partial<G17Result>) =>
  verdict(entry(1280, result), entry(1440), entry(390))

const nothing = { subjects: [], points: [] }

const undecided = (edge: string, pinDistance: number | null = null) => ({
  id: 1,
  selector: 'div.sheet',
  edge,
  pinDistance,
})

describe('G17 Board contrast', () => {
  it.each([
    [1.59, 'fail'],
    [1.5999, 'fail'],
    [1.6, 'pass'],
  ])('judges a ratio of %s as %s', (ratio, status) => {
    expect(at1280({ points: [point({ ratio })] }).status).toBe(status)
  })

  it('never shows a failing ratio as the threshold', () => {
    const { failures } = at1280({ points: [point({ ratio: 1.5999 })] })
    expect(failures[0].ratio).toBe(1.599)
  })

  it('fails on one lighter pixel and says where', () => {
    const result = at1280({
      lighter: { count: 1, positions: [{ x: 3, y: 4 }] },
    })
    expect(result.status).toBe('fail')
    expect(result.failures[0]).toMatchObject({
      viewport: 1280,
      text: '1 lighter pixels, first at (3, 4)',
    })
  })

  it.each([
    [9.9, 'pass'],
    [10, 'fail'],
  ])('at %spx from a pin a bad point gives %s', (distance, status) => {
    const bad = point({ ratio: 1.2, pinDistance: distance })
    expect(at1280({ points: [point(), bad] }).status).toBe(status)
  })

  it('names the worst edge of each size', () => {
    const result = at1280({
      points: [
        point({ ratio: 1.9 }),
        point({ selector: 'figure.print', edge: 'top', ratio: 1.62 }),
      ],
    })
    expect(result.measured[0].worst).toMatchObject({
      selector: 'figure.print',
      edge: 'top',
      ratio: 1.62,
    })
    expect(result.summary).toContain(
      '1280: worst 1.62:1 figure.print top (#ffffff on #b2c5d6)',
    )
    expect(result.summary).toContain('390: worst 1.7:1 div.sheet left')
  })

  const onContent = (edge: string) => point({ edge, content: true, ratio: 1 })

  it('leaves a point on content out of the contrast and counts it', () => {
    const result = at1280({ points: [point(), onContent('left')] })
    expect(result.status).toBe('pass')
    expect(result.measured[0]).toMatchObject({ points: 1, content: 1 })
    expect(result.summary).toContain('1 points, 1 on content')
  })

  it('cannot pass with an edge of which no point counts, and names it', () => {
    const result = at1280({
      points: [point(), onContent('top'), onContent('top')],
    })
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain('1280: no counted point on div.sheet top')
  })

  it('tells apart two subjects with one selector', () => {
    const other = point({ id: 2, content: true })
    expect(at1280({ points: [point(), other] }).status).toBe('unknown')
  })

  it('keeps a failure beside an edge of which no point counts', () => {
    const result = at1280({
      points: [point({ ratio: 1.2 }), onContent('top')],
    })
    expect(result.status).toBe('fail')
  })

  it('counts the points no window settled, per size', () => {
    const result = at1280({
      undecided: [undecided('left'), undecided('left')],
    })
    expect(result.status).toBe('pass')
    expect(result.measured.map((size) => size.undecided)).toEqual([2, 0, 0])
    expect(result.summary).toContain('0 on content, 2 undecided')
  })

  it('cannot pass with an edge of only undecided points, and names it', () => {
    const result = at1280({ undecided: [undecided('bottom')] })
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(
      '1280: no counted point on div.sheet bottom',
    )
  })

  it('keeps a failure beside an edge of only undecided points', () => {
    const result = at1280({
      points: [point({ ratio: 1.2 })],
      undecided: [undecided('bottom')],
    })
    expect(result.status).toBe('fail')
  })

  it('asks no counted point of an undecided point beside a pin', () => {
    const result = at1280({ undecided: [undecided('bottom', 0)] })
    expect(result.status).toBe('pass')
    expect(result.measured[0].undecided).toBe(1)
  })

  it('judges every entry of a size', () => {
    const result = verdict(
      entry(1280),
      entry(1280, { points: [point({ ratio: 1.3 })] }),
      entry(1440),
      entry(390),
    )
    expect(result.status).toBe('fail')
    expect(result.measured[0].points).toBe(2)
  })

  it.each([
    ['a missing size', [entry(1280), entry(1440)]],
    [
      'a null result',
      [entry(1280), entry(1440), { ...entry(390), result: null }],
    ],
    [
      'no counted point',
      [entry(1280), entry(1440), entry(390, { points: [] })],
    ],
    [
      'only points beside pins',
      [
        entry(1280),
        entry(1440),
        entry(390, { points: [point({ pinDistance: 0 })] }),
      ],
    ],
    [
      'a second entry without subjects',
      [...SIZES.map((size) => entry(size)), entry(390, nothing)],
    ],
  ])('cannot pass with %s', (_, entries) => {
    expect(verdict(...entries).status).toBe('unknown')
  })

  it('cannot pass without any entry', () => {
    expect(gate.verdict({}).status).toBe('unknown')
  })

  it('keeps a failure when another size was not measured', () => {
    const result = verdict(entry(1280, { points: [point({ ratio: 1.2 })] }))
    expect(result.status).toBe('fail')
  })

  it('skips when no size has a sheet or print', () => {
    expect(verdict(...SIZES.map((size) => entry(size, nothing))).status).toBe(
      'skipped',
    )
  })
})

describe('G17 edge judged by its ink line', () => {
  const inked = [{ ...docketTop, places: 3 }]
  const shown = { '.wz-docket': 1 }
  const total = shown
  const gap = '390: no reading of the ink line on .wz-docket top'

  // A counted sheet beside the docket, as on the page.
  const docketAt = (
    size: number,
    points: G17Point[],
    result: Partial<G17Result> = {},
  ) =>
    verdict(
      ...SIZES.map((each) =>
        each === size
          ? entry(each, {
              points: [point(), ...points],
              inked,
              total,
              shown,
              ...result,
            })
          : entry(each),
      ),
    )

  it('names one element, edge, size and scale', () => {
    expect(INK_LINE_EDGES).toEqual([
      { element: '.wz-docket', edge: 'top', size: 390, scale: 2 },
    ])
  })

  it('passes by the line and hides neither number', () => {
    const result = docketAt(390, [
      lined(7.1),
      lined(5.2, { place: 1, ratio: 1.6 }),
    ])
    expect(result.status).toBe('pass')
    expect(result.summary).toContain(
      'div.wz-docket top judged by its ink line at device scale 2: worst 5.2:1 (#102e44 on #b2c5d6), paper 1.58 to 1.6:1, 2 places read, 1 skipped, at device scale 1 worst 1.5:1',
    )
    expect(result.measured[2].inkLines).toEqual([
      {
        selector: 'div.wz-docket',
        edge: 'top',
        scale: 2,
        ratioAtScale1: 1.5,
        ratio: 5.2,
        line: '#102e44',
        outside: '#b2c5d6',
        paper: { low: 1.58, high: 1.6 },
        read: 2,
        skipped: 1,
      },
    ])
  })

  it('counts a place read in two windows once', () => {
    const result = docketAt(390, [lined(7), lined(7)])
    expect(result.measured[2].inkLines[0]).toMatchObject({
      read: 1,
      skipped: 2,
    })
  })

  it.each([
    ['a docket without its ink border', 1.02, 'fail'],
    ['a pale border', 1.43, 'fail'],
    ['a line just under the threshold', 1.5999, 'fail'],
    ['a line at the threshold', 1.6, 'pass'],
  ])('judges %s by the worst place', (_, ratio, status) => {
    const result = docketAt(390, [lined(7), lined(ratio, { place: 1 })])
    expect(result.status).toBe(status)
  })

  it('says which line failed', () => {
    const [failure] = docketAt(390, [lined(1.02)]).failures
    expect(failure).toMatchObject({
      viewport: 390,
      selector: 'div.wz-docket',
      edge: 'top',
      ratio: 1.02,
      text: 'top edge ink line 1.02:1 at device scale 2, #102e44 on board #b2c5d6',
    })
  })

  it('passes a line that only scale 1 reads faint, and shows that', () => {
    const faint = lined(7, { line: { ratio: 1.2, colour: '#9baab3' } })
    const result = docketAt(390, [faint])
    expect(result.status).toBe('pass')
    expect(result.summary).toContain('at device scale 1 worst 1.2:1')
  })

  it.each([
    ['only its scale 1 reading', { scaledLine: undefined }],
    ['a reading at another scale', { scaledLine: scaledLine(7, 3) }],
  ])('cannot pass a line with %s', (_, overrides) => {
    const result = docketAt(390, [
      lined(7, { line: { ratio: 7, colour: '#102e44' }, ...overrides }),
    ])
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(gap)
  })

  it('cannot pass with one place without its reading', () => {
    const result = docketAt(390, [lined(7), unlined({ place: 1 })])
    expect(result.status).toBe('unknown')
  })

  it('cannot pass with a place no window decided', () => {
    const open = { id: 2, selector: 'div.wz-docket', edge: 'top' }
    const result = docketAt(390, [lined(7)], {
      undecided: [{ ...open, pinDistance: null }],
    })
    expect(result.status).toBe('unknown')
  })

  it('does not apply at another size', () => {
    const result = docketAt(1280, [lined(7)])
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(
      '1280: no counted point on div.wz-docket top',
    )
  })

  it('does not cover another element with a blind edge', () => {
    const other = lined(7, { id: 3, named: undefined, selector: 'div.note' })
    const result = docketAt(390, [lined(7), other])
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain('390: no counted point on div.note top')
  })

  it('does not cover a second blind edge of the docket', () => {
    const result = docketAt(390, [lined(7), unlined({ edge: 'left' })])
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(
      '390: no counted point on div.wz-docket left',
    )
  })

  it.each([
    ['points without a line reading', [unlined()]],
    ['readings beside a pin only', [lined(7, { pinDistance: 0 })]],
    ['no point on the board', []],
  ])('cannot pass with %s', (_, points) => {
    const result = docketAt(390, points)
    expect(result.status).toBe('unknown')
    expect(result.summary).toContain(gap)
    expect(result.summary).toContain(
      'judged by its ink line at device scale 2: no reading',
    )
  })

  const second = { ...docketTop, id: 3, places: 3 }

  it.each([
    ['no docket on the page', { inked: [], shown: { '.wz-docket': 0 } }, []],
    ['a docket that is no sheet', { inked: [] }, []],
    ['a hidden docket', { inked: [], shown: { '.wz-docket': 0 } }, []],
    [
      'two dockets',
      { inked: [...inked, second], shown: { '.wz-docket': 2 } },
      [lined(7), lined(7, { id: 3 })],
    ],
    [
      'a second docket that is no sheet',
      { shown: { '.wz-docket': 2 } },
      [lined(7)],
    ],
    ['the edge wholly off the board', {}, []],
    ['a second docket, hidden', { total: { '.wz-docket': 2 } }, [lined(7)]],
  ])('cannot pass with %s, and names the entry', (_, result, points) => {
    const judged = docketAt(390, points, result)
    expect(judged.status).toBe('unknown')
    expect(judged.summary).toContain(gap)
  })

  it.each([
    ['no subject', { subjects: [], points: [] }],
    ['no counted point', { points: [] }],
  ])('names the entry beside a size with %s', (_, result) => {
    const judged = docketAt(390, [], { ...result, inked: [] })
    expect(judged.status).toBe('unknown')
    expect(judged.summary).toContain(gap)
  })

  it('judges neither of two dockets by its line', () => {
    const judged = docketAt(390, [lined(7), lined(7, { id: 3 })], {
      inked: [...inked, second],
      shown: { '.wz-docket': 2 },
    })
    expect(judged.measured[2].inkLines).toEqual([])
  })

  it('keeps a failure beside a missing docket', () => {
    const bad = point({ ratio: 1.2 })
    const judged = docketAt(390, [bad], { inked: [] })
    expect(judged.status).toBe('fail')
  })

  it('judges the other edges of the docket as a sheet', () => {
    const left = unlined({ edge: 'left', content: false, ratio: 1.2 })
    expect(docketAt(390, [lined(7), left]).status).toBe('fail')
  })

  it('still judges a paper point that counts on the lined edge', () => {
    const paper = lined(7, { place: 1, content: false, ratio: 1.5 })
    const result = docketAt(390, [lined(7), paper])
    expect(result.status).toBe('fail')
    expect(result.failures[0].text).toContain('paper #edf3f7 on board')
  })
})

describe('G17 sample geometry', () => {
  const square = [
    { x: 100, y: 100 },
    { x: 200, y: 100 },
    { x: 200, y: 200 },
    { x: 100, y: 200 },
  ]
  const quarterTurned = [square[1], square[2], square[3], square[0]]

  it('samples 4px each side of every edge, clear of the corners', () => {
    const samples = edgeSamples(square)
    const top = samples.filter((sample) => sample.edge === 'top')
    expect(top[0].x).toBeGreaterThanOrEqual(112)
    expect(top.at(-1)?.x).toBeLessThanOrEqual(188)
    expect(top[1].x - top[0].x).toBe(16)
    expect(top[0].inside.y).toBe(104)
    expect(top[0].outside.y).toBe(96)
    const right = samples.find((sample) => sample.edge === 'right')
    expect(right).toMatchObject({ inside: { x: 196 }, outside: { x: 204 } })
  })

  it('turns the edge names and normals with the box', () => {
    const top = edgeSamples(quarterTurned).find(
      (sample) => sample.edge === 'top',
    )
    expect(top).toMatchObject({ inside: { x: 196 }, outside: { x: 204 } })
  })

  it('offsets along the normal of a tilted edge', () => {
    const angle = Math.PI / 6
    const turn = ({ x, y }: { x: number; y: number }) => ({
      x: x * Math.cos(angle) - y * Math.sin(angle),
      y: x * Math.sin(angle) + y * Math.cos(angle),
    })
    const [sample] = edgeSamples(square.map(turn))
    expect(sample.outside.x - sample.x).toBeCloseTo(4 * Math.sin(angle))
    expect(sample.outside.y - sample.y).toBeCloseTo(-4 * Math.cos(angle))
    expect(sample.inside.x - sample.x).toBeCloseTo(-4 * Math.sin(angle))
  })

  it('takes no point on an edge too short to clear its corners', () => {
    const sliver = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 20 },
      { x: 0, y: 20 },
    ]
    const edges = new Set(edgeSamples(sliver).map((sample) => sample.edge))
    expect([...edges]).toEqual(['top', 'bottom'])
  })

  it('crosses an edge from 1.5px inside to 1.5px outside', () => {
    const [top] = edgeSamples(square)
    const across = acrossEdge(top)
    expect(across).toHaveLength(7)
    expect(across[0]).toEqual({ x: top.x, y: 101.5 })
    expect(across.at(-1)).toEqual({ x: top.x, y: 98.5 })
  })

  it('measures from the rim of the nearest pin', () => {
    const pins = [
      { x: 0, y: 0, radius: 8 },
      { x: 100, y: 0, radius: 8 },
    ]
    expect(pinDistance({ x: 80, y: 0 }, pins)).toBe(12)
    expect(pinDistance({ x: 80, y: 0 }, [])).toBeNull()
  })
})
