import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'

import step from '../steps/g17-board-contrast.mjs'

const INPAGE = readFileSync(
  new URL('../inpage/g17-board-contrast.js', import.meta.url),
  'utf8',
)
const WIDTH = 400
const HEIGHT = 300
const PAPER = 'rgb(255, 255, 255)'
const CLEAR = 'rgba(0, 0, 0, 0)'

// A box across the middle of the document, between two document heights.
interface Band {
  top: number
  bottom: number
}

interface Scene {
  scrollHeight: number
  sheet: Band
  cover?: Band
}

const LEFT = 100
const RIGHT = 300

function element(name: string, matches = false) {
  const self = {
    name,
    contains: (other: unknown) => other === self,
    matches: () => matches,
    setAttribute: () => {},
    removeAttribute: () => {},
  }
  return self
}

// The page as the in-page code sees it. Like Chrome, its hit test returns
// nothing in the window's last pixel row.
function browser({ sheet, cover }: Scene) {
  const window = { scrollY: 0, __probe: {} as Record<string, unknown> }
  const home = element('home')
  home.contains = () => true
  const main = element('main', true)
  const paper = element('sheet')
  const covering = element('cover')
  const holds = (band: Band | undefined, x: number, y: number) =>
    !!band && x >= LEFT && x < RIGHT && y >= band.top && y < band.bottom
  const elementsFromPoint = (x: number, y: number) => {
    if (y >= HEIGHT - 1) return []
    const at = y + window.scrollY
    return [
      ...(holds(cover, x, at) ? [covering] : []),
      ...(holds(sheet, x, at) ? [paper] : []),
      main,
      home,
    ]
  }
  const corners = () => {
    const [top, bottom] = [sheet.top, sheet.bottom].map(
      (y) => y - window.scrollY,
    )
    return [
      { x: LEFT, y: top },
      { x: RIGHT, y: top },
      { x: RIGHT, y: bottom },
      { x: LEFT, y: bottom },
    ]
  }
  const functions: Record<string, (...args: unknown[]) => unknown> = {}
  window.__probe = {
    extend: (_: string, extension: object) =>
      Object.assign(functions, extension),
    overlap: { measureRectangles: () => [{ a: { corners: corners() } }] },
    shared: {
      isShown: () => true,
      selectorOf: () => 'div.sheet',
      idOf: () => 1,
      parseColour: (css: string) => ({
        r: 255,
        g: 255,
        b: 255,
        a: css === CLEAR ? 0 : 1,
      }),
      frame: async () => {},
    },
  }
  runInNewContext(INPAGE, {
    window,
    innerWidth: WIDTH,
    innerHeight: HEIGHT,
    SVGElement: class {},
    CSSStyleSheet: class {
      replaceSync() {}
    },
    getComputedStyle: (of: unknown) => ({
      backgroundColor: of === paper || of === covering ? PAPER : CLEAR,
      backgroundImage: 'none',
      getPropertyValue: () => PAPER,
    }),
    document: {
      adoptedStyleSheets: [],
      elementsFromPoint,
      querySelector: () => home,
      querySelectorAll: (selector: string) =>
        selector === '.wz-home *' ? [paper] : [],
    },
  })
  return { window, functions }
}

// The real step against that page, with every captured pixel clean.
function measure(scene: Scene) {
  const { window, functions } = browser(scene)
  const answers: Record<string, (...args: unknown[]) => unknown> = {
    lazyImagesLoaded: () => null,
    pageSize: () => ({ scrollHeight: scene.scrollHeight }),
    scrollToY: (top) => (window.scrollY = top as number),
    'g17.scan': () => functions.scan(),
    'g17.onBoard': (samples) => functions.onBoard(samples),
    'g17.liftBarShadows': () => null,
    'g17.strip': () => null,
    'g17.restore': () => null,
    'g17.read': (_, samples) => ({
      points: (samples as unknown[]).map((__, index) => ({
        index,
        content: false,
        ratio: 2,
        inside: '#ffffff',
        outside: '#b2c5d6',
      })),
      lighter: { count: 0, positions: [] },
      board: '#b2c5d6',
    }),
  }
  const page = {
    send: async () => ({ data: '' }),
    // Values cross to the page and back as JSON, as they do over CDP.
    call: async (name: string, ...args: unknown[]) => {
      const answer = await answers[name](...JSON.parse(JSON.stringify(args)))
      return JSON.parse(JSON.stringify(answer ?? null))
    },
  }
  return step.run(page, { viewport: { height: HEIGHT } })
}

const onEdge = <T extends { edge: string }>(points: T[], edge: string) =>
  points.filter((point) => point.edge === edge)

// 4px outside this bottom edge is the first window's last pixel row.
const AT_EDGE = { top: 150, bottom: HEIGHT - 4.5 }
const ONE_WINDOW = HEIGHT
const MORE_BELOW = 2 * HEIGHT

describe("G17's step", () => {
  it("takes no board point from an empty hit test at the window's edge", async () => {
    const result = await measure({ scrollHeight: ONE_WINDOW, sheet: AT_EDGE })
    expect(onEdge(result.points, 'bottom')).toHaveLength(0)
    expect(onEdge(result.undecided, 'bottom')).toHaveLength(12)
    expect(result.undecided).toHaveLength(12)
  })

  it('takes an empty hit test inside the edge as undecided too', async () => {
    const sheet = { top: HEIGHT - 4.5, bottom: 2 * HEIGHT }
    const result = await measure({ scrollHeight: ONE_WINDOW, sheet })
    expect(onEdge(result.undecided, 'top')).toHaveLength(12)
  })

  it('settles a point in a later window that answers its hit test', async () => {
    const result = await measure({ scrollHeight: MORE_BELOW, sheet: AT_EDGE })
    expect(onEdge(result.points, 'bottom')).toHaveLength(12)
    expect(result.undecided).toEqual([])
  })

  it('settles a point that a later window shows off the board', async () => {
    // Over the outside spots, which only the later window's hit test can see.
    const cover = { top: HEIGHT - 1, bottom: HEIGHT + 20 }
    const result = await measure({
      scrollHeight: MORE_BELOW,
      sheet: AT_EDGE,
      cover,
    })
    expect(onEdge(result.points, 'bottom')).toHaveLength(0)
    expect(result.undecided).toEqual([])
  })

  it('reports a point that no window settles', async () => {
    const sheet = { top: 500, bottom: MORE_BELOW - 4.5 }
    const result = await measure({ scrollHeight: MORE_BELOW, sheet })
    expect(result.undecided).toHaveLength(12)
    expect(result.undecided[0]).toEqual({
      id: 1,
      selector: 'div.sheet',
      edge: 'bottom',
      pinDistance: null,
    })
  })
})
