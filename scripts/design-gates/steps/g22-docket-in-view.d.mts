import type { G22Entry, G22Reading } from '../gates/g22-docket-in-view.mjs'

declare const step: {
  gate: 'G22'
  sizes: number[]
  states: string[]
  run(
    page: {
      call(name: string, argument?: unknown): Promise<unknown>
      evaluate(expression: string): Promise<G22Reading>
    },
    context: {
      press(target: unknown): Promise<unknown>
      type(text: string): Promise<unknown>
    },
  ): Promise<NonNullable<G22Entry['result']>>
}

export default step
