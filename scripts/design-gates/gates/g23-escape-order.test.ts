import { describe, expect, it } from 'vitest'

import gate, { type G23Entry, type G23Result } from './g23-escape-order.mjs'

const RELEASED = { pressed: false, noteOpen: true, focusOnStep: true }

function entry(result: Partial<G23Result> = {}, size = 1280): G23Entry {
  return {
    step: 'g23-escape-order',
    state: 'job-note-open',
    size,
    result: { found: true, held: true, afterEscape: RELEASED, ...result },
  }
}

const verdict = (...entries: G23Entry[]) => gate.verdict({ G23: entries })
const reasons = (...entries: G23Entry[]) =>
  verdict(...entries).failures.map((failure) => failure.reason)

describe('G23 Escape order', () => {
  it('passes when Escape releases the held step and nothing else', () => {
    expect(verdict(entry(), entry({}, 390))).toMatchObject({
      status: 'pass',
      summary: '2 runs; 0 failures',
      failures: [],
    })
  })

  it('fails a step that did not hold, and judges nothing after it', () => {
    const afterEscape = { ...RELEASED, noteOpen: false }

    expect(reasons(entry({ held: false, afterEscape }))).toEqual([
      'step 2 did not hold when pressed',
    ])
  })

  it.each([
    ['pressed', true, 'step 2 is still held after one Escape'],
    ['noteOpen', false, 'Escape folded the note'],
    ['focusOnStep', false, "focus left the step's button"],
  ])('fails when %s is %s after Escape', (field, value, reason) => {
    const afterEscape = { ...RELEASED, [field]: value }
    const result = verdict(entry({ afterEscape }, 390))

    expect(result.status).toBe('fail')
    expect(result.failures).toEqual([
      {
        selector: '.wz-step[data-step="2"] .wz-step-hold',
        text: `g23-escape-order / job-note-open: ${reason}`,
        reason,
        viewport: 390,
      },
    ])
  })

  it('skips when no entry has a step 2', () => {
    expect(verdict(entry({ found: false })).status).toBe('skipped')
    expect(gate.verdict({}).status).toBe('skipped')
  })

  it('fails the entry without a step 2 while another has one', () => {
    const result = verdict(entry(), entry({ found: false }, 390))

    expect(result.status).toBe('fail')
    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].viewport).toBe(390)
  })
})
