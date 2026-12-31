export interface G17Position {
  x: number
  y: number
}

export interface G17Sample extends G17Position {
  edge: 'top' | 'right' | 'bottom' | 'left'
  place: number
  inside: G17Position
  outside: G17Position
}

export interface G17LineEdge {
  element: string
  edge: G17Sample['edge']
  size: number
  scale: number
}

export interface G17LineReading {
  ratio: number
  colour: string
}

export interface G17ScaledLineReading extends G17LineReading {
  scale: number
  outside: string
}

export interface G17Inked {
  id: number
  selector: string
  named: string
  edge: string
  places: number
}

export interface G17Pin extends G17Position {
  radius: number
}

export interface G17Point {
  id: number
  content: boolean
  selector: string
  edge: string
  ratio: number
  inside: string
  outside: string
  pinDistance: number | null
  named?: string
  place?: number
  line?: G17LineReading
  scaledLine?: G17ScaledLineReading
}

export type G17Undecided = Pick<
  G17Point,
  'id' | 'selector' | 'edge' | 'pinDistance'
>

export interface G17Result {
  subjects: { selector: string }[]
  points: G17Point[]
  undecided: G17Undecided[]
  inked: G17Inked[]
  // How many elements, and how many shown ones, answer each named selector.
  total: Record<string, number>
  shown: Record<string, number>
  lighter: { count: number; positions: G17Position[] }
  board: string | null
}

export interface G17Entry {
  step: string
  state: string
  size: number
  result: G17Result | null
}

export interface G17InkLine {
  selector: string
  edge: string
  scale: number
  ratioAtScale1: number | null
  ratio: number | null
  line: string | null
  outside: string | null
  paper: { low: number; high: number } | null
  read: number
  skipped: number
}

export interface G17Measured {
  viewport: number
  subjects: number
  points: number
  nearPins: number
  content: number
  undecided: number
  lighter: number
  board: string | null
  worst: Pick<
    G17Point,
    'selector' | 'edge' | 'ratio' | 'inside' | 'outside'
  > | null
  inkLines: G17InkLine[]
}

export interface G17Failure {
  viewport: number
  selector?: string
  edge?: string
  ratio?: number
  reason?: string
  text: string
}

export declare const SIZES: number[]

export declare const INK_LINE_EDGES: G17LineEdge[]

export declare function inkLineEntry(
  item: { named?: string; edge: string },
  size: number,
): G17LineEdge | undefined

export declare function acrossEdge(
  sample: Pick<G17Sample, 'x' | 'y' | 'inside' | 'outside'>,
): G17Position[]

export declare function edgeSamples(corners: G17Position[]): G17Sample[]

export declare function pinDistance(
  point: G17Position,
  pins: G17Pin[],
): number | null

declare const gate: {
  id: 'G17'
  title: 'Board contrast'
  verdict(parts: { G17?: G17Entry[] }): {
    status: 'pass' | 'fail' | 'skipped' | 'unknown'
    summary: string
    measured: G17Measured[]
    failures: G17Failure[]
    manual: unknown[]
  }
}

export default gate
