export interface G24Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface G24Reading {
  note: string
  focus: string
  focusSelector: string | null
  focusId: number | null
  held: { keys: string[]; parts: string[] }
}

/** Boxes on one side of the note that changed alike, by document position. */
export interface G24BoxGroup {
  place: string
  count: number
  selector: string
  left: number
  top: number
  width: number
  height: number
}

export interface G24Hit {
  point: string
  onNote: boolean
  receiver?: string | null
}

export interface G24Opening {
  before: G24Reading
  after: G24Reading
  noteBefore: G24Box
  noteAfter: G24Box
  boxes: { groups: G24BoxGroup[]; appeared: string[]; vanished: string[] }
  strip: G24Box
  sheet: G24Box
  whatsapp: G24Box | null
  headings: {
    strip: string | null
    body: string[]
    skips: { from: string; to: string }[]
  }
  /** Only where the note hangs. */
  hits?: G24Hit[]
}

export interface G24SequenceRun {
  name: string
  start: G24Reading
  /** One reading after each act of the sequence, in order. */
  after: G24Reading[]
}

export interface G24TabWalk {
  start: G24Reading
  opened: G24Reading
  stops: (G24Reading & { underNote: boolean })[]
  focusIdAtRest: number | null
}

export interface G24TradeReading {
  trade: string
  found: boolean
  chosen?: string
  opening?: G24Opening
  sequences?: G24SequenceRun[]
  /** Only where the note hangs. */
  tabWalk?: G24TabWalk
}

export interface G24Entry {
  step: string
  state: string
  size: number | string
  result: { trades: G24TradeReading[] } | null
}

export interface G24Sequence {
  name: string
  acts: {
    does: string
    act: { press?: string; key?: string }
    leaves: { note: string; focus?: string[]; held: string[] }
  }[]
}

export const STATE: string
export const STRIP: string
export const TRADES: string[]
export const HANGING_SIZES: number[]
export const FLOW_SIZES: number[]
export const HIT_POINTS: { name: string; across: number; down: number }[]
export function hangsAt(size: number): boolean
export function sequencesAt(size: number): G24Sequence[]

declare const gate: {
  id: 'G24'
  title: 'Site note'
  verdict(parts: { G24?: G24Entry[] }): {
    status: 'pass' | 'fail' | 'skipped' | 'unknown'
    summary: string
    measured?: unknown[]
    failures: {
      selector: string
      text: string
      reason: string
      viewport: number | string
    }[]
    manual: unknown[]
  }
}

export default gate
