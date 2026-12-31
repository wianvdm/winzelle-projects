import { describe, expect, it } from 'vitest'

import step from '../steps/g19-notes.mjs'

// Selectors as the probe names them on the page.
const printPath = (position: number) =>
  `#wz-prints > figure.wz-pin.wz-pin-print:nth-of-type(${position})`
const FILM = `${printPath(1)} > div.wz-print-frame > div.wz-notes-film`
const OTHER_FILM = `${printPath(2)} > div.wz-print-frame > div.wz-notes-film`
const BUTTON = `${printPath(1)} > div.wz-notes-bar > button.wz-notes-lift`

const names = { film: FILM, button: BUTTON }
const LYING = { names, pressed: 'false', opacity: '1', displaced: false }
const LIFTED = { names, pressed: 'true', opacity: '0', displaced: true }

const moved = (selector: string) => ({
  selector,
  changed: ['transform', 'opacity', 'box'],
})
const resized = (selector: string) => ({ selector, changed: ['box'] })

/** A sample with one frame for every list of movers. */
const sampleOf = (...frames: ReturnType<typeof moved>[][]) => ({
  frames: frames.map((movers, index) => ({ t: index * 50, movers })),
})

const MOVED = sampleOf([moved(FILM), resized(BUTTON)], [moved(FILM)])
const INSTANT = sampleOf([moved(FILM), resized(BUTTON)])
const STILL = sampleOf()

// The presses in order, and the readings of the notes around them.
const PRESSES = [
  'after the lift',
  'after the lay-back',
  'after the lift under reduced motion',
  'after the lay-back under reduced motion',
]
const SAMPLES = [MOVED, MOVED, INSTANT, INSTANT]
const READINGS = [LYING, LIFTED, LYING, LYING, LIFTED, LYING]
const READING_NAMES = [
  'before the press',
  PRESSES[0],
  PRESSES[1],
  'before the press under reduced motion',
  PRESSES[2],
  PRESSES[3],
]

interface Run {
  samples?: { frames: unknown[] }[]
  readings?: unknown[]
  rest?: { rest: boolean; moving: string[] }
}

function run({
  samples = SAMPLES,
  readings = READINGS,
  rest = { rest: true, moving: [] },
}: Run = {}) {
  const sampleQueue = [...samples]
  const readingQueue = [...readings]
  const reaches: unknown[] = []
  const result = step.run(
    {
      evaluate: async (expression) =>
        expression.includes('.focus(') ? undefined : readingQueue.shift(),
      call: async () => rest,
      send: async () => undefined,
      pressId: async () => 1,
      pressPoint: async () => ({ x: 10, y: 10 }),
    },
    {
      sampleMotion: async () => sampleQueue.shift() ?? STILL,
      reach: async (options) => reaches.push(options),
    },
  )
  return { result, reaches }
}

const replaced = <Item>(items: Item[], index: number, item: Item) =>
  items.map((current, position) => (position === index ? item : current))

const EVERY_PRESS = PRESSES.map((when, index) => ({ when, index }))
const NO_FILM =
  'the film did not move its transform; the film did not move its opacity'

describe("G19's notes step", () => {
  it('returns the four samples when only the film moves', async () => {
    const { result, reaches } = run()
    const budget = { maxMoving: 2 }
    await expect(result).resolves.toEqual([
      { name: 'notes lift', sample: MOVED, budget },
      { name: 'notes lay-back', sample: MOVED, budget },
      { name: 'notes lift reduced', sample: INSTANT, budget },
      { name: 'notes lay-back reduced', sample: INSTANT, budget },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  describe.each(EVERY_PRESS)('$when', ({ when, index }) => {
    const withSample = (sample: { frames: unknown[] }) =>
      run({ samples: replaced(SAMPLES, index, sample) }).result

    it('throws when nothing moved', async () => {
      await expect(withSample(STILL)).rejects.toThrow(
        new Error(`G19 ${when}: ${NO_FILM}`),
      )
    })

    it('throws when something else moved instead', async () => {
      const sample = sampleOf([moved('#wz-panel')])
      await expect(withSample(sample)).rejects.toThrow(
        `G19 ${when}: ${NO_FILM}; #wz-panel moved its transform`,
      )
    })

    it('throws when something else moved in one frame beside the film', async () => {
      const sample = sampleOf([moved(FILM)], [moved(FILM), resized('html')])
      await expect(withSample(sample)).rejects.toThrow(
        new Error(`G19 ${when}: html moved its box`),
      )
    })

    it('throws when a second film moved too', async () => {
      const sample = sampleOf([moved(FILM), moved(OTHER_FILM)])
      await expect(withSample(sample)).rejects.toThrow(
        `G19 ${when}: ${OTHER_FILM} moved its transform`,
      )
    })

    it('throws when the whole print moved and took the film along', async () => {
      const sample = sampleOf([moved(printPath(1))])
      await expect(withSample(sample)).rejects.toThrow(NO_FILM)
    })

    it('throws when only the button changed', async () => {
      await expect(withSample(sampleOf([resized(BUTTON)]))).rejects.toThrow(
        new Error(`G19 ${when}: ${NO_FILM}`),
      )
    })

    it('throws when the button keeps changing beside the film', async () => {
      const both = [moved(FILM), resized(BUTTON)]
      await expect(withSample(sampleOf(both, both))).rejects.toThrow(
        new Error(`G19 ${when}: the button changed in 2 frames, not one`),
      )
    })

    it('throws when the button does more than change its words', async () => {
      const sample = sampleOf([moved(FILM), moved(BUTTON)])
      await expect(withSample(sample)).rejects.toThrow(
        `G19 ${when}: ${BUTTON} moved its transform; ${BUTTON} moved its opacity`,
      )
    })
  })

  it.each(READING_NAMES.map((when, index) => ({ when, index })))(
    'throws when the notes are in the wrong state $when',
    async ({ when, index }) => {
      const wrong = READINGS[index] === LYING ? LIFTED : LYING
      const readings = replaced(READINGS, index, wrong)
      await expect(run({ readings }).result).rejects.toThrow(
        `G19 ${when}: the notes read aria-pressed ${wrong.pressed}`,
      )
    },
  )

  it.each([
    ['the button alone is wrong', { ...LIFTED, pressed: 'false' }],
    ['the film still shows', { ...LIFTED, opacity: '0.4' }],
    ['the film faded in place', { ...LIFTED, displaced: false }],
  ])('throws when after the lift %s', async (_case, reading) => {
    const readings = replaced<unknown>(READINGS, 1, reading)
    await expect(run({ readings }).result).rejects.toThrow(
      'G19 after the lift: ',
    )
  })

  it('throws when the print has no film or button', async () => {
    await expect(run({ readings: [null] }).result).rejects.toThrow(
      'G19 before the press: .wz-work-waterproof-roof has no notes film or lift button',
    )
  })

  it('throws when the page does not come to rest', async () => {
    const rest = { rest: false, moving: ['#wz-sticky'] }
    await expect(run({ rest }).result).rejects.toThrow(
      'G19 before the press: no rest; moving: #wz-sticky',
    )
  })
})
