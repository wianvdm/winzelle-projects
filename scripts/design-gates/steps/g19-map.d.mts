interface Sample {
  frames: { t: number; movers: { selector: string; changed: string[] }[] }[]
  documentScroll: { t: number; y: number }[]
}

interface Budget {
  settleMs?: number
  maxMoving: number
}

declare const step: {
  gate: 'G19'
  sizes: number[]
  states: string[]
  run(
    page: {
      evaluate(expression: string): Promise<unknown>
      pressId(selector: string): Promise<number>
      pressPoint(id: number): Promise<{ x: number; y: number }>
      call(
        name: 'motion.waitForRest',
      ): Promise<{ rest: boolean; moving: string[] }>
    },
    context: {
      sampleMotion(action: unknown, options: unknown): Promise<Sample>
      reach(options: { reducedMotion: boolean }): Promise<unknown>
    },
  ): Promise<{ name: string; sample: Sample; budget: Budget }[]>
}

export default step
