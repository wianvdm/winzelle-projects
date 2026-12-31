export interface G25Button {
  shown: boolean
  text: string
  expanded: string | null
  row: number | null
  alone: boolean
}

export interface G25Key {
  names: string[]
  counts: number[]
  shown: number
  prefix: boolean
  rows: number
  button: G25Button | null
  about: string[]
  focus: string
  tree: { list: boolean; listitems: number; buttons: string[] }
}

export interface G25Note {
  shown: boolean
  inFrame: boolean
}

export interface G25Spot extends G25Note {
  suburb: string
  name: string
  about: boolean
  photos: number
}

export interface G25Area {
  count: number
  kind?: 'outline' | 'patch'
  painted?: boolean
  holdsPoint?: boolean
  pointInFrame?: boolean
  underNote?: boolean
}

export interface G25Target {
  pressed: string[]
  spots: G25Spot[]
  area: G25Area
  notes: G25Note[]
  back: boolean
  focus: string
}

export interface G25Entry extends G25Target {
  name: string
  count: number
}

export interface G25PhoneMap {
  stops: string[]
  tab: { inMap: boolean; onShowButton: boolean; on: string }
  presses: {
    target: string
    pressed: string[]
    spots: number
    notes: G25Note[]
    moved: number
  }[]
}

export interface G25Result {
  found: boolean
  dots?: string[]
  shut?: G25Key
  entries?: G25Entry[]
  business?: G25Target
  escape?: G25Target & { moved: number }
  phoneMap?: G25PhoneMap
  open?: G25Key
  reshut?: G25Key
  wide?: G25Key
  narrow?: G25Key
  fixtureShut?: G25Key
  fixtureOpen?: G25Key
  fixtureReshut?: G25Key
  tagRescue?: G25Key
  buttonRescue?: G25Key
}

export interface G25Part {
  step: string
  state: string
  size: number
  result: G25Result | null
}

export interface G25Failure {
  selector: string
  text: string
  reason: string
  viewport: number
}

declare const gate: {
  id: 'G25'
  title: 'Suburb key'
  verdict(parts: { G25?: G25Part[] }): {
    status: 'pass' | 'fail' | 'unknown' | 'skipped'
    summary: string
    measured?: G25Part[]
    failures: G25Failure[]
    manual: unknown[]
  }
}

export default gate
