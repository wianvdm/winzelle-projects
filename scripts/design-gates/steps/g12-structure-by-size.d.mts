export function isRendered(element: Element): boolean

declare const step: {
  gate: 'G12'
  sizes: number[]
  states: string[]
  run(page: {
    call(name: string): Promise<unknown>
    evaluate(expression: string): Promise<unknown>
  }): Promise<{ landmarks: Record<string, { id: number }[]> }>
}

export default step
