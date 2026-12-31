interface Sample {
  frames: { t: number; movers: { selector: string; changed: string[] }[] }[]
}

declare const step: {
  gate: 'G19'
  sizes: number[]
  states: string[]
  run(
    page: { evaluate(expression: string): Promise<unknown> },
    context: {
      sampleMotion(action: unknown, options: unknown): Promise<Sample>
      reach(options: { reducedMotion: boolean }): Promise<unknown>
    },
  ): Promise<{ name: string; sample: Sample }[]>
}

export default step
