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

type Box = {
  x: number
  y: number
  w: number
  h: number
  shown: boolean
  text?: string
}
type Boxes = Record<string, Box[]>

const box = (y: number, h: number): Box => ({
  x: 0,
  y,
  w: 400,
  h,
  shown: true,
})
const sheetAt = (x: number, y: number): Box => ({
  x,
  y,
  w: 700,
  h: 1200,
  shown: true,
})

const COLUMN = '.wz-panel-head > div'
const EXAMPLE = '.wz-panel-example'
const NAME = '.wz-panel-name'
const LINE = '.wz-panel-line'
const WHATSAPP = '#wz-panel-wa'
const NOTE = '.wz-panel-ask-note'

const at = (x: number, y: number, w: number, h: number): Box => ({
  x,
  y,
  w,
  h,
  shown: true,
})
const note = (text: string): Box => ({ ...at(520, 912, 380, 20), text })

// The sheet's head on a computer, before the choosing press and after it: the
// example line goes and the column loses its height.
const HEAD_BEFORE: Boxes = {
  [COLUMN]: [at(520, 750, 380, 182)],
  [EXAMPLE]: [at(520, 750, 380, 22)],
  [NAME]: [at(520, 774, 380, 34)],
  [LINE]: [at(520, 812, 380, 24)],
  [WHATSAPP]: [at(520, 850, 220, 52)],
  [NOTE]: [note('about paving.')],
}
const HEAD_AFTER: Boxes = {
  [COLUMN]: [at(520, 750, 420, 160)],
  [EXAMPLE]: [],
  [NAME]: [at(520, 752, 420, 34)],
  [LINE]: [at(520, 790, 420, 24)],
  [WHATSAPP]: [at(520, 828, 220, 52)],
  [NOTE]: [note('about \u201cWater\u201d.')],
}

// The tray before a press and after one that shortens the status line by 21px.
const BEFORE: Boxes = {
  ...HEAD_BEFORE,
  '.wz-opening': [box(0, 700)],
  '.wz-docket': [box(620, 180)],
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
  '#wz-panel': [sheetAt(500, 722)],
  '.wz-unsure': [box(1552, 230)],
  '#wz-sticky': [box(300, 64)],
  '#wz-work': [box(1900, 2000)],
  '#wz-story': [box(3900, 600)],
  '#wz-contact': [box(4500, 900)],
  '.wz-ft': [box(5400, 600)],
}
const AFTER: Boxes = {
  ...BEFORE,
  ...HEAD_AFTER,
  '.wz-symptom-status': [box(1023, 42)],
  '.wz-tiles-lead': [box(1081, 20)],
  '.wz-tile': [box(1115, 90), box(1217, 90)],
  html: [box(0, 5200)],
  '#wz-what': [box(700, 879)],
  '.wz-tray': [box(712, 779)],
  '#wz-panel': [{ ...sheetAt(500, 722), h: 1168 }],
  '.wz-unsure': [box(1531, 230)],
  '#wz-work': [box(1900, 1200)],
  '#wz-story': [box(3100, 600)],
  '#wz-contact': [box(3700, 900)],
  '.wz-ft': [box(4600, 600)],
}

// One column: the sheet starts where the tray ends and follows its height.
const STACKED_BEFORE: Boxes = { ...BEFORE, '#wz-panel': [sheetAt(0, 1536)] }
const STACKED_AFTER: Boxes = { ...AFTER, '#wz-panel': [sheetAt(0, 1515)] }
const moved = (selector: string, boxes: Box[]): Boxes => ({
  ...AFTER,
  [selector]: boxes,
})

interface Step {
  transform: string
  opacity: number
  shown: boolean
  inView: boolean
}

const traced = (transform: string, opacity: number): Step => ({
  transform,
  opacity,
  shown: true,
  inView: true,
})
// Poses as a trace of the landing in Chrome read them.
const EARLY = traced('matrix(1, 0, 0, 1, -14.0396, -3.5099)', 0.341893)
const LATE = traced('matrix(1, 0, 0, 1, -4.53232, -1.13308)', 0.787548)
const LANDED = traced('none', 1)
const unseen = (step: Step): Step => ({ ...step, inView: false })

const RUN = {
  frames: ['translate(-16px, -4px) at 0.25', 'none at 1'],
  direction: 'normal',
  delay: 0,
  iterations: 1,
}
const LAND = {
  name: 'wz-land',
  onDrawing: true,
  duration: '0.22s',
  run: RUN as typeof RUN | undefined,
}

interface Sample {
  documentScroll: unknown[]
  frames: unknown[]
}
const still = (sample: { frames: unknown[] }): Sample => ({
  documentScroll: [],
  ...sample,
})

interface Press {
  sample: Sample
  before: Boxes
  after: Boxes
  choice: { pressed: string; shown: string }
  starts: (typeof LAND)[]
  steps: Step[]
}

const CHOOSE: Press = {
  sample: still(LANDS),
  before: BEFORE,
  after: AFTER,
  choice: CHOSEN,
  starts: [LAND],
  steps: [EARLY, LATE, LANDED],
}
const DROP: Press = {
  sample: still(STILL),
  before: AFTER,
  after: AFTER,
  choice: DROPPED,
  starts: [],
  steps: [LANDED],
}
const REDUCED: Press = {
  ...CHOOSE,
  sample: still(INSTANT),
  starts: [],
  steps: [LANDED],
}
// A first frame later than the landing: all is right and none of it was seen.
const MISSED: Press = { ...CHOOSE, sample: still(INSTANT), steps: [LANDED] }

interface Run {
  /** One press that chooses for every page the landing is watched on. */
  attempts?: Press[]
  drop?: Press
  reduced?: Press
  reducedDrop?: Press
  atLoad?: { pressed: string; shown: string }
  size?: number
}

function run({
  attempts = [CHOOSE],
  drop = DROP,
  reduced = REDUCED,
  reducedDrop = DROP,
  atLoad = AT_LOAD,
  size = 1280,
}: Run = {}) {
  const presses = [...attempts, drop, reduced, reducedDrop]
  const boxes = presses.flatMap((press) => [press.before, press.after])
  const records = presses.map(({ starts, steps }) => ({ starts, steps }))
  const choices = [
    ...attempts.flatMap((press) => [atLoad, press.choice]),
    drop.choice,
    atLoad,
    reduced.choice,
    reducedDrop.choice,
  ]
  const samples = presses.map((press) => press.sample)
  const reaches: unknown[] = []
  const answer = (expression: string) => {
    if (expression.includes('delete window.__g19Slips')) return records.shift()
    if (expression.includes('addEventListener')) return undefined
    if (expression.includes('Object.fromEntries')) return boxes.shift()
    return choices.shift()
  }
  const result = step.run(
    {
      evaluate: async (expression) => answer(expression),
      call: async () => ({ rest: true, moving: [] }),
      send: async () => null,
      pressId: async () => 1,
      pressPoint: async () => ({ x: 10, y: 10 }),
    },
    {
      size,
      sampleMotion: async () => samples.shift() ?? still(STILL),
      reach: async (options) => reaches.push(options),
    },
  )
  return { result, reaches }
}

const AFTER_PRESS = 'G19 after the press: '
const AFTER_DROP = 'G19 after the second press: '
const REDUCED_PRESS = 'G19 after the press under reduced motion: '
const NOT_SEEN = `${AFTER_PRESS}the landing was not seen in 3 attempts`
const NOT_TOWARDS_REST = `${AFTER_PRESS}the drawing does not go only towards rest and end there`
const NOT_IN_WINDOW = `${AFTER_PRESS}the landing drawing is hidden or outside the window`
const AGAIN = { reducedMotion: false }
const REDUCE = { reducedMotion: true }

const movedIts = (selector: string, ...properties: string[]) =>
  properties.map((property) => `${selector} moved its ${property}`).join('; ')
const SLID = ['transform', 'box']

const WRONG_SAMPLES: [string, ReturnType<typeof sampleOf>, string][] = [
  [
    'a tag moved beside the drawing',
    sampleOf([PAGE], [landing, slid(TAG)]),
    movedIts(TAG, ...SLID),
  ],
  ['only something else moved', sampleOf([slid(TAG)]), movedIts(TAG, ...SLID)],
  [
    'the pressed slip moved',
    sampleOf([PAGE], [landing, slid(SLIP)]),
    movedIts(SLIP, ...SLID),
  ],
  [
    'the drawing moved something the landing does not',
    sampleOf([PAGE], [{ selector: DRAWING, changed: ['clipPath'] }]),
    movedIts(DRAWING, 'clipPath'),
  ],
  [
    'the page reflowed in two frames',
    sampleOf([PAGE], [landing], [PAGE]),
    'the layout changed in 2 frames, not one',
  ],
  [
    'the tray slid instead of reflowing',
    sampleOf([slid(TRAY)], [landing]),
    movedIts(TRAY, 'transform'),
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
    'the docket grew and the tray did not follow',
    moved('.wz-docket', [box(620, 200)]),
    '.wz-docket',
  ],
  [
    'the docket moved sideways',
    moved('.wz-docket', [{ ...box(620, 180), x: 8 }]),
    '.wz-docket',
  ],
  [
    'the status line moved down',
    moved('.wz-symptom-status', [box(1029, 42)]),
    '.wz-symptom-status',
  ],
  [
    'a later section moved sideways inside an html frame',
    moved('#wz-work', [{ ...box(1900, 1200), x: 8 }]),
    '#wz-work',
  ],
  [
    'the card under the tray got narrower',
    moved('.wz-unsure', [{ ...box(1531, 230), w: 380 }]),
    '.wz-unsure',
  ],
  [
    'the sheet moved down beside the tiles',
    moved('#wz-panel', [sheetAt(500, 730)]),
    '#wz-panel',
  ],
]

const WRONG_STARTS: [string, (typeof LAND)[], string][] = [
  ['no animation started', [], 'saw none'],
  [
    'another animation started',
    [{ ...LAND, name: 'wz-fade' }],
    'saw wz-fade on the drawing',
  ],
  [
    'the landing ran on something else',
    [{ ...LAND, onDrawing: false }],
    'saw wz-land on something else',
  ],
  ['the landing was slower', [{ ...LAND, duration: '0.6s' }], 'for 0.6s'],
  ['a second animation started', [LAND, LAND], 'for 0.22s, wz-land'],
  [
    'the keyframes move nothing',
    [{ ...LAND, run: { ...RUN, frames: ['none at 1', 'none at 1'] } }],
    'wz-land runs none at 1 to none at 1',
  ],
  [
    'the landing runs backwards',
    [{ ...LAND, run: { ...RUN, direction: 'reverse' } }],
    'reverse, delay 0',
  ],
  [
    'the landing is held back',
    [{ ...LAND, run: { ...RUN, delay: 500 } }],
    'delay 500',
  ],
]

const WRONG_STEPS: [string, Step[], string][] = [
  ['the landing is frozen', [EARLY, EARLY, EARLY], NOT_TOWARDS_REST],
  ['the landing moves away', [LATE, EARLY, LANDED], NOT_TOWARDS_REST],
  [
    'the drawing leaves its path',
    [traced('matrix(1, 0, 0, 1, -40, 0)', 0.5), LANDED],
    NOT_TOWARDS_REST,
  ],
  [
    'the drawing is scaled',
    [traced('matrix(2, 0, 0, 2, 0, 0)', 0.5), LANDED],
    NOT_TOWARDS_REST,
  ],
  ['the drawing was never traced', [], NOT_TOWARDS_REST],
  ['the landing is out of the window', [unseen(EARLY), LANDED], NOT_IN_WINDOW],
  [
    'the drawing is hidden while it moves',
    [{ ...EARLY, shown: false }, LANDED],
    NOT_IN_WINDOW,
  ],
]

describe("G19's slips step", () => {
  it('returns four samples for presses shaped like real ones', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toMatchObject([
      { name: 'slips', sample: CHOOSE.sample },
      { name: 'slips drop', sample: DROP.sample },
      { name: 'slips reduced', sample: REDUCED.sample },
      { name: 'slips drop reduced', sample: DROP.sample },
    ])
    expect(reaches).toEqual([REDUCE])
  })

  it.each(WRONG_SAMPLES)('throws when %s', async (_case, frames, problem) => {
    const attempts = [{ ...CHOOSE, sample: still(frames) }]
    await expect(run({ attempts }).result).rejects.toThrow(
      new Error(`${AFTER_PRESS}${problem}`),
    )
  })

  it.each(WRONG_PLACES)('throws when %s', async (_case, after, selector) => {
    await expect(
      run({ attempts: [{ ...CHOOSE, after }] }).result,
    ).rejects.toThrow(`${AFTER_PRESS}${selector} changed place or size`)
  })

  it.each(WRONG_STARTS)('throws when %s', async (_case, starts, message) => {
    const { result, reaches } = run({ attempts: [{ ...CHOOSE, starts }] })
    await expect(result).rejects.toThrow(message)
    // A fault earns no second page.
    expect(reaches).toEqual([])
  })

  it.each(WRONG_STEPS)('throws when %s', async (_case, steps, message) => {
    const { result, reaches } = run({ attempts: [{ ...CHOOSE, steps }] })
    await expect(result).rejects.toThrow(message)
    expect(reaches).toEqual([])
  })

  const scrolled = (steps: Step[]): Press => ({
    ...CHOOSE,
    sample: { ...CHOOSE.sample, documentScroll: [{ t: 0, y: 900 }] },
    steps,
  })

  it('lets a scrolling press bring the drawing into the window by rest', async () => {
    const attempts = [scrolled([unseen(EARLY), unseen(LATE), LANDED])]
    await expect(run({ attempts }).result).resolves.toHaveLength(4)
  })

  it('throws when a scrolling press leaves the drawing outside the window', async () => {
    const attempts = [scrolled([unseen(EARLY), unseen(LANDED)])]
    await expect(run({ attempts }).result).rejects.toThrow(NOT_IN_WINDOW)
  })

  it.each([
    ['no frame caught the landing', MISSED],
    [
      'the animation was gone at its start event',
      { ...MISSED, starts: [{ ...LAND, run: undefined }] },
    ],
    [
      'the sampler saw no landing',
      { ...CHOOSE, sample: still(sampleOf([PAGE])) },
    ],
  ])('tries a fresh page when %s', async (_case, missed) => {
    const { result, reaches } = run({ attempts: [missed, CHOOSE] })
    await expect(result).resolves.toHaveLength(4)
    expect(reaches).toEqual([AGAIN, REDUCE])
  })

  it.each([
    ['only the page moved', MISSED],
    [
      'nothing moved',
      {
        ...MISSED,
        sample: still(STILL),
        before: { ...AFTER, [EXAMPLE]: BEFORE[EXAMPLE]! },
      },
    ],
  ])('throws on the third miss when %s', async (_case, missed) => {
    const { result, reaches } = run({ attempts: [missed, missed, missed] })
    await expect(result).rejects.toThrow(NOT_SEEN)
    expect(reaches).toEqual([AGAIN, AGAIN])
  })

  it('throws at once on a fault that follows a miss', async () => {
    const attempts = [MISSED, { ...CHOOSE, steps: [LATE, EARLY, LANDED] }]
    await expect(run({ attempts }).result).rejects.toThrow(NOT_TOWARDS_REST)
  })

  const stacked = (after: Boxes) => ({
    size: 390,
    attempts: [{ ...CHOOSE, before: STACKED_BEFORE, after }],
    drop: { ...DROP, before: after, after },
    reduced: { ...REDUCED, before: STACKED_BEFORE, after },
    reducedDrop: { ...DROP, before: after, after },
  })

  it('lets the stacked sheet follow the status line', async () => {
    await expect(run(stacked(STACKED_AFTER)).result).resolves.toHaveLength(4)
  })

  it('throws when the stacked sheet moves by more than the status line', async () => {
    const after = { ...STACKED_AFTER, '#wz-panel': [sheetAt(0, 1500)] }
    await expect(run(stacked(after)).result).rejects.toThrow(
      `${AFTER_PRESS}#wz-panel changed place or size`,
    )
  })

  // The same before and after, so each would count as unmoved.
  it.each<[string, Box[], string]>([
    ['hidden', [{ ...box(620, 180), shown: false }], 'is not one shown box'],
    ['without a height', [box(620, 0)], 'is not one shown box'],
    ['without a width', [{ ...box(620, 180), w: 0 }], 'is not one shown box'],
    ['doubled', [box(620, 180), box(820, 180)], 'is not one shown box'],
    ['gone', [], 'is not on the page as before'],
  ])('throws when the docket is %s all along', async (_case, docket, says) => {
    const attempts = [
      {
        ...CHOOSE,
        before: { ...BEFORE, '.wz-docket': docket },
        after: { ...AFTER, '.wz-docket': docket },
      },
    ]
    await expect(run({ attempts }).result).rejects.toThrow(
      `${AFTER_PRESS}.wz-docket ${says}`,
    )
  })

  it('throws when a measured part is gone from the page', async () => {
    const attempts = [
      {
        ...CHOOSE,
        before: { ...BEFORE, '.wz-tile': [] },
        after: { ...AFTER, '.wz-tile': [] },
      },
    ]
    await expect(run({ attempts }).result).rejects.toThrow(
      `${AFTER_PRESS}.wz-tile is not on the page as before`,
    )
  })

  it('throws when the page is said to move and its height did not change', async () => {
    const drop = { ...DROP, sample: still(INSTANT) }
    await expect(run({ drop }).result).rejects.toThrow(
      new Error(`${AFTER_DROP}html moved`),
    )
  })

  it.each([
    [
      'a drawing moves on the second press',
      { drop: { ...DROP, sample: still(sampleOf([landing])) } },
      `${AFTER_DROP}${movedIts(DRAWING, 'transform', 'opacity', 'box')}`,
    ],
    [
      'an animation starts on the second press',
      { drop: { ...DROP, starts: [LAND] } },
      `${AFTER_DROP}wz-land started on the sheet`,
    ],
    [
      'a drawing moves under reduced motion',
      { reduced: { ...REDUCED, sample: still(LANDS) } },
      `${REDUCED_PRESS}${movedIts(DRAWING, 'transform', 'opacity', 'box')}`,
    ],
    [
      'the landing starts under reduced motion',
      { reduced: { ...REDUCED, starts: [LAND] } },
      `${REDUCED_PRESS}wz-land started on the sheet`,
    ],
  ])('throws when %s', async (_case, options, message) => {
    await expect(run(options).result).rejects.toThrow(new Error(message))
  })

  it.each([
    [
      'the slip is not pressed afterwards',
      { attempts: [{ ...CHOOSE, choice: { ...CHOSEN, pressed: 'false' } }] },
      AFTER_PRESS,
    ],
    [
      'the sheet does not show the trade afterwards',
      { attempts: [{ ...CHOOSE, choice: { ...CHOSEN, shown: 'paving' } }] },
      AFTER_PRESS,
    ],
    [
      'the slip stays pressed after the second press',
      { drop: { ...DROP, choice: CHOSEN } },
      AFTER_DROP,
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

describe("G19's slips step on the sheet's head", () => {
  const HEAD = '#wz-panel > div.wz-panel-head:nth-of-type(1) > div'
  const widened = sampleOf([resized(HEAD)])

  // The dropping press puts the first words back and the column narrows.
  const DROPPED_HEAD: Boxes = {
    ...AFTER,
    [COLUMN]: [at(520, 750, 380, 160)],
    [NAME]: [at(520, 752, 380, 34)],
    [LINE]: [at(520, 790, 380, 24)],
    [NOTE]: [note('about damp.')],
  }
  const narrows = (after = DROPPED_HEAD, sample = widened): Press => ({
    ...DROP,
    sample: still(sample),
    after,
  })
  const movedBox = `${AFTER_DROP}${movedIts(HEAD, 'box')}`

  it('lets the column change width in one frame when the note changes its words', async () => {
    await expect(run({ drop: narrows() }).result).resolves.toHaveLength(4)
  })

  it.each<[string, Run, string]>([
    [
      'the note keeps its words',
      { drop: narrows({ ...DROPPED_HEAD, [NOTE]: AFTER[NOTE]! }) },
      movedBox,
    ],
    ['the page is one column', { drop: narrows(), size: 390 }, movedBox],
    [
      'the column changes another property',
      { drop: narrows(DROPPED_HEAD, sampleOf([slid(HEAD)])) },
      `${AFTER_DROP}${movedIts(HEAD, 'transform')}`,
    ],
    [
      'the column changes in two frames',
      {
        drop: narrows(DROPPED_HEAD, sampleOf([resized(HEAD)], [resized(HEAD)])),
      },
      `${AFTER_DROP}the layout changed in 2 frames, not one`,
    ],
    [
      'a mover only ends like the column',
      {
        drop: narrows(
          DROPPED_HEAD,
          sampleOf([resized('#wz-panel > div.wz-panel-foot > div')]),
        ),
      },
      `${AFTER_DROP}${movedIts('#wz-panel > div.wz-panel-foot > div', 'box')}`,
    ],
  ])('throws when %s', async (_case, options, message) => {
    await expect(run(options).result).rejects.toThrow(new Error(message))
  })

  it('throws when the column changes height on the choosing press', async () => {
    const attempts = [{ ...CHOOSE, sample: still(widened) }]
    await expect(run({ attempts }).result).rejects.toThrow(
      `${AFTER_PRESS}${movedIts(HEAD, 'box')}`,
    )
  })

  const shifted = (boxes: Boxes, selector: string, side: Partial<Box>) => ({
    ...boxes,
    [selector]: [{ ...boxes[selector]![0]!, ...side }],
  })

  it.each<[string, Partial<Box>]>([
    [COLUMN, { x: 530 }],
    [COLUMN, { y: 756 }],
    [COLUMN, { h: 180 }],
    [NAME, { x: 530 }],
    [NAME, { y: 756 }],
    [NAME, { h: 68 }],
    [LINE, { x: 530 }],
    [LINE, { y: 796 }],
    [LINE, { h: 48 }],
    [WHATSAPP, { x: 530 }],
    [WHATSAPP, { y: 834 }],
    [WHATSAPP, { w: 240 }],
    [WHATSAPP, { h: 60 }],
  ])('throws when %s changes on the dropping press: %o', async (part, side) => {
    const drop = narrows(shifted(DROPPED_HEAD, part, side))
    await expect(run({ drop }).result).rejects.toThrow(
      `${part} changed place or size`,
    )
  })

  it.each<[string, Partial<Box>]>([
    [COLUMN, { x: 530 }],
    [COLUMN, { y: 756 }],
    [NAME, { x: 530 }],
    [LINE, { x: 530 }],
    [WHATSAPP, { x: 530 }],
    [WHATSAPP, { w: 240 }],
    [WHATSAPP, { h: 60 }],
  ])('throws when %s changes on the choosing press: %o', async (part, side) => {
    const attempts = [{ ...CHOOSE, after: shifted(AFTER, part, side) }]
    await expect(run({ attempts }).result).rejects.toThrow(
      `${AFTER_PRESS}${part} changed place or size`,
    )
  })

  const everywhere = (selector: string, boxes: Box[]) => ({
    attempts: [
      {
        ...CHOOSE,
        before: { ...BEFORE, [selector]: boxes },
        after: { ...AFTER, [selector]: boxes },
      },
    ],
  })
  const broken = (box: Box): [string, Box[]][] => [
    ['missing', []],
    ['hidden', [{ ...box, shown: false }]],
    ['doubled', [box, box]],
  ]

  it.each(
    [COLUMN, NAME, LINE, WHATSAPP, NOTE].flatMap((part) =>
      broken(BEFORE[part]![0]!).map(([how, boxes]) => [part, how, boxes]),
    ) as [string, string, Box[]][],
  )('throws when %s is %s', async (part, _how, boxes) => {
    await expect(run(everywhere(part, boxes)).result).rejects.toThrow(
      `${part} is not one shown box`,
    )
  })

  const EXAMPLE_PROBLEM = `${EXAMPLE} is not shown only while nothing is picked`
  const line = BEFORE[EXAMPLE]![0]!

  it.each<[string, Run]>([
    [
      'the example line is missing before the choice',
      { attempts: [{ ...CHOOSE, before: { ...BEFORE, [EXAMPLE]: [] } }] },
    ],
    [
      'the example line is hidden before the choice',
      {
        attempts: [
          {
            ...CHOOSE,
            before: { ...BEFORE, [EXAMPLE]: [{ ...line, shown: false }] },
          },
        ],
      },
    ],
    [
      'the example line is doubled before the choice',
      {
        attempts: [
          { ...CHOOSE, before: { ...BEFORE, [EXAMPLE]: [line, line] } },
        ],
      },
    ],
    [
      'the example line stays after the choice',
      { attempts: [{ ...CHOOSE, after: { ...AFTER, [EXAMPLE]: [line] } }] },
    ],
    [
      'the example line is there around the dropping press',
      { drop: { ...DROP, before: BEFORE, after: BEFORE } },
    ],
  ])('throws when %s', async (_case, options) => {
    await expect(run(options).result).rejects.toThrow(EXAMPLE_PROBLEM)
  })
})
