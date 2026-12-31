import { describe, expect, it } from 'vitest'

import step from '../steps/g19-map.mjs'

// Selectors in the shape the sampler names them: five steps at most.
const DOT = {
  selector:
    'div.wz-map-frame > div.wz-map-bay.leaflet-container > div.leaflet-pane.leaflet-map-pane > div.leaflet-pane.leaflet-marker-pane:nth-of-type(4) > div.leaflet-marker-icon.wz-map-spot:nth-of-type(3)',
  changed: ['transform', 'box'],
}
const DRAWING = {
  selector:
    'div.wz-map-bay.leaflet-container > div.leaflet-pane.leaflet-map-pane > div.leaflet-pane.leaflet-overlay-pane:nth-of-type(2) > svg.leaflet-zoom-animated > g',
  changed: ['box'],
}
const STATUS = {
  selector: 'figure.wz-map-print.wz-pin > p.wz-map-status',
  changed: ['box'],
}
const BACK = {
  selector: 'figure.wz-map-print.wz-pin > div.wz-map-show > button.wz-map-back',
  changed: ['box'],
}
const PAGE = { selector: 'html', changed: ['box'] }
const STICKY = { selector: '#wz-sticky', changed: ['transform'] }
const HEAD = {
  selector: 'figure.wz-map-print.wz-pin > div.wz-map-head > h3.wz-map-title',
  changed: ['box'],
}

/** A sample with one frame for every list of movers. */
const sampleOf = (...frames: (typeof PAGE)[][]) => ({
  frames: frames.map((movers, index) => ({ t: index * 50, movers })),
  documentScroll: [] as { t: number; y: number }[],
})

const FLOWN = sampleOf([STATUS, BACK, DOT], [DOT, DRAWING], [DOT, DRAWING])
const JUMPED = sampleOf([STATUS, BACK, DOT, DRAWING])

const START = [600, 200]
const GOAL = [500, 282]
const FLIGHT = [START, [580, 220], [550, 240], [520, 270], GOAL, GOAL]
const JUMP = [START, GOAL, GOAL]

const FRAME = { left: 100, top: 100, right: 1100, bottom: 540 }
const NOTE = { left: 500, top: 150, right: 700, bottom: 330 }
const CARRIED = 40

interface Press {
  sample?: ReturnType<typeof sampleOf>
  points?: number[][]
  note?: typeof NOTE | null
  atBay?: boolean
}

function run({
  flight = {} as Press,
  reduced = {} as Press,
  atRest = true,
} = {}) {
  const presses = [
    { sample: FLOWN, points: FLIGHT, note: NOTE, atBay: true, ...flight },
    { sample: JUMPED, points: JUMP, note: NOTE, atBay: true, ...reduced },
  ]
  let index = 0
  const press = () => presses[index]!
  const evaluate = async (expression: string) => {
    if (expression.includes(':not([data-shown])')) return press().atBay
    if (expression.includes('delete window.__g19Map'))
      return { before: press().points[0], frames: press().points }
    if (expression.includes('getBoundingClientRect'))
      return { note: press().note, frame: FRAME }
    if (expression.includes('.leaflet-pane >')) return CARRIED
    return undefined
  }
  const reaches: unknown[] = []
  const result = step.run(
    {
      evaluate,
      pressId: async () => 1,
      pressPoint: async () => ({ x: 0, y: 0 }),
      call: async () => ({ rest: atRest, moving: ['#wz-sticky'] }),
    },
    {
      sampleMotion: async () => press().sample,
      reach: async (options) => {
        index += 1
        reaches.push(options)
      },
    },
  )
  return { result, reaches }
}

describe("G19's map step", () => {
  it('returns the flight and the jump with their budgets', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toEqual([
      {
        name: 'flight',
        sample: FLOWN,
        budget: { settleMs: 1000, maxMoving: CARRIED + 2 },
      },
      {
        name: 'flight, reduced motion',
        sample: JUMPED,
        budget: { maxMoving: CARRIED + 2 },
      },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it.each<[string, Press, string]>([
    [
      'the fly is missing',
      { points: JUMP },
      "G19 with motion: Central's dot reached its goal through 0 places, not in a flight",
    ],
    [
      'the dot never leaves',
      { points: [START, START] },
      "G19 with motion: Central's dot did not travel",
    ],
    [
      'something else moves along',
      { sample: sampleOf([DOT], [DOT, STICKY]) },
      'G19 with motion: moved outside the map: #wz-sticky',
    ],
    [
      "the print's head moves",
      { sample: sampleOf([DOT, HEAD]) },
      `G19 with motion: moved outside the map: ${HEAD.selector}`,
    ],
    [
      'the strip and status move in a second frame',
      { sample: sampleOf([STATUS], [DOT], [PAGE]) },
      'G19 with motion: the layout under the frame moved in 2 frames',
    ],
    [
      'the page scrolls in steps',
      {
        sample: {
          ...FLOWN,
          documentScroll: [
            { t: 0, y: 900 },
            { t: 16, y: 940 },
          ],
        },
      },
      'G19 with motion: the page scrolled in 2 steps',
    ],
    [
      'the note ends outside the frame',
      { note: { ...NOTE, top: 90 } },
      'G19 with motion: the photo note',
    ],
    [
      'the note ends past the right edge',
      { note: { ...NOTE, right: 1120 } },
      'ends outside the frame',
    ],
    [
      'the press shows no note',
      { note: null },
      "G19 with motion: the press did not show Central's photo note",
    ],
    [
      'the map is not there at the press',
      { atBay: false },
      'G19 with motion: the map is not at the Bay view yet',
    ],
  ])('throws when %s', async (_case, flight, message) => {
    const { result, reaches } = run({ flight })
    await expect(result).rejects.toThrow(message)
    expect(reaches).toEqual([])
  })

  it.each<[string, Press, string]>([
    [
      'the map still flies',
      { points: FLIGHT },
      "G19 under reduced motion: Central's dot moved through 3 places, not in one jump",
    ],
    [
      'the jump lands elsewhere',
      { points: [START, [520, 282]] },
      "G19 under reduced motion: Central's dot jumped to 520,282, and the flight ended at 500,282",
    ],
    [
      'the map does not move',
      { points: [START, START] },
      "G19 under reduced motion: Central's dot did not travel",
    ],
    [
      'something else moves',
      { sample: sampleOf([DOT, STICKY]) },
      'G19 under reduced motion: moved outside the map: #wz-sticky',
    ],
    [
      'the note ends outside the frame',
      { note: { ...NOTE, bottom: 560 } },
      'G19 under reduced motion: the photo note',
    ],
  ])('throws under reduced motion when %s', async (_case, reduced, message) => {
    await expect(run({ reduced }).result).rejects.toThrow(message)
  })

  it('waits for rest after the scroll to the key', async () => {
    await expect(run({ atRest: false }).result).rejects.toThrow(
      'G19 before the press: no rest; moving: #wz-sticky',
    )
  })
})
