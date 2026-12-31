import { describe, expect, it } from 'vitest'

import step from '../steps/g19-film.mjs'

const PARKED = { pulled: 'false', clipX: '582' }
const PULLED = { pulled: 'true', clipX: '0' }
const MOVED = { frames: [{ t: 16, movers: [] }] }
const STILL = { frames: [] }

interface Run {
  /** The film before the press, after it, and after it under reduced motion. */
  films?: { pulled: string; clipX: string }[]
  sample?: { frames: unknown[] }
}

function run({ films = [PARKED, PULLED, PULLED], sample = MOVED }: Run = {}) {
  const readings = [...films]
  const samples = [sample, STILL]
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

describe("G19's film step", () => {
  it('returns both samples when the film moved', async () => {
    const { result, reaches } = run()
    await expect(result).resolves.toMatchObject([
      { name: 'film', sample: MOVED },
      { name: 'film reduced', sample: STILL },
    ])
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it('throws when the normal sample has no frames', async () => {
    await expect(run({ sample: STILL }).result).rejects.toThrow(
      'G19 after the press: the sample saw nothing move',
    )
  })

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
