import type { MotionSample } from '../lib/motion-budget.mjs'

export interface G19Entry {
  step: string
  state: string
  size: number | string
  result: {
    name: string
    sample: MotionSample
    budget?: { maxMoving?: number; settleMs?: number }
  }[]
}

declare const gate: {
  id: 'G19'
  title: 'One moving thing'
  verdict(parts: { G19?: G19Entry[] }): {
    status: 'pass' | 'fail' | 'skipped'
    summary: string
    measured?: unknown[]
    failures: unknown[]
    manual: unknown[]
  }
}

export default gate
