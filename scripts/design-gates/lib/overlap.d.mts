export interface Corner {
  x: number
  y: number
}

export interface OverlapPair {
  a: string
  b: string
  states: string[] | 'all'
  sizes: (number | string)[]
}

export interface MeasuredOverlap {
  a: string
  b: string
  area: number
  missing?: ('a' | 'b')[]
  hidden?: ('a' | 'b')[]
  text?: string
  reason?: string
}

export interface OverlapPage {
  call(name: string, ...args: unknown[]): Promise<unknown>
}

export const OVERLAP_MAX_PX2: number
export function intersectionArea(cornersA: Corner[], cornersB: Corner[]): number
export function overlapPairs(
  page: OverlapPage,
  pairs: OverlapPair[],
  options: { state: string; size: number | string },
): Promise<MeasuredOverlap[]>
export function overlapFailures(measured: MeasuredOverlap[]): MeasuredOverlap[]
