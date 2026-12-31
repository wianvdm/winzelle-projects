import { describe, expect, it } from 'vitest'

import gate, {
  SIZES,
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

function entry(size: number, result: Partial<G17Result> = {}): G17Entry {
  return {
    step: 'g17-board-contrast',
    state: 'load',
    size,
    result: {
      subjects: [{ selector: 'div.sheet' }],
      points: [point()],
      undecided: [],
      lighter: { count: 0, positions: [] },
      board: '#b2c5d6',
      ...result,
    },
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

  it('measures from the rim of the nearest pin', () => {
    const pins = [
      { x: 0, y: 0, radius: 8 },
      { x: 100, y: 0, radius: 8 },
    ]
    expect(pinDistance({ x: 80, y: 0 }, pins)).toBe(12)
    expect(pinDistance({ x: 80, y: 0 }, [])).toBeNull()
  })
})
