import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
// @ts-expect-error jsdom ships no type declarations
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'

import gate, { type G16Entry, type G16Pin } from './g16-pins.mjs'

function pin(overrides: Partial<G16Pin> = {}): G16Pin {
  return {
    selector: 'div.sheet',
    pseudo: '::before',
    size: 16,
    offset: 0,
    static: false,
    covered: false,
    hit: null,
    behindModal: false,
    underSiteNote: false,
    ...overrides,
  }
}

function entry(
  result: Partial<G16Entry['result']>,
  state = 'slip-chosen',
): G16Entry {
  return {
    step: 'g16-pins',
    state,
    size: 390,
    result: { pins: [], misplaced: [], unpositioned: [], ...result },
  }
}

const verdict = (...entries: G16Entry[]) => gate.verdict({ G16: entries })

describe('G16 Pins', () => {
  it.each([2.1, -2.1])('fails a pin %spx off centre', (offset) => {
    const result = verdict(entry({ pins: [pin({ offset })] }))

    expect(result.status).toBe('fail')
    expect(result.failures).toEqual([
      {
        selector: 'div.sheet',
        text: 'g16-pins / slip-chosen: div.sheet::before',
        reason: `pin centre is ${offset}px from the middle of the top edge (limit 2px)`,
        viewport: 390,
      },
    ])
  })

  it.each([2, -2])('passes a pin %spx off centre', (offset) => {
    expect(verdict(entry({ pins: [pin({ offset })] })).status).toBe('pass')
  })

  it('fails a static host once, whether or not it has a pin', () => {
    const result = verdict(
      entry({
        pins: [pin({ static: true }), pin({ selector: 'p', static: true })],
        unpositioned: ['div.sheet', 'figure'],
      }),
    )

    expect(result.failures.map((failure) => failure.selector)).toEqual([
      'div.sheet',
      'figure',
      'p',
    ])
  })

  it('fails a covered pin and names what lies over it', () => {
    const result = verdict(
      entry({ pins: [pin({ covered: true, hit: 'div.card' })] }),
    )

    expect(result.status).toBe('fail')
    expect(result.failures[0].reason).toContain('div.card')
  })

  it('does not judge the cover of a pin behind a modal', () => {
    const result = verdict(entry({ pins: [pin({ behindModal: true })] }))

    expect(result.status).toBe('pass')
    expect(result.measured?.[0].behindModal).toBe(1)
  })

  it('fails a .wz-pin whose pseudo-element is no pin, even with none left', () => {
    const misplaced = [
      { selector: 'div.sheet', top: '40px', width: '16px', height: '16px' },
    ]

    const result = verdict(entry({ misplaced }))

    expect(result.status).toBe('fail')
    expect(result.failures[0].reason).toContain('top 40px')
  })

  it('fails an entry without a pin while others have some', () => {
    const result = verdict(entry({ pins: [pin()] }), entry({}, 'work-filtered'))

    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].text).toContain('work-filtered')
  })

  it('skips when no entry has a pin', () => {
    expect(verdict(entry({})).status).toBe('skipped')
    expect(gate.verdict({}).status).toBe('skipped')
  })

  it('reports each run and the worst offset with its place', () => {
    const result = verdict(
      entry({ pins: [pin(), pin({ offset: 0.19 })] }),
      entry(
        { pins: [pin({ selector: 'aside', offset: -0.5 })] },
        'work-filtered',
      ),
    )

    expect(result.measured).toEqual([
      {
        state: 'slip-chosen',
        viewport: 390,
        pins: 2,
        worstOffset: 0.19,
        covered: 0,
        unpositioned: 0,
        behindModal: 0,
      },
      {
        state: 'work-filtered',
        viewport: 390,
        pins: 1,
        worstOffset: -0.5,
        covered: 0,
        unpositioned: 0,
        behindModal: 0,
      },
    ])
    expect(result.summary).toBe(
      '2 runs, 1 to 2 pins; worst offset -0.5px (work-filtered 390 aside); 0 covered; 0 unpositioned',
    )
  })
})

describe('G16 pin count at load', () => {
  const pinned = (count: number, state: string) =>
    entry({ pins: Array.from({ length: count }, () => pin()) }, state)

  it('passes 47', () => {
    expect(verdict(pinned(47, 'load')).status).toBe('pass')
  })

  it.each([46, 48])('fails %i', (count) => {
    const result = verdict(pinned(count, 'load'))

    expect(result.status).toBe('fail')
    expect(result.failures).toEqual([
      {
        selector: 'body',
        text: `g16-pins / load: ${count} pins`,
        reason:
          'expected 47; if Our work gained or lost a photo, change the number with it',
        viewport: 390,
      },
    ])
  })

  it('does not compare another state', () => {
    expect(verdict(pinned(35, 'work-filtered')).status).toBe('pass')
  })
})

const underNote = (selector: string, overrides: Partial<G16Pin> = {}) =>
  pin({
    selector,
    covered: true,
    hit: '#wz-site-body',
    underSiteNote: true,
    ...overrides,
  })

describe('G16 verdict on pins under the open site note', () => {
  it('passes two, counts them apart from the covered and names them', () => {
    const result = verdict(
      entry({ pins: [underNote('#a'), underNote('#b')] }, 'site-note-open'),
    )

    expect(result.status).toBe('pass')
    expect(result.measured?.[0]).toMatchObject({
      pins: 2,
      covered: 0,
      underSiteNote: ['#a::before', '#b::before'],
    })
    expect(result.summary).toContain(
      '0 covered; 0 unpositioned; 2 under the open site note, cover not judged (site-note-open 390 #a::before, site-note-open 390 #b::before)',
    )
  })

  it('fails three in one run and names each', () => {
    const pins = ['#a', '#b', '#c'].map((selector) => underNote(selector))

    const result = verdict(entry({ pins }))

    expect(result.status).toBe('fail')
    expect(result.failures.map(({ selector }) => selector)).toEqual([
      '#a',
      '#b',
      '#c',
    ])
    expect(result.failures[0].reason).toBe(
      'pin is one of 3 under the open site note (limit 2)',
    )
  })

  it('counts each run on its own', () => {
    const pins = [underNote('#a'), underNote('#b')]

    expect(verdict(entry({ pins }), entry({ pins })).status).toBe('pass')
  })

  it('still judges the offset', () => {
    const result = verdict(entry({ pins: [underNote('#a', { offset: 2.1 })] }))

    expect(result.failures).toHaveLength(1)
    expect(result.failures[0].reason).toContain('2.1px from the middle')
  })
})

const inPageSource = readFileSync(
  resolve(process.cwd(), 'scripts/design-gates/inpage/g16-pins.js'),
  'utf8',
)

const PIN_STYLE = {
  content: '""',
  display: 'block',
  position: 'absolute',
  boxSizing: 'border-box',
  width: '16px',
  height: '16px',
  left: '42px',
  top: '-8px',
  borderTopLeftRadius: '50%',
  borderTopRightRadius: '50%',
  borderBottomRightRadius: '50%',
  borderBottomLeftRadius: '50%',
  translate: 'none',
  rotate: 'none',
  scale: 'none',
  transform: 'none',
  transformOrigin: '8px 8px',
}

/** jsdom has no DOMMatrix. Nothing in the fixture is transformed. */
class IdentityMatrix {
  m11 = 1
  m12 = 0
  m21 = 0
  m22 = 1
  translate() {
    return this
  }
  multiply() {
    return this
  }
  transformPoint(point: { x: number; y: number }) {
    return point
  }
}

const HOST_BOX = { left: 0, right: 100, top: 100, bottom: 140 }

interface Cover {
  /** The pin's host; every other host is left without a pin. */
  host: string
  /** What the hit test at the pin's centre finds. */
  hit: string
  open?: boolean
  position?: 'absolute' | 'relative'
}

/** Runs the real in-page script; layout and hit testing are stubbed. */
async function measure({
  host,
  hit,
  open = true,
  position = 'absolute',
}: Cover): Promise<G16Pin> {
  const { window } = new JSDOM(
    `<div id="wz-panel">
      <div id="sheet-print"></div>
      <div class="wz-site-note" data-open="${open}" style="position: ${position}">
        <button id="strip"></button><p id="note-text"></p>
      </div>
    </div>
    <div id="page-print"></div>
    <div id="other"></div>`,
    { runScripts: 'outside-only' },
  )
  const { document } = window
  const pinned = document.querySelector(host)
  pinned.style.cssText =
    'position: relative; box-sizing: border-box; width: 100px; height: 40px'
  pinned.getBoundingClientRect = () => HOST_BOX
  document.elementFromPoint = () => document.querySelector(hit)
  const queryAll = document.querySelectorAll.bind(document)
  document.querySelectorAll = (selector: string) =>
    selector === ':modal' ? [] : queryAll(selector)
  const computedStyle = window.getComputedStyle.bind(window)
  window.getComputedStyle = (element: unknown, pseudo?: string) => {
    if (!pseudo) {
      const style = computedStyle(element)
      return new Proxy(style, {
        get: (target, name) =>
          name in PIN_STYLE && !target[name] ? 'none' : target[name],
      })
    }
    const hasPin = element === pinned && pseudo === '::before'
    return hasPin ? PIN_STYLE : { content: 'none' }
  }
  window.DOMMatrix = IdentityMatrix
  window.scrollTo = () => {}
  const functions: { measurePins?: () => Promise<G16Entry['result']> } = {}
  window.__probe = {
    shared: {
      isShown: () => true,
      selectorOf: (element: { id: string }) => `#${element.id}`,
      round: (value: number) => value,
      frame: async () => {},
    },
    extend: (_name: string, added: object) => Object.assign(functions, added),
  }
  window.eval(inPageSource)
  const { pins } = await functions.measurePins!()
  expect(pins).toHaveLength(1)
  return pins[0]
}

describe('G16 in-page cover by the site note', () => {
  it.each(['#strip', '#note-text'])(
    'reports a page pin under %s of the open, hanging note, still as covered',
    async (hit) => {
      const measured = await measure({ host: '#page-print', hit })

      expect(measured).toMatchObject({
        covered: true,
        hit,
        underSiteNote: true,
      })
      expect(verdict(entry({ pins: [measured] })).status).toBe('pass')
    },
  )

  it.each<[string, Cover]>([
    ['a pin of the sheet', { host: '#wz-panel', hit: '#other' }],
    [
      "a pin of the sheet's print under the note",
      { host: '#sheet-print', hit: '#note-text' },
    ],
    [
      'a pin under the folded note',
      { host: '#page-print', hit: '#strip', open: false },
    ],
    [
      'a pin under the open note in the flow',
      { host: '#page-print', hit: '#note-text', position: 'relative' },
    ],
    [
      "a print's pin under another element while the note is open",
      { host: '#page-print', hit: '#other' },
    ],
  ])('fails %s', async (_name, cover) => {
    const measured = await measure(cover)

    expect(measured).toMatchObject({
      covered: true,
      hit: cover.hit,
      underSiteNote: false,
    })
    const result = verdict(entry({ pins: [measured] }))
    expect(result.status).toBe('fail')
    expect(result.failures[0].reason).toContain(cover.hit)
  })

  it('reports a pin that nothing covers as such', async () => {
    const measured = await measure({ host: '#page-print', hit: '#page-print' })

    expect(measured).toMatchObject({ covered: false, underSiteNote: false })
  })
})

describe('pin CSS', () => {
  const root = resolve(process.cwd(), 'src/next')
  const sheets = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.css'))
    .map((file) =>
      readFileSync(join(root, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
    )

  const pinRules = sheets
    .flatMap((css) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)])
    .map(([, selector, body]) => ({ selector: selector.trim(), body }))
    .filter(
      ({ selector }) =>
        selector.includes('wz-pin') && selector.includes('::before'),
    )

  const declared = (body: string, property: string) =>
    new RegExp(`(?:^|;)\\s*${property}:\\s*([^;]+)`).exec(body)?.[1].trim()

  it('offsets every pin from the centre by half its width', () => {
    const offsets = pinRules.flatMap(({ body }) => {
      const left = declared(body, 'left')
      return left ? [`${left} / ${declared(body, 'width')}`] : []
    })

    expect(offsets.sort()).toEqual([
      'calc(50% - 3px) / 6px',
      'calc(50% - 6px) / 12px',
      'calc(50% - 8px) / 16px',
    ])
  })

  it('casts the shared pin shadow from every pin but the open slot', () => {
    const shadows = pinRules.flatMap(({ selector, body }) => {
      const shadow = declared(body, 'box-shadow')
      return shadow ? [`${selector} => ${shadow}`] : []
    })

    expect(shadows.sort()).toEqual([
      '.wz-pin::before => var(--shadow-wz-pin)',
      '.wz-tile[data-wz-shown].wz-pin::before => inset 1px 1px 2px rgba(0, 0, 0, 0.6)',
    ])
    expect(sheets.join('\n')).toContain(
      '--shadow-wz-pin: 2px 4px 3px -0.5px rgba(16, 38, 58, 0.32);',
    )
  })
})
