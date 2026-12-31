import { describe, expect, it } from 'vitest'

import step from '../steps/g19-fold.mjs'

const FOLDED = { expanded: 'false', shown: false }
const OPEN = { expanded: 'true', shown: true }

// Selectors and properties as a trial of the step in Chrome reported them.
const GROWS = { selector: 'html', changed: ['box'] }
const CLIPS = { selector: '#wz-steps-body', changed: ['clipPath'] }
const TITLE = {
  selector:
    'button.wz-fold-button > span.wz-fold-label:nth-of-type(1) > span.wz-fold-title.wz-voice:nth-of-type(1)',
  changed: ['transform'],
}

/** A sample with one frame for every list of movers. */
const sampleOf = (...frames: (typeof GROWS)[][]) => ({
  frames: frames.map((movers, index) => ({ t: index * 50, movers })),
})

const REVEALED = sampleOf([GROWS], [CLIPS], [CLIPS])
const INSTANT = sampleOf([GROWS])
const STILL = sampleOf()

// What the page's animationstart listener recorded during a press.
const STARTED = { name: 'wz-fold-reveal', onBody: true, duration: '0.2s' }

interface Run {
  /** The note before and after each of the two presses. */
  notes?: { expanded: string; shown: boolean }[]
  motion?: ReturnType<typeof sampleOf>
  reduced?: ReturnType<typeof sampleOf>
  /** The animations that started during each press. */
  motionStarts?: (typeof STARTED)[]
  reducedStarts?: (typeof STARTED)[]
  /** Whether the page came to rest after the scroll to the strip. */
  atRest?: boolean
}

function run({
  notes = [FOLDED, OPEN, FOLDED, OPEN],
  motion = REVEALED,
  reduced = INSTANT,
  motionStarts = [STARTED],
  reducedStarts = [],
  atRest = true,
}: Run = {}) {
  const readings = [...notes]
  const starts = [motionStarts, reducedStarts]
  const evaluate = async (expression: string) => {
    if (expression.includes('addEventListener')) return undefined
    if (expression.includes('removeEventListener')) return starts.shift()
    return readings.shift()
  }
  const samples = [motion, reduced]
  const reaches: unknown[] = []
  const result = step.run(
    {
      evaluate,
      pressId: async () => 1,
      pressPoint: async () => ({ x: 0, y: 0 }),
      call: async () => ({ rest: atRest, moving: ['#wz-sticky'] }),
    },
    {
      sampleMotion: async () => samples.shift()!,
      reach: async (options) => reaches.push(options),
    },
  )
  return { result, reaches }
}

describe("G19's fold step", () => {
  it('returns both samples when the reveal moved', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toEqual([
      { name: 'reveal', sample: REVEALED },
      { name: 'reveal, reduced motion', sample: INSTANT },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it('says so when the reveal was over before the first frame', async () => {
    await expect(run({ motion: INSTANT }).result).resolves.toMatchObject([
      { name: 'reveal, over before the first frame' },
      { name: 'reveal, reduced motion' },
    ])
  })

  it('waits for rest after the scroll to the strip', async () => {
    await expect(run({ atRest: false }).result).rejects.toThrow(
      'G19 before the press: no rest; moving: #wz-sticky',
    )
  })

  it.each([
    [
      'nothing moved',
      { motion: STILL },
      'G19 with motion: the sample saw nothing open',
    ],
    [
      'nothing moved under reduced motion',
      { reduced: STILL },
      'G19 under reduced motion: the sample saw nothing open',
    ],
    [
      'something else moves beside the reveal',
      { motion: sampleOf([GROWS], [CLIPS, TITLE]) },
      `G19 with motion: ${TITLE.selector} moved its transform`,
    ],
    [
      'something else moves alone, within the budget',
      { motion: sampleOf([TITLE]) },
      `G19 with motion: ${TITLE.selector} moved its transform`,
    ],
    [
      'the steps slide as well as clip',
      {
        motion: sampleOf(
          [GROWS],
          [{ ...CLIPS, changed: ['clipPath', 'transform'] }],
        ),
      },
      'G19 with motion: #wz-steps-body moved its transform',
    ],
    [
      'the page does more than grow',
      { motion: sampleOf([{ ...GROWS, changed: ['box', 'opacity'] }]) },
      'G19 with motion: html moved its opacity',
    ],
    [
      'the steps clip under reduced motion',
      { reduced: REVEALED },
      'G19 under reduced motion: #wz-steps-body moved its clipPath',
    ],
  ])('throws when %s', async (_case, samples, message) => {
    await expect(run(samples).result).rejects.toThrow(new Error(message))
  })

  const NO_REVEAL_STARTS: [string, (typeof STARTED)[], string][] = [
    ['no animation started', [], 'none'],
    ['it started elsewhere', [{ ...STARTED, onBody: false }], 'none'],
    ['another animation started', [{ ...STARTED, name: 'wz-other' }], 'none'],
    ['it lasts no time', [{ ...STARTED, duration: '0s' }], '0s'],
    ['it started twice', [STARTED, STARTED], '0.2s, 0.2s'],
  ]
  const PATHS: [string, ReturnType<typeof sampleOf>][] = [
    ['a watched reveal', REVEALED],
    ['only the page grown', INSTANT],
  ]

  describe.each(PATHS)('with %s', (_path, motion) => {
    it.each(NO_REVEAL_STARTS)(
      'throws when %s',
      async (_case, motionStarts, seen) => {
        await expect(run({ motion, motionStarts }).result).rejects.toThrow(
          new Error(
            `G19 with motion: expected one start of wz-fold-reveal on #wz-steps-body lasting 0.2s, saw ${seen}`,
          ),
        )
      },
    )
  })

  it('throws when the reveal starts under reduced motion', async () => {
    const reducedStarts = [{ ...STARTED, duration: '0s' }]
    await expect(run({ reducedStarts }).result).rejects.toThrow(
      new Error(
        'G19 under reduced motion: wz-fold-reveal started on #wz-steps-body',
      ),
    )
  })

  it('reads the frames before t = 0 too', async () => {
    const motion = { frames: [{ t: -67, movers: [TITLE] }, ...REVEALED.frames] }
    await expect(run({ motion }).result).rejects.toThrow(TITLE.selector)
  })

  it.each([
    ['the note was already open', [OPEN], 'G19 before the press with motion: '],
    [
      'the press does not open it',
      [FOLDED, FOLDED],
      'G19 after the press with motion: ',
    ],
    [
      'the strip says open and the steps do not show',
      [FOLDED, { ...OPEN, shown: false }],
      'G19 after the press with motion: ',
    ],
    [
      'it is open again before the second press',
      [FOLDED, OPEN, OPEN],
      'G19 before the press under reduced motion: ',
    ],
    [
      'it does not open under reduced motion',
      [FOLDED, OPEN, FOLDED, FOLDED],
      'G19 after the press under reduced motion: ',
    ],
  ])('throws when %s', async (_case, notes, message) => {
    await expect(run({ notes }).result).rejects.toThrow(message)
  })
})
