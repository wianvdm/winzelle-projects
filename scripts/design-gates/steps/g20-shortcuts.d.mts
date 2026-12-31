import type { MeasuredOverlap } from '../lib/overlap.mjs'

declare const step: {
  gate: 'G20'
  sizes: number[]
  states: string[]
  run(
    page: { evaluate(expression: string): Promise<unknown> },
    context: {
      state: string
      overlapPairs(
        pairs: { a: string; b: string; sizes: number[]; states: 'all' }[],
      ): Promise<MeasuredOverlap[]>
    },
  ): Promise<MeasuredOverlap[]>
}

export default step
