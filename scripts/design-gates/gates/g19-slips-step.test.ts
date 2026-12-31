import { describe, expect, it } from 'vitest'

import step from '../steps/g19-slips.mjs'

const AT_LOAD = { pressed: 'false', shown: 'paving' }
const CHOSEN = { pressed: 'true', shown: 'damp' }
const DROPPED = { pressed: 'false', shown: 'damp' }

// Selectors and frames as a trial of the step in Chrome reported them.
const DRAWING = '#wz-panel > div.wz-panel-drawing.wz-landing:nth-of-type(2)'
const TRAY = '#wz-what > div.wz-wrap.wz-needs > div.wz-tray:nth-of-type(1)'
const TAG =
  'div.wz-work-side:nth-of-type(1) > div.wz-pin.wz-work-label > div.wz-tags > button.wz-tag:nth-of-type(5)'
const SLIP = `${TRAY} > div.wz-symptom-slips > div.wz-symptom-row > button.wz-symptom-slip.wz-pin:nth-of-type(1)`

interface Mover {
  selector: string
  changed: string[]
}
const landing: Mover = {
  selector: DRAWING,
  changed: ['transform', 'opacity', 'box'],
}
const resized = (selector: string): Mover => ({ selector, changed: ['box'] })
const slid = (selector: string): Mover => ({
  selector,
  changed: ['transform', 'box'],
})

/** A sample with one frame for every list of movers. */
const sampleOf = (...frames: Mover[][]) => ({
  frames: frames.map((movers, index) => ({ t: index * 50, movers })),
})

const PAGE = resized('html')
const LANDS = sampleOf([PAGE], [landing], [landing])
const INSTANT = sampleOf([PAGE])
const STILL = sampleOf()

type Box = { x: number; y: number; w: number; h: number }
type Boxes = Record<string, Box[]>

const box = (y: number, h: number): Box => ({ x: 0, y, w: 400, h })

// The tray before a press and after one that shortens the status line by 21px.
const BEFORE: Boxes = {
  '.wz-opening': [box(0, 700)],
  '#wz-what-title': [box(730, 30)],
  '.wz-tray-how': [box(766, 42)],
  '.wz-symptom-lead:not(.wz-tiles-lead)': [box(822, 20)],
  '.wz-symptom-slip': [box(854, 45), box(911, 45)],
  '.wz-symptom-status': [box(1023, 63)],
  '.wz-tiles-lead': [box(1102, 20)],
  '.wz-tile': [box(1136, 90), box(1238, 90)],
  html: [box(0, 6000)],
  '#wz-what': [box(700, 900)],
  '.wz-tray': [box(712, 800)],
}
const AFTER: Boxes = {
  ...BEFORE,
  '.wz-symptom-status': [box(1023, 42)],
  '.wz-tiles-lead': [box(1081, 20)],
  '.wz-tile': [box(1115, 90), box(1217, 90)],
  html: [box(0, 5200)],
  '#wz-what': [box(700, 879)],
  '.wz-tray': [box(712, 779)],
}
const moved = (selector: string, boxes: Box[]): Boxes => ({
  ...AFTER,
  [selector]: boxes,
})

interface Press {
  sample?: { frames: unknown[] }
  before?: Boxes
  after?: Boxes
  choice?: { pressed: string; shown: string }
}

const CHOOSE: Press = {
  sample: LANDS,
  before: BEFORE,
  after: AFTER,
  choice: CHOSEN,
}
const DROP: Press = {
  sample: STILL,
  before: AFTER,
  after: AFTER,
  choice: DROPPED,
}

interface Run {
  /** The two presses with motion, then the two under reduced motion. */
  presses?: Press[]
  atLoad?: { pressed: string; shown: string }
}

const REAL: Press[] = [CHOOSE, DROP, { ...CHOOSE, sample: INSTANT }, DROP]
const withPress = (index: number, press: Press) =>
  REAL.map((real, at) => (at === index ? { ...real, ...press } : real))

function run({ presses = REAL, atLoad = AT_LOAD }: Run = {}) {
  const boxes = presses.flatMap((press) => [press.before, press.after])
  // Read in this order: at load, after each press, and both again reduced.
  const [first, second, third, fourth] = presses.map((press) => press.choice)
  const choices = [atLoad, first, second, atLoad, third, fourth]
  const samples = presses.map((press) => press.sample)
  const reaches: unknown[] = []
  const result = step.run(
    {
      evaluate: async (expression) =>
        expression.includes('getBoundingClientRect')
          ? boxes.shift()
          : choices.shift(),
      call: async () => ({ rest: true, moving: [] }),
      send: async () => null,
      pressId: async () => 1,
      pressPoint: async () => ({ x: 10, y: 10 }),
    },
    {
      sampleMotion: async () => samples.shift() ?? STILL,
      reach: async (options) => reaches.push(options),
    },
  )
  return { result, reaches }
}

const NOT_LANDED = 'the drawing (div.wz-panel-drawing.wz-landing) did not land'
const AFTER_PRESS = 'G19 after the press: '

const WRONG_SAMPLES: [string, ReturnType<typeof sampleOf>, string][] = [
  ['nothing moved', STILL, NOT_LANDED],
  ['only the page moved', INSTANT, NOT_LANDED],
  [
    'a tag moved beside the drawing',
    sampleOf([PAGE], [landing, slid(TAG)]),
    `${TAG} moved`,
  ],
  [
    'only something else moved',
    sampleOf([slid(TAG)]),
    `${TAG} moved; ${NOT_LANDED}`,
  ],
  [
    'the pressed slip moved',
    sampleOf([PAGE], [landing, slid(SLIP)]),
    `${SLIP} moved`,
  ],
  [
    'the page reflowed in two frames',
    sampleOf([PAGE], [landing], [PAGE]),
    'the layout changed in 2 frames, not one',
  ],
  [
    'the tray slid instead of reflowing',
    sampleOf([slid(TRAY)], [landing]),
    `${TRAY} moved`,
  ],
]

const WRONG_PLACES: [string, Boxes, string][] = [
  [
    'a slip changed place',
    moved('.wz-symptom-slip', [box(854, 45), box(913, 45)]),
    '.wz-symptom-slip',
  ],
  [
    'the opening screen grew',
    moved('.wz-opening', [box(0, 720)]),
    '.wz-opening',
  ],
  [
    'the tiles moved further than the status line changed',
    moved('.wz-tile', [box(1115, 90), box(1227, 90)]),
    '.wz-tile',
  ],
  [
    'the status line moved down',
    moved('.wz-symptom-status', [box(1029, 42)]),
    '.wz-symptom-status',
  ],
]

describe("G19's slips step", () => {
  it('returns four samples for presses shaped like real ones', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toMatchObject([
      { name: 'slips', sample: LANDS },
      { name: 'slips drop', sample: STILL },
      { name: 'slips reduced', sample: INSTANT },
      { name: 'slips drop reduced', sample: STILL },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it.each(WRONG_SAMPLES)('throws when %s', async (_case, sample, problem) => {
    await expect(
      run({ presses: withPress(0, { sample }) }).result,
    ).rejects.toThrow(new Error(`${AFTER_PRESS}${problem}`))
  })

  it.each(WRONG_PLACES)('throws when %s', async (_case, after, selector) => {
    await expect(
      run({ presses: withPress(0, { after }) }).result,
    ).rejects.toThrow(`${AFTER_PRESS}${selector} changed place or size`)
  })

  it('throws when a measured part is gone from the page', async () => {
    const presses = withPress(0, {
      before: { ...BEFORE, '.wz-tile': [] },
      after: { ...AFTER, '.wz-tile': [] },
    })
    await expect(run({ presses }).result).rejects.toThrow(
      `${AFTER_PRESS}.wz-tile is not on the page as before`,
    )
  })

  it('throws when the page is said to move and its height did not change', async () => {
    const presses = withPress(1, { sample: INSTANT })
    await expect(run({ presses }).result).rejects.toThrow(
      new Error('G19 after the second press: html moved'),
    )
  })

  it('throws when a drawing lands on the second press', async () => {
    const presses = withPress(1, { sample: sampleOf([landing]) })
    await expect(run({ presses }).result).rejects.toThrow(
      new Error(`G19 after the second press: ${DRAWING} moved`),
    )
  })

  it('throws when a drawing lands under reduced motion', async () => {
    const presses = withPress(2, { sample: LANDS })
    await expect(run({ presses }).result).rejects.toThrow(
      new Error(`G19 after the press under reduced motion: ${DRAWING} moved`),
    )
  })

  it.each([
    [
      'the slip is not pressed afterwards',
      { presses: withPress(0, { choice: { ...CHOSEN, pressed: 'false' } }) },
      AFTER_PRESS,
    ],
    [
      'the sheet does not show the trade afterwards',
      { presses: withPress(0, { choice: { ...CHOSEN, shown: 'paving' } }) },
      AFTER_PRESS,
    ],
    [
      'the slip stays pressed after the second press',
      { presses: withPress(1, { choice: CHOSEN }) },
      'G19 after the second press: ',
    ],
    [
      'a slip was already chosen at load',
      { atLoad: CHOSEN },
      'G19 before the press: ',
    ],
  ])('throws when %s', async (_case, options, message) => {
    await expect(run(options).result).rejects.toThrow(message)
  })
})
