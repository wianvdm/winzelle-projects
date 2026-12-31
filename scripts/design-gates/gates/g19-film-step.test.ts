import { describe, expect, it } from 'vitest'

import step from '../steps/g19-film.mjs'

const PARKED = { pulled: 'false', clipX: '582' }
const PULLED = { pulled: 'true', clipX: '0' }

// Selectors and frames as a trial of the step in Chrome reported them.
const RAIL =
  'div.wz-panel-drawing:nth-of-type(2) > figure.wz-drawing > div.wz-film-rail:nth-of-type(1)'
const TAB = `#wz-panel > ${RAIL} > button.wz-film-tab:nth-of-type(2)`
// The tab's words change before it slides, and then they move on their own.
const TAB_TEXT = `${RAIL} > button.wz-film-tab:nth-of-type(2) > span.wz-film-text:nth-of-type(2)`
const EDGE =
  'div.wz-panel-drawing:nth-of-type(2) > figure.wz-drawing > div.wz-canvas:nth-of-type(2) > svg > g.wz-film-edge-group:nth-of-type(3)'
const LEAF = `#wz-panel > ${RAIL} > button.wz-film-leaf:nth-of-type(1)`

const slid = (selector: string) => ({
  selector,
  changed: ['transform', 'box'],
})
const resized = (selector: string) => ({ selector, changed: ['box'] })

/** A sample with one frame for every list of movers. */
const sampleOf = (...frames: ReturnType<typeof slid>[][]) => ({
  frames: frames.map((movers, index) => ({ t: index * 50, movers })),
})

const MOVED = sampleOf(
  [resized(TAB_TEXT), resized(EDGE)],
  [slid(TAB), slid(EDGE)],
  [slid(TAB), slid(EDGE)],
)
const REDUCED = sampleOf([slid(TAB), slid(EDGE)])
const STILL = sampleOf()

interface Run {
  /** The film before the press, after it, and after it under reduced motion. */
  films?: { pulled: string; clipX: string }[]
  sample?: { frames: unknown[] }
  reduced?: { frames: unknown[] }
}

function run({
  films = [PARKED, PULLED, PULLED],
  sample = MOVED,
  reduced = REDUCED,
}: Run = {}) {
  const readings = [...films]
  const samples = [sample, reduced]
  const reaches: unknown[] = []
  const result = step.run(
    { evaluate: async () => readings.shift() },
    {
      sampleMotion: async () => samples.shift() ?? STILL,
      reach: async (options) => reaches.push(options),
    },
  )
  return { result, reaches }
}

const NO_TAB = 'the tab (button.wz-film-tab) did not move'
const NO_EDGE = "the film's edge (g.wz-film-edge-group) did not move"

const WRONG_MOVERS: [string, ReturnType<typeof sampleOf>, string][] = [
  [
    'only an unrelated element moves',
    sampleOf([slid(LEAF)]),
    `${NO_TAB}; ${NO_EDGE}; ${LEAF} moved`,
  ],
  ['only the tab moves', sampleOf([slid(TAB)]), NO_EDGE],
  ['only the edge moves', sampleOf([slid(EDGE)]), NO_TAB],
  [
    'a third element moves in one frame beside them',
    sampleOf([slid(TAB), slid(EDGE), resized(LEAF)]),
    `${LEAF} moved`,
  ],
  [
    'only the words in the tab move beside the edge',
    sampleOf([resized(TAB_TEXT), slid(EDGE)]),
    NO_TAB,
  ],
  [
    'the edge only changes its box, as it does when its hit strip goes',
    sampleOf([slid(TAB), resized(EDGE)]),
    NO_EDGE,
  ],
]

describe("G19's film step", () => {
  it('returns both samples for samples shaped like real ones', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toMatchObject([
      { name: 'film', sample: MOVED },
      { name: 'film reduced', sample: REDUCED },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it('returns when the parts move in separate frames', async () => {
    const sample = sampleOf([slid(TAB)], [slid(EDGE)])
    await expect(run({ sample }).result).resolves.toHaveLength(2)
  })

  it('returns when the reduced sample has no frames', async () => {
    await expect(run({ reduced: STILL }).result).resolves.toHaveLength(2)
  })

  it('throws when the normal sample has no frames', async () => {
    await expect(run({ sample: STILL }).result).rejects.toThrow(
      new Error(`G19 after the press: ${NO_TAB}; ${NO_EDGE}`),
    )
  })

  it.each(WRONG_MOVERS)('throws when %s', async (_case, sample, problem) => {
    await expect(run({ sample }).result).rejects.toThrow(
      new Error(`G19 after the press: ${problem}`),
    )
  })

  it.each(WRONG_MOVERS)(
    'throws under reduced motion when %s',
    async (_case, reduced, problem) => {
      await expect(run({ reduced }).result).rejects.toThrow(
        new Error(`G19 after the press under reduced motion: ${problem}`),
      )
    },
  )

  it.each([
    [
      'the tab is not pressed afterwards',
      [PARKED, { ...PULLED, pulled: 'false' }],
      'G19 after the press: ',
    ],
    [
      'the clip is not at 0 afterwards',
      [PARKED, { ...PULLED, clipX: '12.5' }],
      'G19 after the press: ',
    ],
    ['the film was not parked before', [PULLED], 'G19 before the press: '],
    [
      'the film does not get to its end under reduced motion',
      [PARKED, PULLED, PARKED],
      'G19 after the press under reduced motion: ',
    ],
  ])('throws when %s', async (_case, films, message) => {
    await expect(run({ films }).result).rejects.toThrow(message)
  })
})
