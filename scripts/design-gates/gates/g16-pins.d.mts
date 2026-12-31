export interface G16Pin {
  selector: string
  pseudo: '::before' | '::after'
  size: number
  offset: number
  static: boolean
  covered: boolean
  hit: string | null
  behindModal: boolean
  /** Covered by the open, hanging site note, on a host outside its sheet. */
  underSiteNote: boolean
  reason?: string
}

export interface G16Entry {
  step: string
  state: string
  size: number | string
  result: {
    pins: G16Pin[]
    misplaced: {
      selector: string
      top: string
      width: string
      height: string
    }[]
    unpositioned: string[]
  }
}

export interface G16Failure {
  selector: string
  text: string
  reason: string
  viewport: number | string
}

export interface G16Run {
  state: string
  viewport: number | string
  pins: number
  worstOffset: number | null
  covered: number
  unpositioned: number
  behindModal: number
  /** The pins the open site note covers; absent when there are none. */
  underSiteNote?: string[]
}

declare const gate: {
  id: 'G16'
  title: 'Pins'
  verdict(parts: { G16?: G16Entry[] }): {
    status: 'pass' | 'fail' | 'skipped'
    summary: string
    measured?: G16Run[]
    failures: G16Failure[]
    manual: unknown[]
  }
}

export default gate
