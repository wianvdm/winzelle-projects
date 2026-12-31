import type { G17Result } from '../gates/g17-board-contrast.mjs'

declare const step: {
  gate: 'G17'
  sizes: number[]
  states: string[]
  run(
    page: {
      call(name: string, ...args: unknown[]): Promise<unknown>
      send(method: string, params: unknown): Promise<unknown>
    },
    context: {
      viewport: { width?: number; height: number; mobile?: boolean }
    },
  ): Promise<G17Result>
}

export default step
