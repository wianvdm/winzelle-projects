import type { G25Result } from '../gates/g25-suburb-key.mjs'

export interface G25Page {
  evaluate(expression: string): Promise<unknown>
  call(name: string, ...args: unknown[]): Promise<unknown>
  send(method: string, params?: Record<string, unknown>): Promise<unknown>
  click(point: { x: number; y: number }): Promise<void>
}

export interface G25Context {
  size: number
  viewport: { width: number; height: number; mobile: boolean }
  press(selector: string): Promise<unknown>
  key(name: string): Promise<unknown>
}

declare const step: {
  gate: 'G25'
  sizes: number[]
  states: string[]
  run(page: G25Page, context: G25Context): Promise<G25Result>
}

export default step
