export interface G22Hit {
  point: string
  onCarbon: boolean
  receiver?: string | null
}

export interface G22Reading {
  exists: boolean
  doubled?: string[]
  shown?: boolean
  text?: string | null
  link?: string | null
  field?: string | null
  box?: { top: number; left: number; bottom: number; right: number } | null
  viewport?: { width: number; height: number }
  hits?: G22Hit[]
}

export interface G22Entry {
  step: string
  state: string
  size: number | string
  result: { load?: G22Reading; typed?: G22Reading } | null
}

export const COMPUTER_SIZE_PX: number
export const CARBON_SELECTOR: string
export const TYPED_SUBURB: string
export const TYPED_MESSAGE: string

declare const gate: {
  id: 'G22'
  title: 'Docket in the first screen'
  verdict(parts: { G22?: G22Entry[] }): {
    status: 'pass' | 'fail' | 'unknown'
    summary: string
    measured?: unknown[]
    failures: { selector: string; reason: string; viewport: number | string }[]
    manual: unknown[]
  }
}

export default gate
