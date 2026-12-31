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
  // The selector the sheet answers to.
  named?: string
  // A second element answers it too, and is not shown.
  hiddenTwin?: boolean
  // Pixels of every capture, in device pixels; unset where none is read.
  pixel?: (x: number, y: number) => number[]
  // Device pixels per CSS pixel of those captures.
  scale?: number
}

const LEFT = 100
const RIGHT = 300

function element(name: string, matches = false) {
  const self = {
    name,
    childNodes: [],
    querySelectorAll: () => [],
    contains: (other: unknown) => other === self,
    matches: (() => matches) as (selector: string) => boolean,
    setAttribute: () => {},
    removeAttribute: () => {},
  }
  return self
}

function luminance({ r, g, b }: Colour) {
  const [red, green, blue] = [r, g, b].map((level) => {
    const share = level / 255
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue
}

function contrast(a: Colour, b: Colour) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (high + 0.05) / (low + 0.05)
}

const hex = ({ r, g, b }: Colour) =>
  `#${[r, g, b].map((level) => level.toString(16).padStart(2, '0')).join('')}`

function imageOf(pixel: NonNullable<Scene['pixel']>, scale: number) {
  const [width, height] = [WIDTH * scale, HEIGHT * scale]
  const data = new Uint8ClampedArray(width * height * 4)
  for (let at = 0; at < width * height; at++)
    data.set(pixel(at % width, Math.floor(at / width)), at * 4)
  return { width, height, data }
}

// The page as the in-page code sees it. Like Chrome, its hit test returns
// nothing in the window's last pixel row.
function browser(scene: Scene) {
  const { sheet, cover, named, pixel, scale = 1 } = scene
  const window = { scrollY: 0, __probe: {} as Record<string, unknown> }
  const home = element('home')
  home.contains = () => true
  const main = element('main', true)
  const paper = element('sheet')
  const covering = element('cover')
  const twin = element('twin')
  const answering = scene.hiddenTwin ? [paper, twin] : [paper]
  paper.matches = (selector) => selector === named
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
      isShown: (of: unknown) => of !== twin,
      selectorOf: () => 'div.sheet',
      idOf: () => 1,
      parseColour: (css: string) => ({
        r: 255,
        g: 255,
        b: 255,
        a: css === CLEAR ? 0 : 1,
      }),
      contrast,
      hex,
      frame: async () => {},
    },
  }
  runInNewContext(INPAGE, {
    window,
    atob: (text: string) => text,
    Blob: class {},
    createImageBitmap: async () => ({
      width: WIDTH * scale,
      height: HEIGHT * scale,
    }),
    OffscreenCanvas: class {
      getContext() {
        return {
          drawImage: () => {},
          getImageData: () => imageOf(pixel!, scale),
        }
      }
    },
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
      createRange: () => ({}),
      elementsFromPoint,
      querySelector: () => home,
      querySelectorAll: (selector: string) => {
        if (selector === '.wz-home *') return [paper]
        return selector === named ? answering : []
      },
    },
  })
  return { window, functions }
}

interface Run {
  // The size the step runs at; the named edge's entry holds at 390 only.
  size?: number
  answers?: Record<string, (...args: unknown[]) => unknown>
  // Called for every command to the browser.
  send?: (method: string, params: { deviceScaleFactor?: number }) => void
}

// The real step against that page, with every captured pixel clean.
function measure(scene: Scene, run: Run = {}) {
  const { window, functions } = browser(scene)
  const answers: Record<string, (...args: unknown[]) => unknown> = {
    lazyImagesLoaded: () => null,
    pageSize: () => ({ scrollHeight: scene.scrollHeight }),
    scrollToY: (top) => (window.scrollY = top as number),
    'g17.scan': (names) => functions.scan(names),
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
    'motion.waitForRest': () => ({ rest: true, moving: [] }),
    'g17.boxes': () => [[0, 0]],
    'g17.readLines': (_, request) =>
      (request as { samples: unknown[] }).samples.map(() => ({
        scale: 2,
        ratio: 7,
        colour: '#102e44',
        outside: '#b2c5d6',
      })),
    ...run.answers,
  }
  const page = {
    send: async (method: string, params: unknown) => {
      run.send?.(method, params as { deviceScaleFactor?: number })
      return { data: '' }
    },
    // Values cross to the page and back as JSON, as they do over CDP.
    call: async (name: string, ...args: unknown[]) => {
      const answer = await answers[name](...JSON.parse(JSON.stringify(args)))
      return JSON.parse(JSON.stringify(answer ?? null))
    },
  }
  const viewport = { width: run.size, height: HEIGHT }
  return step.run(page, { viewport })
}

interface Colour {
  r: number
  g: number
  b: number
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

  it('hands a named edge to the line reading, place by place', async () => {
    const sheet = { top: 100, bottom: 200 }
    const result = await measure({
      scrollHeight: ONE_WINDOW,
      sheet,
      named: '.wz-docket',
    })
    expect(result.inked).toEqual([
      {
        id: 1,
        selector: 'div.sheet',
        named: '.wz-docket',
        edge: 'top',
        places: 12,
      },
    ])
    const lined = result.points.filter((point) => point.named)
    expect(lined.map((point) => point.place)).toEqual([...Array(12).keys()])
    expect(onEdge(lined, 'top')).toHaveLength(12)
  })

  it('counts apart a named element that is not shown', async () => {
    const result = await measure({
      scrollHeight: ONE_WINDOW,
      sheet: { top: 100, bottom: 200 },
      named: '.wz-docket',
      hiddenTwin: true,
    })
    expect(result.total).toEqual({ '.wz-docket': 2 })
    expect(result.shown).toEqual({ '.wz-docket': 1 })
  })

  it('counts the shown elements each entry names', async () => {
    const sheet = { top: 100, bottom: 200 }
    const scene = { scrollHeight: ONE_WINDOW, sheet }
    const found = await measure({ ...scene, named: '.wz-docket' })
    expect(found.shown).toEqual({ '.wz-docket': 1 })
    expect((await measure(scene)).shown).toEqual({ '.wz-docket': 0 })
  })

  it('leaves open a place of a named edge that no window shows', async () => {
    // 4px above this top edge is above the document, so no window holds it.
    const sheet = { top: 2, bottom: 200 }
    const scene = { scrollHeight: ONE_WINDOW, sheet }
    const named = await measure({ ...scene, named: '.wz-docket' })
    expect(onEdge(named.undecided, 'top')).toHaveLength(12)
    expect((await measure(scene)).undecided).toEqual([])
  })

  it('reads no line on an element that no entry names', async () => {
    const sheet = { top: 100, bottom: 200 }
    const result = await measure({ scrollHeight: ONE_WINDOW, sheet })
    expect(result.inked).toEqual([])
    expect(result.points.some((point) => 'place' in point)).toBe(false)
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

describe("G17's capture at the named edge's device scale", () => {
  const DOCKET: Scene = {
    scrollHeight: HEIGHT,
    sheet: { top: 100, bottom: 200 },
    named: '.wz-docket',
  }

  // Every device scale the step sets, in order.
  function scales() {
    const set: number[] = []
    const send: Run['send'] = (method, params) => {
      if (method === 'Emulation.setDeviceMetricsOverride')
        set.push(params.deviceScaleFactor!)
    }
    return { set, send }
  }

  const fail = () => {
    throw new Error('broken')
  }

  it('reads the named edge at scale 2 and sets the scale back', async () => {
    const { set, send } = scales()
    const result = await measure(DOCKET, { size: 390, send })
    expect(set).toEqual([2, 1])
    const scaled = result.points.filter((point) => point.scaledLine)
    expect(scaled).toHaveLength(12)
    expect(onEdge(scaled, 'top')).toHaveLength(12)
  })

  it.each([
    ['at another size', DOCKET, 1280],
    ['without a named edge', { ...DOCKET, named: undefined }, 390],
  ])('leaves the device scale alone %s', async (_, scene, size) => {
    const { set, send } = scales()
    await measure(scene, { size, send })
    expect(set).toEqual([])
  })

  it('sets the scale back when the capture throws', async () => {
    const { set, send } = scales()
    const broken: Run['send'] = (method, params) => {
      send(method, params)
      if (method === 'Page.captureScreenshot' && set.at(-1) === 2) fail()
    }
    await expect(measure(DOCKET, { size: 390, send: broken })).rejects.toThrow(
      'broken',
    )
    expect(set).toEqual([2, 1])
  })

  it.each([
    ['the reading throws', { 'g17.readLines': fail }, 'broken'],
    [
      'the page does not rest',
      { 'motion.waitForRest': () => ({ rest: false, moving: ['div'] }) },
      'does not rest',
    ],
  ])('sets the scale back when %s', async (_, answers, message) => {
    const { set, send } = scales()
    const run = { size: 390, send, answers }
    await expect(measure(DOCKET, run)).rejects.toThrow(message)
    expect(set).toEqual([2, 1])
  })

  it('throws when the box moved with the device scale', async () => {
    const { set, send } = scales()
    const boxes = () => [[0, set.length]]
    const run = { size: 390, send, answers: { 'g17.boxes': boxes } }
    await expect(measure(DOCKET, run)).rejects.toThrow('the layout moved')
    expect(set).toEqual([2, 1])
  })

  it('takes line, paper and board from the scale 2 capture', async () => {
    const BOARD = [178, 197, 214]
    const { functions } = browser({
      scrollHeight: HEIGHT,
      sheet: { top: 100, bottom: 200 },
      scale: 2,
      // Ink on one device row, the one half a CSS pixel inside the edge.
      pixel: (_, y) =>
        y === 201 ? [16, 46, 68] : y < 200 ? BOARD : [250, 250, 250],
    })
    const sample = {
      inside: { x: 200, y: 104 },
      outside: { x: 200, y: 96 },
      across: [99.5, 100, 100.5].map((y) => ({ x: 200, y })),
    }
    const readings = (await functions.readLines('', {
      samples: [sample],
      scale: 2,
    })) as { ratio: number }[]
    expect(readings[0]).toMatchObject({
      scale: 2,
      colour: '#102e44',
      outside: '#b2c5d6',
    })
    expect(readings[0].ratio).toBeGreaterThan(7)
  })

  it('refuses a capture that is not at the asked scale', async () => {
    const { functions } = browser({
      scrollHeight: HEIGHT,
      sheet: { top: 100, bottom: 200 },
      pixel: () => [0, 0, 0],
    })
    await expect(
      functions.readLines('', { samples: [], scale: 2 }),
    ).rejects.toThrow('capture is 400x300, not 800x600')
  })
})

// An edge at y = 100 with the board above: the rows the reading crosses, and
// the pixels 4px inside and outside it.
describe("G17's line reading", () => {
  const BOARD = [178, 197, 214]
  const SHADOWED_BOARD = [170, 189, 207]
  const INK = [16, 46, 68]
  const TAG_PAPER = [250, 250, 250]

  async function lineOf(rows: Record<number, number[]>) {
    const { functions } = browser({
      scrollHeight: HEIGHT,
      sheet: { top: 100, bottom: 200 },
      pixel: (_, y) => rows[y] ?? (y < 100 ? BOARD : TAG_PAPER),
    })
    await functions.scan()
    const sample = {
      id: 1,
      inside: { x: 200, y: 104 },
      outside: { x: 200, y: 96 },
      across: [98.5, 99.5, 100.5, 101.5].map((y) => ({ x: 200, y })),
    }
    const shots = { page: '', pairs: [{ board: '', plain: '' }] }
    const { points } = (await functions.read(shots, [sample])) as {
      points: { line: { ratio: number; colour: string } }[]
    }
    return points[0].line
  }

  it('reads the darkest pixel across the edge against the board', async () => {
    const line = await lineOf({ 100: INK })
    expect(line.colour).toBe('#102e44')
    expect(line.ratio).toBeGreaterThan(7)
  })

  it('takes a cast shadow without a border as no line to speak of', async () => {
    const line = await lineOf({ 99: SHADOWED_BOARD })
    expect(line.ratio).toBeLessThan(1.1)
  })

  it.each([
    ['not darker than the board', { 100: TAG_PAPER }],
    ['not darker than the paper', { 100: INK, 104: INK }],
  ])('reads no line in a pixel %s', async (_, rows) => {
    const line = await lineOf(rows)
    expect(line.ratio).toBe(1)
  })
})
