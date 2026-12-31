interface DialogPart {
  selector: string
  text: string
  left: number
  right: number
}

interface DialogMeasure {
  scrollWidth?: number
  clientWidth?: number
  left: number
  parts?: DialogPart[]
}

export function dialogFindings(measure: DialogMeasure): {
  selector: string
  text: string
  axis: 'x'
  clippedBy: string
}[]

declare const step: {
  gate: 'G6'
  sizes: number[]
  states: string[]
  run: (
    page: {
      send: (method: string, params: object) => Promise<unknown>
      call: (name: string) => Promise<unknown>
      evaluate: (expression: string) => Promise<unknown>
    },
    context: { size: number },
  ) => Promise<{ runs: { width: number; clipped: { text: string }[] }[] }>
}
export default step
