declare const step: {
  gate: 'G20'
  sizes: number[]
  states: string[]
  run(
    page: { evaluate(expression: string): Promise<unknown> },
    context: {
      state: string
      overlapPairs(pairs: { a: string; b: string }[]): Promise<unknown>
    },
  ): Promise<unknown>
}

export default step
