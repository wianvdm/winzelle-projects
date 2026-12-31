import type { MeasuredOverlap } from '../lib/overlap.mjs'

export interface G20Entry {
  step: string
  state: string
  size: number | string
  result: MeasuredOverlap[]
}

declare const gate: {
  id: 'G20'
  title: 'Overlap'
  verdict(parts: { G20?: G20Entry[] }): {
    status: 'pass' | 'fail' | 'skipped'
    summary: string
    measured?: unknown[]
    failures: unknown[]
    manual: unknown[]
  }
}

export default gate
