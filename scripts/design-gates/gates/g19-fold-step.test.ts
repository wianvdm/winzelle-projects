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

interface Run {
  /** The note before and after each of the two presses. */
  notes?: { expanded: string; shown: boolean }[]
  motion?: ReturnType<typeof sampleOf>
  reduced?: ReturnType<typeof sampleOf>
}

function run({
  notes = [FOLDED, OPEN, FOLDED, OPEN],
  motion = REVEALED,
  reduced = INSTANT,
}: Run = {}) {
  const readings = [...notes]
  const samples = [motion, reduced]
  const reaches: unknown[] = []
  const result = step.run(
    { evaluate: async () => readings.shift() },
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
