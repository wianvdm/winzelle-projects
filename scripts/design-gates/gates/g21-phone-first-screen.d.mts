export interface G21Hit {
  point: string
  onLink: boolean
  receiver?: string | null
}

export interface G21Entry {
  step: string
  state: string
  size: number | string
  result: {
    exists: boolean
    shown?: boolean
    box?: { top: number; left: number; bottom: number; right: number }
    viewport?: { width: number; height: number }
    hits?: G21Hit[]
  } | null
}

export const HERO_SELECTOR: string
export const HIT_POINTS: { name: string; across: number; down: number }[]
export const PHONE_SIZE_PX: number

declare const gate: {
  id: 'G21'
  title: 'Phone first screen'
  verdict(parts: { G21?: G21Entry[] }): {
    status: 'pass' | 'fail' | 'skipped' | 'unknown'
    summary: string
    measured?: unknown[]
    failures: { selector: string; reason: string; viewport: number | string }[]
    manual: unknown[]
  }
}

export default gate
