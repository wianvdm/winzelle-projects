// Declarations for gates.mjs so the vitest suite typechecks under tsc --noEmit.

export type GateStatus = 'pass' | 'fail' | 'manual' | 'skipped' | 'unknown'

export interface Gate {
  id: string
  title: string
  status: GateStatus
  summary: string
  failures: unknown[]
  manual: unknown[]
  pending?: unknown[]
  [key: string]: unknown
}

export interface GateEntry {
  step: string
  state: string
  size: number | string
  result: unknown
}

export interface StateReach {
  state: string
  size: number | string
  reached: boolean
  ms: number
  error?: string
}

export interface GateModule {
  id: string
  title: string
  file?: string
  verdict(
    parts: Record<string, unknown>,
    survey: unknown,
  ): Omit<Gate, 'id' | 'title'>
}

export interface RequestVerdict {
  allowed: boolean
  kind: string
  reason?: string
  /** The probe answers this request itself; it never reaches the host. */
  stubbed?: boolean
}

export interface ProbeViewport {
  width: number
  height: number
  mobile: boolean
}

export const VIEWPORTS: Record<number, ProbeViewport>
export const REFLOW_WIDTHS: number[]
export function reflowViewport(width: number): ProbeViewport
export const INSTANT_MS: number

export interface ProbeResult {
  page: string
  gates: Record<string, Gate>
  /** What the page had at survey time; null when no survey ran. */
  survey?: Record<string, unknown> | null
  states?: StateReach[]
  [key: string]: unknown
}

export interface GateOutcome {
  ok: boolean
  failed: string[]
  unknown: string[]
  skipped: string[]
  manual: string[]
  screenshots: string[]
  states: string[]
}

export interface RequestState {
  /** True once the probe has pressed the map's "Show the map" control. */
  mapActive?: boolean
}

export function classifyRequest(
  rawUrl: string,
  pageOrigin: string,
  state?: RequestState,
): RequestVerdict
export function gateOutcome(result: ProbeResult): GateOutcome
/**
 * A missing survey, section or gate, skipped gates and pending rules, which fail a
 * run that expects a whole page.
 */
export function incompleteRules(result: ProbeResult): string[]
export function finalise(
  data: {
    parts: Record<string, unknown>
    errors: Record<string, string[]>
    log: {
      console: unknown[]
      requests: unknown[]
      /** Tile URLs the probe answered with its stub PNG. */
      answeredTiles: string[]
      probeNotes: string[]
    }
    survey?: Record<string, unknown> | null
    page: string
    chrome: string | null
    startedAt: string
    finishedAt?: string
    screenshots?: unknown[]
    states?: StateReach[]
  },
  modules?: GateModule[],
): ProbeResult
