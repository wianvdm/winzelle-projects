export interface G18Point {
  x: number
  y: number
}

export interface G18Box {
  left: number
  top: number
  right: number
  bottom: number
}

// A row of changed pixels: y, the first x and the x after the last.
export type G18Run = [number, number, number]

export interface G18Thing {
  selector: string
  // One corner for the centre of a pin.
  corners: G18Point[]
  radius?: number
  // Part of an open modal dialog, which stands still over the window.
  inDialog: boolean
  // How far a sticky thing moves up and down while the page scrolls.
  travel: { up: number; down: number } | null
}

export interface G18Section {
  id: string
  selector: string
  shown: boolean
  box: { left: number; top: number; width: number; height: number }
  // Computed values, one entry per layer.
  background: { image: string; size: string; x: string; y: string }
  // By url() text; null for a picture that did not load.
  natural: Record<string, { width: number; height: number } | null>
}

export interface G18Layer {
  section: string
  selector: string
  kind: string
  name: string
  box: G18Box | null
  // Below the end of its section, which filtering makes shorter.
  cutOff?: boolean
}

export interface G18Scene {
  page: { width: number; height: number }
  window: { top: number; height: number }
  named: Record<string, { total: number; shown: number }>
  sections: G18Section[]
  papers: G18Thing[]
  seeThrough: G18Thing[]
  pins: G18Thing[]
}

export interface G18Result extends G18Scene {
  runs: G18Run[]
  // Pixels that still differ between the last two renders with the marks.
  differing: number
  retries: number
}

export interface G18Entry {
  step: string
  state: string
  size: number
  result: G18Result | null
}

export interface G18Nearest {
  distance: number
  selector: string
  mark: string
  state: string
}

export interface G18Measured {
  viewport: number
  states: number
  marks: number[]
  pinholes: number[]
  others: number[]
  nearestSheet: G18Nearest | null
  nearestSheetToGutter: G18Nearest | null
  nearestPin: G18Nearest | null
  fullestScreen: { others: number; top: number; state: string } | null
  // The layers a shorter section leaves out, by state.
  cutOff: { state: string; layers: string[] }[]
  retries: number
  seeThrough: { selector: string; distance: number }[]
}

export interface G18Failure {
  viewport: number
  selector: string
  text: string
  reason: string
}

export declare const SIZES: number[]

export declare const MAX_RETRIES: number

export declare const SECTION_IDS: string[]

export declare function layersOf(section: G18Section): G18Layer[]

export declare function marksOf(runs: G18Run[]): G18Run[][]

export declare function shapeDistance(a: G18Point[], b: G18Point[]): number

export declare function sweptCorners(
  thing: Pick<G18Thing, 'corners' | 'travel'>,
): G18Point[]

export declare function fullestScreen<Mark extends { box: G18Box }>(
  marks: Mark[],
  sizes: { pageHeight: number; windowHeight: number },
): { top: number; marks: Mark[] }

declare const gate: {
  id: 'G18'
  title: 'Signs of use'
  verdict(parts: { G18?: G18Entry[] }): {
    status: 'pass' | 'fail' | 'unknown'
    summary: string
    measured: G18Measured[]
    failures: G18Failure[]
    manual: unknown[]
  }
}

export default gate
