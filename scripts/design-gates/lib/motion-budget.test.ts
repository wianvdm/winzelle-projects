import { describe, expect, it } from 'vitest'

import { motionBudget } from './motion-budget.mjs'

function sample(overrides = {}) {
  return {
    reducedMotion: false,
    lastChangeMs: 200,
    frames: [
      { t: 200, movers: [{ selector: '.one', changed: ['transform'] }] },
    ],
    ...overrides,
  }
}

describe('motionBudget', () => {
  it('passes one mover settled at 200ms', () => {
    expect(motionBudget(sample())).toEqual({
      ok: true,
      failures: [],
      maxMovers: 1,
      lastChangeMs: 200,
    })
  })

  it('fails two movers in one frame and names both', () => {
    const result = motionBudget(
      sample({
        frames: [
          {
            t: 20,
            movers: [
              { selector: '.one', changed: ['transform'] },
              { selector: '.two', changed: ['opacity'] },
            ],
          },
        ],
      }),
    )
    expect(result.ok).toBe(false)
    expect(result.maxMovers).toBe(2)
    expect(result.failures[0]).toMatchObject({
      selector: '.one',
      text: '2 moving things at 20ms: .one, .two',
    })
  })

  it('compares the settle time in whole milliseconds', () => {
    const within = motionBudget(sample({ lastChangeMs: 250.4 }))
    expect(within).toMatchObject({ ok: true, lastChangeMs: 250.4 })

    const over = motionBudget(sample({ lastChangeMs: 251 }))
    expect(over.ok).toBe(false)
    expect(over.failures[0].reason).toContain('within 250ms')
  })

  it('writes the frame times into a settle failure and keeps them', () => {
    const frameTimes = { longestFrameMs: 233.6, medianFrameMs: 83.3 }
    const result = motionBudget(sample({ lastChangeMs: 383.3, ...frameTimes }))
    expect(result.failures[0].text).toBe(
      'last change at 383.3ms (longest frame 233.6ms, median 83.3ms)',
    )
    expect(result).toMatchObject(frameTimes)
    expect(motionBudget(sample(frameTimes))).toMatchObject(frameTimes)
  })

  it('leaves frame times out of the text when the sample has none', () => {
    const result = motionBudget(sample({ lastChangeMs: 383.3 }))
    expect(result.failures[0].text).toBe('last change at 383.3ms')
  })

  it('fails a 2ms change under reduced motion', () => {
    const result = motionBudget(
      sample({ reducedMotion: true, lastChangeMs: 2 }),
    )
    expect(result.ok).toBe(false)
    expect(result.failures[0].reason).toContain('within 1ms')
  })

  it('allows an explicit moving count and settle budget', () => {
    const result = motionBudget(
      sample({
        lastChangeMs: 400,
        frames: [
          {
            t: 400,
            movers: [
              { selector: '.one', changed: [] },
              { selector: '.two', changed: [] },
            ],
          },
        ],
      }),
      { maxMoving: 2, settleMs: 400 },
    )
    expect(result.ok).toBe(true)
  })

  it('counts movers before zero while applying settle only after zero', () => {
    const result = motionBudget(
      sample({
        lastChangeMs: -10,
        frames: [
          {
            t: -10,
            movers: [
              { selector: '.one', changed: [] },
              { selector: '.two', changed: [] },
            ],
          },
        ],
      }),
    )
    expect(result).toMatchObject({ maxMovers: 2, lastChangeMs: -10 })
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].text).toContain('at -10ms')
  })

  it('reports a sample with no motion', () => {
    expect(motionBudget(sample({ frames: [], lastChangeMs: null }))).toEqual({
      ok: true,
      failures: [],
      maxMovers: 0,
      lastChangeMs: null,
    })
  })
})
