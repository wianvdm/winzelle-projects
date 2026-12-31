interface Sample {
  documentScroll: unknown[]
  frames: unknown[]
}

interface Point {
  x: number
  y: number
}

declare const step: {
  gate: 'G19'
  sizes: number[]
  states: string[]
  run(
    page: {
      evaluate(expression: string): Promise<unknown>
      call(name: string): Promise<unknown>
      send(method: string, params: unknown): Promise<unknown>
      pressId(selector: string): Promise<number>
      pressPoint(id: number): Promise<Point>
    },
    context: {
      size: number
      sampleMotion(action: unknown, options: unknown): Promise<Sample>
      reach(options: { reducedMotion: boolean }): Promise<unknown>
    },
  ): Promise<{ name: string; sample: Sample }[]>
}

export default step
