import { describe, expect, it } from 'vitest'

import gate from './g19-one-moving-thing.mjs'

const sample = (lastChangeMs: number | null = 100) => ({
  reducedMotion: false,
  lastChangeMs,
  frames:
    lastChangeMs === null
      ? []
      : [
          {
            t: lastChangeMs,
            movers: [{ selector: '.mover', changed: ['transform'] }],
          },
        ],
})

describe('G19 One moving thing', () => {
  it('skips when no entry returned a sample', () => {
    expect(
      gate.verdict({
        G19: [{ step: 's', state: 'load', size: 1280, result: [] }],
      }),
    ).toMatchObject({ status: 'skipped', failures: [] })
  })

  it('counts samples and those with no motion', () => {
    const result = gate.verdict({
      G19: [
        {
          step: 'g19-test',
          state: 'load',
          size: 1280,
          result: [
            { name: 'moving', sample: sample() },
            { name: 'still', sample: sample(null) },
          ],
        },
      ],
    })
    expect(result).toMatchObject({
      status: 'pass',
      summary: '2 samples; 1 with nothing moving; 0 budget failures',
    })
  })

  it('adds step, state, sample name and viewport to failures', () => {
    const result = gate.verdict({
      G19: [
        {
          step: 'g19-test',
          state: 'load',
          size: 390,
          result: [{ name: 'late', sample: sample(300) }],
        },
      ],
    })
    expect(result.status).toBe('fail')
    expect(result.failures[0]).toMatchObject({
      viewport: 390,
      text: 'g19-test / load / late: last change at 300ms',
    })
  })
})
