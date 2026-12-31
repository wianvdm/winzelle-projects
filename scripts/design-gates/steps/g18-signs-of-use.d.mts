import type { G18Result } from '../gates/g18-signs-of-use.mjs'

declare const step: {
  gate: 'G18'
  sizes: number[]
  states: 'all'
  run(
    page: {
      call(name: string, ...args: unknown[]): Promise<unknown>
      send(method: string, params: unknown): Promise<unknown>
    },
    context: { viewport: { width: number; height: number; mobile: boolean } },
  ): Promise<G18Result>
}

export default step
