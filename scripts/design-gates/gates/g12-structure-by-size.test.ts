import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
// @ts-expect-error jsdom ships no type declarations
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

import { finalise, gateOutcome } from '../gates.mjs'
// @ts-expect-error the script ships no type declarations
import { discover } from '../probe.mjs'
import step, { isRendered } from '../steps/g12-structure-by-size.mjs'

const SECTIONS = 'Sections'
const ON_THIS_PAGE = 'On this page'

const landmark = (label: string | null) => ({
  selector: 'nav',
  text: '',
  label,
})

function structure({
  banners = 1,
  navigation = [SECTIONS, ON_THIS_PAGE],
  lang = 'en',
} = {}) {
  return {
    h1Count: 1,
    headings: [],
    skips: [],
    beforeH1: [],
    landmarks: {
      banner: Array.from({ length: banners }, () => landmark(null)),
      navigation: navigation.map(landmark),
      main: [landmark(null)],
      contentinfo: [landmark(null)],
    },
    lang,
    langValid: lang === 'en',
    fields: [],
  }
}

const DESKTOP = structure()
const PHONE = structure({ navigation: [ON_THIS_PAGE] })
const FORM = {
  selector: 'form',
  added: ['Enter your name'],
  invalid: [],
  nativeInvalid: [],
  urlChanged: false,
}

const entry = (size: number, result: unknown) => ({
  step: 'g12-structure-by-size',
  state: 'load',
  size,
  result,
})

const measured = (wide: unknown = DESKTOP, phone: unknown = PHONE) => [
  entry(1440, wide),
  entry(390, phone),
]

const measuredAtPhone = (...results: unknown[]) => [
  entry(1440, DESKTOP),
  ...results.map((result) => entry(390, result)),
]

function g12Result(bySize: unknown[], atStructureSize = DESKTOP) {
  const result = finalise({
    page: 'http://127.0.0.1:8787/',
    chrome: 'Chrome/test',
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:01:00.000Z',
    survey: null,
    parts: {
      G12: { structure: atStructureSize, forms: [FORM], bySize },
    },
    errors: {},
    log: { console: [], requests: [], answeredTiles: [], probeNotes: [] },
    screenshots: [],
  })
  return { result, gate: result.gates.G12! }
}

// The run outcome with G12 as the only gate and every screenshot set present,
// so that nothing else can turn it red.
function g12Outcome(bySize: unknown[]) {
  const { result, gate } = g12Result(bySize)
  const screenshots = [
    '1280x800',
    '1440x900',
    '390x844',
    ...[320, 390, 768, 1280, 1440, 1920].map((width) => `reflow-${width}`),
  ].map((viewport) => ({ viewport, shots: [{}], widthVerified: true }))
  return gateOutcome({ ...result, gates: { G12: gate }, screenshots })
}

describe('G12 per size', () => {
  it('passes with 2, 2 and 1 navigation landmarks and one banner each', () => {
    const { gate } = g12Result(measured())
    expect(gate.failures).toEqual([])
    expect(gate.status).toBe('pass')
    expect(gate.summary).toContain(
      'per size: 1280 banner 1 navigation 2, 1440 banner 1 navigation 2, 390 banner 1 navigation 1',
    )
    expect(gate.measured).toMatchObject({
      bySize: { 390: { banner: 1, navigation: 1 } },
    })
    expect(g12Outcome(measured()).ok).toBe(true)
  })

  it.each([
    ['2 navigation landmarks at 390', measured(DESKTOP, DESKTOP), 390],
    ['1 navigation landmark at 1440', measured(PHONE, PHONE), 1440],
    [
      'no banner at 390',
      measured(DESKTOP, structure({ banners: 0, navigation: [ON_THIS_PAGE] })),
      390,
    ],
    ['two banners', measured(structure({ banners: 2 })), 1440],
    [
      'two navigation landmarks sharing a name at 1440',
      measured(structure({ navigation: [SECTIONS, SECTIONS] })),
      1440,
    ],
  ])('fails on %s', (_name, bySize, viewport) => {
    const { gate } = g12Result(bySize)
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([expect.objectContaining({ viewport })])
  })

  it('fails on 1 navigation landmark at 1280', () => {
    const { gate } = g12Result(measured(), PHONE)
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({ viewport: 1280, selector: 'navigation' }),
    ])
  })

  it.each([
    ['there is no 390 entry', [entry(1440, DESKTOP)], '390 not measured'],
    ['the 390 result is null', measured(DESKTOP, null), '390 not measured'],
    ['no step ran', [], '1440 not measured, 390 not measured'],
  ])('is unknown and not ok when %s', (_name, bySize, missing) => {
    const { gate } = g12Result(bySize)
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain(missing)
    expect(g12Outcome(bySize)).toMatchObject({
      ok: false,
      unknown: ['G12 Structure'],
    })
  })

  it.each([
    [
      'a good one before a bad one',
      measuredAtPhone(PHONE, DESKTOP),
      '390 banner 1 navigation 1 and banner 1 navigation 2',
    ],
    [
      'a bad one before a good one',
      measuredAtPhone(DESKTOP, PHONE),
      '390 banner 1 navigation 2 and banner 1 navigation 1',
    ],
    [
      'a null one before a bad one',
      measuredAtPhone(null, DESKTOP),
      '390 not measured and banner 1 navigation 2',
    ],
  ])('judges every entry of a size: %s fails', (_name, bySize, counts) => {
    const { gate } = g12Result(bySize)
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([expect.objectContaining({ viewport: 390 })])
    expect(gate.summary).toContain(counts)
  })

  it('is unknown when a good entry sits beside a null one', () => {
    const bySize = measuredAtPhone(PHONE, null)
    const { gate } = g12Result(bySize)
    expect(gate.status).toBe('unknown')
    expect(gate.summary).toContain('390 banner 1 navigation 1 and not measured')
    expect(gate.measured).toMatchObject({
      bySize: { 390: [{ banner: 1, navigation: 1 }, null] },
    })
    expect(g12Outcome(bySize).ok).toBe(false)
  })

  it('stays fail when one size fails and another is missing', () => {
    const { gate } = g12Result([entry(1440, PHONE)])
    expect(gate.status).toBe('fail')
    expect(gate.summary).toContain('390 not measured')
  })

  it('keeps the checks on the 1280 structure', () => {
    const { gate } = g12Result(measured(), structure({ lang: 'x' }))
    expect(gate.status).toBe('fail')
    expect(gate.failures).toEqual([
      expect.objectContaining({ reason: 'html lang missing or invalid' }),
    ])
  })
})

const FIXTURE_STATE = `export default { name: 'load', sizes: [390], actions: [], ready: 'main' }`

async function discoverStep(file: string, gate: string) {
  const root = await mkdtemp(path.join(tmpdir(), 'design-gate-g12-'))
  const source = `export default { gate: '${gate}', sizes: [390], states: ['load'], run: () => [] }`
  try {
    await mkdir(path.join(root, 'states'))
    await mkdir(path.join(root, 'steps'))
    await writeFile(path.join(root, 'states', 'load.mjs'), FIXTURE_STATE)
    await writeFile(path.join(root, 'steps', file), source)
    return await discover(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe('steps for built-in gates', () => {
  it('ships the G12 step at 1440 and 390', async () => {
    const found = await discover()
    expect(found.steps).toContainEqual(
      expect.objectContaining({
        file: 'g12-structure-by-size.mjs',
        gate: 'G12',
        sizes: [1440, 390],
        states: ['load'],
      }),
    )
  })

  it('accepts a step for G12', async () => {
    const found = await discoverStep('g12-example.mjs', 'G12')
    expect(found.steps).toHaveLength(1)
  })

  it('refuses a step for another built-in gate', async () => {
    await expect(discoverStep('g11-example.mjs', 'G11')).rejects.toThrow(
      'g11-example.mjs: no gate module for G11',
    )
  })

  it('names a single-digit gate without the leading zero', async () => {
    await expect(discoverStep('g05-example.mjs', 'G5')).rejects.toThrow(
      'no gate module for G5',
    )
  })
})

// The suite runs in node, where probe.mjs can be imported, so the DOM cases
// build their own window.
function jsdomWindow(html: string): Window & typeof globalThis {
  return new JSDOM(html, { runScripts: 'outside-only' }).window
}

const render = (html: string) =>
  jsdomWindow(html).document.getElementById('subject')!

describe('isRendered', () => {
  it.each([
    ['display none', '<nav id="subject" style="display: none"></nav>'],
    [
      'visibility hidden',
      '<nav id="subject" style="visibility: hidden"></nav>',
    ],
    ['the hidden attribute', '<nav id="subject" hidden></nav>'],
    [
      'inherited display none',
      '<div style="display: none"><nav id="subject"></nav></div>',
    ],
    [
      'inherited visibility hidden',
      '<div style="visibility: hidden"><nav id="subject"></nav></div>',
    ],
    [
      'an inherited hidden attribute',
      '<div hidden><nav id="subject"></nav></div>',
    ],
  ])('is false for %s', (_name, html) => {
    expect(isRendered(render(html))).toBe(false)
  })

  it.each([
    [
      'a visible child of a hidden parent',
      '<div style="visibility: hidden"><nav id="subject" style="visibility: visible"></nav></div>',
    ],
    [
      'off screen',
      '<nav id="subject" style="position: absolute; left: -9999px"></nav>',
    ],
    [
      'a hidden attribute overridden by a display rule',
      '<nav id="subject" hidden style="display: flex"></nav>',
    ],
    ['opacity 0', '<nav id="subject" style="opacity: 0"></nav>'],
    [
      'zero size',
      '<nav id="subject" style="width: 0; height: 0; overflow: hidden"></nav>',
    ],
  ])('is true for %s', (_name, html) => {
    expect(isRendered(render(html))).toBe(true)
  })
})

// Stands in for the probed page: hands out element ids the way inpage.js does
// and evaluates the step's expression against the jsdom document.
function fakePage(
  window: Window & typeof globalThis,
  ids: Map<Element, number>,
) {
  const idOf = (element: Element) => {
    if (!ids.has(element)) ids.set(element, ids.size + 1)
    return ids.get(element)!
  }
  Object.assign(window, { __probe: { shared: { idOf } } })
  const navigation = [...window.document.querySelectorAll('nav')].map(
    (element) => ({
      id: idOf(element),
    }),
  )
  return {
    call: async () => ({ landmarks: { navigation }, lang: 'en' }),
    evaluate: async (expression: string) => window.eval(expression),
  }
}

describe('the G12 step', () => {
  it('drops the landmarks that are not rendered', async () => {
    const window = jsdomWindow(
      '<nav style="display: none"></nav><nav id="subject"></nav>',
    )
    const ids = new Map<Element, number>()
    const result = await step.run(fakePage(window, ids))
    expect(result).toEqual({
      landmarks: {
        navigation: [
          { id: ids.get(window.document.getElementById('subject')!) },
        ],
      },
      lang: 'en',
    })
  })

  it('throws when a landmark has no element', async () => {
    const window = jsdomWindow('<nav></nav>')
    const page = fakePage(window, new Map())
    // Replaced after the structure read, as a re-render would.
    window.document.body.innerHTML = '<nav></nav>'
    await expect(step.run(page)).rejects.toThrow('no element for landmark')
  })
})
