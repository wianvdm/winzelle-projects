export interface G23Result {
  found: boolean
  held?: boolean
  afterEscape?: {
    pressed: boolean
    noteOpen: boolean
    focusOnStep: boolean
  }
}

export interface G23Entry {
  step: string
  state: string
  size: number | string
  result: G23Result
}

export interface G23Failure {
  selector: string
  text: string
  reason: string
  viewport: number | string
}

declare const gate: {
  id: 'G23'
  title: 'Escape order'
  verdict(parts: { G23?: G23Entry[] }): {
    status: 'pass' | 'fail' | 'skipped'
    summary: string
    measured?: unknown[]
    failures: G23Failure[]
    manual: unknown[]
  }
}

export default gate
