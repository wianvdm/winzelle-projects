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

interface Finding {
  selector: string
  text: string
  axis: 'x' | 'page'
  clippedBy: string
}

export function dialogFindings(measure: DialogMeasure): Finding[]

interface BehindReading {
  isOpen: boolean
  scroll: string
  elements: {
    selector: string
    box: number[] | null
    isRail: boolean
  }[]
}

export function behindFindings(
  open: BehindReading,
  closed: BehindReading,
): Finding[]

declare const step: {
  gate: 'G6'
  sizes: number[]
  states: string[]
  run: (
    page: {
      send: (method: string, params: object) => Promise<unknown>
      call: (name: string) => Promise<unknown>
      evaluate: (expression: string) => Promise<unknown>
      mouseAway: () => Promise<unknown>
    },
    context: { size: number; reach: () => Promise<unknown> },
  ) => Promise<{ runs: { width: number; clipped: { text: string }[] }[] }>
}
export default step
