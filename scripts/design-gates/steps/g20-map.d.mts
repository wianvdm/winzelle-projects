interface Pair {
  a: string
  b: string
  sizes: number[]
  states: 'all'
}

interface Measured {
  a: string
  b: string
  area: number
  missing?: ('a' | 'b')[]
  hidden?: ('a' | 'b')[]
  clipped?: boolean
}

declare const step: {
  gate: 'G20'
  sizes: number[]
  states: string[]
  run(
    page: { evaluate(expression: string): Promise<unknown> },
    context: {
      state: string
      overlapPairs(pairs: Pair[]): Promise<Measured[]>
    },
  ): Promise<Measured[]>
}

export default step
