import { describe, expect, it } from 'vitest'

import step from '../steps/g19-fold.mjs'

const FOLDED = { expanded: 'false', shown: false, clip: 'none' }
const OPEN = { expanded: 'true', shown: true, clip: 'none', inView: true }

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

// What the page recorded during a press, in Chrome's own strings.
const RUN = {
  clips: ['inset(0px 0px 100%)', 'inset(0px)'],
  direction: 'normal',
  delay: 0,
  iterations: 1,
}
const STARTED = {
  name: 'wz-fold-reveal',
  onBody: true,
  duration: '0.2s',
  run: RUN as typeof RUN | undefined,
}
const WATCHED = ['inset(0px 0px 62.1862%)', 'inset(0px 0px 4.29421%)', 'none']
const UNSEEN = ['none', 'none']

/** One press with motion on; what is left out is as on a right page. */
interface Attempt {
  motion?: ReturnType<typeof sampleOf>
  motionStarts?: (typeof STARTED)[]
  clips?: string[]
}

// A first frame slower than the reveal: the page grown, the steps open.
const SLOW: Attempt = { motion: INSTANT, clips: UNSEEN }

interface Run extends Attempt {
  /** The note before and after each press. */
  notes?: {
    expanded: string
    shown: boolean
    clip: string
    inView?: boolean
  }[]
  /** Further presses with motion on, on fresh pages. */
  retries?: Attempt[]
  reduced?: ReturnType<typeof sampleOf>
  reducedStarts?: (typeof STARTED)[]
  /** Whether the page came to rest after the scroll to the strip. */
  atRest?: boolean
}

const pressed = ({
  motion = REVEALED,
  motionStarts = [STARTED],
  clips = WATCHED,
}: Attempt) => ({ sample: motion, record: { starts: motionStarts, clips } })

function run({
  notes,
  retries = [],
  reduced = INSTANT,
  reducedStarts = [],
  atRest = true,
  ...first
}: Run = {}) {
  const presses = [
    ...[first, ...retries].map(pressed),
    { sample: reduced, record: { starts: reducedStarts, clips: UNSEEN } },
  ]
  const readings = [...(notes ?? presses.flatMap(() => [FOLDED, OPEN]))]
  const records = presses.map((press) => press.record)
  const samples = presses.map((press) => press.sample)
  const evaluate = async (expression: string) => {
    if (expression.includes('addEventListener')) return undefined
    if (expression.includes('removeEventListener')) return records.shift()
    return readings.shift()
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
      sampleMotion: async () => samples.shift()!,
      reach: async (options) => reaches.push(options),
    },
  )
  return { result, reaches }
}

const MOTION = { reducedMotion: false }
const REDUCED = { reducedMotion: true }
const NOT_SEEN =
  'G19 with motion: the reveal was not seen in 3 attempts: the page grew and wz-fold-reveal started, but no frame caught the steps partly clipped'

describe("G19's fold step", () => {
  it('returns both samples when the reveal moved', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toEqual([
      { name: 'reveal', sample: REVEALED },
      { name: 'reveal, reduced motion', sample: INSTANT },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it('tries a fresh page when no frame caught the reveal', async () => {
    const { result, reaches } = run({ ...SLOW, retries: [{}] })
    await expect(result).resolves.toEqual([
      { name: 'reveal', sample: REVEALED },
      { name: 'reveal, reduced motion', sample: INSTANT },
    ])
    expect(reaches).toEqual([MOTION, REDUCED])
  })

  it.each<[string, Attempt]>([
    ['only the page grew', SLOW],
    ['no frame shows the clip part way', { clips: UNSEEN }],
    [
      'the frames go from shut straight to open',
      { clips: ['inset(0px 0px 100%)', 'none'] },
    ],
    [
      'the animation was gone at its start event',
      { motionStarts: [{ ...STARTED, run: undefined }] },
    ],
    ['the sampler missed the clip', { motion: INSTANT }],
  ])('gives up after three attempts where %s', async (_case, attempt) => {
    const { result, reaches } = run({ ...attempt, retries: [attempt, attempt] })
    await expect(result).rejects.toThrow(new Error(NOT_SEEN))
    expect(reaches).toEqual([MOTION, MOTION])
  })

  it.each<[string, Attempt, string]>([
    [
      'something else moves',
      { motion: sampleOf([GROWS], [TITLE]) },
      'moved its transform',
    ],
    ['nothing moved', { motion: STILL }, 'the sample saw nothing open'],
    ['no animation started', { motionStarts: [] }, 'saw none'],
    [
      'both keyframes are open',
      {
        motion: INSTANT,
        motionStarts: [
          { ...STARTED, run: { ...RUN, clips: ['inset(0px)', 'inset(0px)'] } },
        ],
      },
      'runs inset(0px) to inset(0px), normal',
    ],
    [
      'the keyframes are reversed',
      {
        motionStarts: [
          { ...STARTED, run: { ...RUN, clips: [...RUN.clips].reverse() } },
        ],
      },
      'runs inset(0px) to inset(0px 0px 100%), normal',
    ],
    [
      'the keyframes run backwards',
      {
        motionStarts: [{ ...STARTED, run: { ...RUN, direction: 'reverse' } }],
      },
      'reverse, delay 0, iterations 1; expected',
    ],
    [
      'the reveal waits before it starts',
      { motionStarts: [{ ...STARTED, run: { ...RUN, delay: 500 } }] },
      'delay 500',
    ],
    [
      'the reveal plays twice',
      { motionStarts: [{ ...STARTED, run: { ...RUN, iterations: 2 } }] },
      'iterations 2',
    ],
    [
      'the steps close while they should open',
      { clips: ['inset(0px 0px 4%)', 'inset(0px 0px 62%)'] },
      'clip-path does not only open: inset(0px 0px 4%), inset(0px 0px 62%)',
    ],
    [
      'the steps clip from another side',
      { clips: ['inset(0px 40% 0px 0px)'] },
      'clip-path does not only open: inset(0px 40% 0px 0px)',
    ],
  ])('throws at once when %s', async (_case, attempt, message) => {
    const { result, reaches } = run({ ...attempt, retries: [{}] })
    await expect(result).rejects.toThrow(message)
    expect(reaches).toEqual([])
  })

  it.each([
    ['with motion', [FOLDED, { ...OPEN, clip: 'inset(0px 0px 100%)' }]],
    [
      'under reduced motion',
      [FOLDED, OPEN, FOLDED, { ...OPEN, clip: 'inset(0px 0px 100%)' }],
    ],
  ])('throws when a clip is left on the steps %s', async (when, notes) => {
    await expect(run({ notes }).result).rejects.toThrow(
      `G19 after the press ${when}: the note reads expanded true, shown true, clip inset(0px 0px 100%), inView true`,
    )
  })

  it('throws when the steps open outside the window', async () => {
    const { result } = run({ notes: [FOLDED, { ...OPEN, inView: false }] })
    await expect(result).rejects.toThrow('inView false; expected')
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
