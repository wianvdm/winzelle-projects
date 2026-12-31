import { describe, expect, it } from 'vitest'

import gate from './g20-overlap.mjs'

describe('G20 Overlap', () => {
  it('skips when every pair has a missing side', () => {
    expect(
      gate.verdict({
        G20: [
          {
            step: 's',
            state: 'load',
            size: 1280,
            result: [{ a: '.gone', b: '.b', area: 0, missing: ['a'] }],
          },
        ],
      }),
    ).toMatchObject({ status: 'skipped' })
  })

  it('treats hidden elements as present but not failing', () => {
    const result = gate.verdict({
      G20: [
        {
          step: 's',
          state: 'load',
          size: 1280,
          result: [{ a: '.a', b: '.b', area: 0, hidden: ['a'] }],
        },
      ],
    })
    expect(result).toMatchObject({
      status: 'pass',
      summary: '1 pairs (1 hidden); 0 overlapping or missing',
    })
  })

  it('lists each failing pair with its area and entry', () => {
    const result = gate.verdict({
      G20: [
        {
          step: 'g20-test',
          state: 'load',
          size: 390,
          result: [{ a: '.a', b: '.b', area: 2.25 }],
        },
      ],
    })
    expect(result.status).toBe('fail')
    expect(result.failures[0]).toMatchObject({
      viewport: 390,
      area: 2.25,
      text: 'g20-test / load: .a / .b (2.25px²)',
    })
  })
})
