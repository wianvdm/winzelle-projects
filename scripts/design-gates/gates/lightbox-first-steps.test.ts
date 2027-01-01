import { describe, expect, it } from 'vitest'

import { finalise } from '../gates.mjs'
// @ts-expect-error the script ships no type declarations
import { discover } from '../probe.mjs'
import step, {
  behindFindings,
  dialogFindings,
} from '../steps/g06-lightbox-first.mjs'

const STATE = 'lightbox-first'
const VIEWPORT = { width: 390, height: 844 }

async function shippedStep(gate: string) {
  const { steps } = await discover()
  return steps.find(
    (found: { file: string }) => found.file === `${gate}-${STATE}.mjs`,
  )
}

describe("G4's lightbox step", () => {
  async function run({ open = true, reached = true } = {}) {
    let pressed = 0
    let focused = ''
    const page = {
      mouseAway: async () => {},
      evaluate: async (expression: string) =>
        expression.includes('.blur') || open
          ? null
          : 'the lightbox is not open',
      press: async () => {
        pressed++
      },
      pressId: async (selector: string) => (focused = selector),
      call: async (name: string) => {
        if (name === 'isActive') return reached
        return name === 'focusRing' ? { status: 'pass', id: focused } : []
      },
    }
    const result = await (await shippedStep('g04')).run(page)
    return { result, pressed }
  }

  it('measures a ring for each of the five controls', async () => {
    const { result, pressed } = await run()
    expect(result.stops).toHaveLength(5)
    expect(pressed).toBe(5)
  })

  it('throws when Tab never reaches a control', async () => {
    await expect(run({ reached: false })).rejects.toThrow('Tab never focused')
  })

  it('throws when the lightbox closed before the walk', async () => {
    await expect(run({ open: false })).rejects.toThrow(
      'not open before the Tab walk',
    )
  })
})

describe("G5's lightbox step", () => {
  const CONTROLS = [
    '.wz-lb-close',
    '.wz-lb-prev',
    'a.wz-whatsapp',
    'a.wz-fb-link',
    '.wz-lb-next',
  ]

  async function run(left?: string) {
    const page = {
      mouseAway: async () => {},
      // The parts are all there; the count of controls is five.
      evaluate: async (expression: string) =>
        expression.includes('.length') && !expression.includes('dialogs')
          ? 5
          : null,
      pressId: async (selector: string) => selector.split(' ').at(-1),
      call: async (_name: string, options: { root: string }) => {
        expect(options.root).toBe('dialog[open]')
        return CONTROLS.filter((id) => id !== left).map((id) => ({ id }))
      },
    }
    return (await shippedStep('g05')).run(page)
  }

  it('returns the targets when all five are among them', async () => {
    await expect(run()).resolves.toMatchObject({ targets: { length: 5 } })
  })

  it('throws when a control is not among the targets', async () => {
    await expect(run('.wz-lb-next')).rejects.toThrow('is not among the targets')
  })
})

const part = (text: string, left: number, right: number) => ({
  selector: `.wz-lb-${text}`,
  text,
  left,
  right,
})
const CLEAN = {
  scrollWidth: 390,
  clientWidth: 390,
  left: 0,
  parts: [part('close', 280, 378), part('count', 160, 230)],
}
const WIDE = { ...CLEAN, scrollWidth: 710 }

const element = (selector: string, top: number) => ({
  selector,
  box: [15, top, 360, 44],
  isRail: false,
})
const rail = (top: number) => ({
  ...element('div.wz-rail-tags', top),
  isRail: true,
})
const openPage = (...elements: ReturnType<typeof element>[]) => ({
  isOpen: true,
  scroll: '0,900',
  elements,
})
const closedPage = (...elements: ReturnType<typeof element>[]) => ({
  ...openPage(...elements),
  isOpen: false,
})
const STILL = closedPage(element('body', 0), rail(1690))

describe("G6's lightbox step", () => {
  it('finds nothing when the page keeps its boxes', () => {
    const open = openPage(element('body', 0.5), rail(1690))
    expect(behindFindings(open, STILL)).toEqual([])
  })

  it('names a box the open photo moves, with both boxes', () => {
    const open = openPage(element('body', 0), rail(2862))
    expect(behindFindings(open, STILL)).toEqual([
      expect.objectContaining({
        selector: 'div.wz-rail-tags',
        text: 'moved behind the open photo (boxes moved: 1): 15,2862 360x44 open, 15,1690 360x44 closed',
      }),
    ])
  })

  it('names the rail first and only a few of many moved boxes', () => {
    const others = (top: number) =>
      Array.from({ length: 20 }, (_, index) => element(`p${index}`, top))
    const found = behindFindings(
      openPage(...others(10), rail(2862)),
      closedPage(...others(0), rail(1690)),
    )
    expect(found).toHaveLength(5)
    expect(found[0]!.selector).toBe('div.wz-rail-tags')
  })

  it.each([
    ['no rail', closedPage(element('body', 0))],
    ['two rails', closedPage(rail(1690), rail(1690))],
    ['a rail with no box', closedPage({ ...rail(0), box: null as never })],
  ])('throws on a page with %s', (_case, closed) => {
    const open = { ...closed, isOpen: true }
    expect(() => behindFindings(open, closed)).toThrow('with a box')
  })

  it.each([
    ['the photo never closed', openPage(...STILL.elements), 'open and closed'],
    ['the page scrolled', { ...STILL, scroll: '0,0' }, 'scrolled the page'],
    ['an element went', closedPage(rail(1690)), 'changed the elements'],
  ])('throws when %s', (_case, closed, message) => {
    const open = openPage(element('body', 0), rail(1690))
    expect(() => behindFindings(open, closed)).toThrow(message)
  })

  it('finds nothing in a dialog that holds its content', () => {
    expect(dialogFindings(CLEAN)).toEqual([])
  })

  it('sees a dialog that scrolls sideways', () => {
    expect(dialogFindings(WIDE)).toEqual([
      expect.objectContaining({
        text: 'the dialog scrolls sideways: scrollWidth 710 > 390',
        clippedBy: '#wz-lightbox',
      }),
    ])
  })

  it.each([
    ['past the right edge', part('next', 640, 738)],
    ['past the left edge', part('prev', -20, 78)],
  ])('sees a control %s', (_case, outside) => {
    const found = dialogFindings({ ...CLEAN, parts: [outside] })
    expect(found).toEqual([expect.objectContaining({ text: outside.text })])
  })

  it.each([
    ['no client width', { ...CLEAN, clientWidth: 0 }],
    ['no scroll width', { ...CLEAN, scrollWidth: undefined }],
    ['no parts', { ...CLEAN, parts: [] }],
  ])('throws on a reading with %s', (_case, measure) => {
    expect(() => dialogFindings(measure)).toThrow('was not measured')
  })

  const reflowed = (width: number) => ({
    innerWidth: width,
    clientWidth: width,
    scrollWidth: width,
    sideways: false,
    clipped: [],
    offscreenText: [],
    footerBaseRowHeight: 64,
  })

  async function run(measure: object, openRailTop = 1690) {
    let width = 0
    let isOpen = true
    const page = {
      send: async (_method: string, params: object) => {
        width = (params as { width: number }).width
      },
      call: async (name: string) =>
        name === 'reflow' ? reflowed(width) : { rest: true, moving: [] },
      evaluate: async (expression: string) => {
        if (expression.includes('dialogs.length')) return null
        if (expression.includes('.close()')) return (isOpen = false)
        if (!expression.includes('isRail')) return measure
        return isOpen ? openPage(rail(openRailTop)) : closedPage(rail(1690))
      },
      mouseAway: async () => {},
    }
    const reach = async () => (isOpen = true)
    return step.run(page, { size: 390, reach })
  }

  it('puts a moved box into the phone run alone', async () => {
    const { runs } = await run(CLEAN, 2862)
    expect(runs.map(({ clipped }) => clipped.length)).toEqual([1, 0])
  })

  it('turns the gate red when only the dialog overflows', async () => {
    const result = await run(WIDE)
    const { gates } = finalise({
      page: 'http://127.0.0.1:8787/',
      chrome: 'Chrome/test',
      startedAt: '2026-01-01T00:00:00.000Z',
      finishedAt: '2026-01-01T00:01:00.000Z',
      survey: null,
      parts: {
        G6: {
          runs: [{ width: 390, ...reflowed(390) }],
          bySize: [{ step: STATE, state: STATE, size: 390, result }],
        },
      },
      errors: {},
      log: { console: [], requests: [], answeredTiles: [], probeNotes: [] },
      screenshots: [],
    })
    expect(gates.G6!.status).toBe('fail')
    expect(gates.G6!.failures).toContainEqual(
      expect.objectContaining({
        text: `${STATE} at 390, width 320: the dialog scrolls sideways: scrollWidth 710 > 390`,
      }),
    )
  })
})

describe("G10's lightbox step", () => {
  // Each act asks first whether there is anything to change, then whether it
  // worked; the wash click first asks what lies under its point.
  async function run({ stuck = -1, hit = 'wz-lightbox' } = {}) {
    let asked = 0
    const page = {
      mouseAway: async () => {},
      call: async (name: string) =>
        name === 'motionAtRest'
          ? { running: [] }
          : { events: [], animations: [], scrollSteps: [0] },
      evaluate: async (expression: string) => {
        if (expression.includes('dialogs.length')) return null
        if (expression.includes('elementFromPoint')) return hit
        const act = Math.floor(asked / 2)
        const after = asked++ % 2 === 1
        return after && act !== stuck
      },
      pressId: async () => 1,
      pressPoint: async () => ({ x: 10, y: 10 }),
      click: async () => {},
      send: async () => {},
    }
    const reaches: unknown[] = []
    const result = await (
      await shippedStep('g10')
    ).run(page, {
      viewport: VIEWPORT,
      reach: async (options: unknown) => reaches.push(options),
    })
    return { result, reaches }
  }

  const ACTS = [
    'hover the Close tab',
    'press the Next tab',
    'press the Prev tab',
    'click the wash to close',
    'press the opener',
  ]

  it('returns every act under reduced motion', async () => {
    const { result, reaches } = await run()
    expect(
      result.interactions.map((row: { name: string }) => row.name),
    ).toEqual(ACTS)
    expect(reaches).toEqual([{ reducedMotion: true }])
  })

  it.each(ACTS.map((name, index) => ({ name, index })))(
    'throws when "$name" did not work',
    async ({ name, index }) => {
      await expect(run({ stuck: index })).rejects.toThrow(
        `${name} did not work`,
      )
    },
  )

  it('throws when there is no wash to click', async () => {
    await expect(run({ hit: 'wz-lb-print' })).rejects.toThrow('no wash at')
  })
})

describe("G7's lightbox scenario", () => {
  const message = (caption: string) =>
    `Hello Winzelle, I saw your photo “${caption}”. I'd like to ask about a job like this. I'll send a photo. My suburb is: `
  const FIRST = message('Concrete apron and ramp, Westering, August 2025')
  const SECOND = message('Roof verge and ridge painted, Charlo, July 2025')
  const link = (text: string) => ({
    selector:
      'div.wz-lb-viewer > div.wz-lb-deck > div.wz-pin.wz-pin-print > div.wz-lb-caption > a.wz-whatsapp',
    message: text,
    shown: true,
  })
  const behind = { selector: '#wz-hero-wa', message: 'other', shown: true }

  async function run(before: object[], after: object[]) {
    const { scenarios } = await discover()
    const scenario = scenarios.find(
      (found: { name: string }) => found.name === 'lightbox',
    )
    expect(scenario.state).toBe(STATE)
    return scenario.expect(before, {
      press: async () => {},
      links: async () => after,
    })
  }

  it('passes the caption of each photo', async () => {
    await expect(
      run([behind, link(FIRST)], [behind, link(SECOND)]),
    ).resolves.toEqual([])
  })

  it('fails when the link keeps the first caption after Next', async () => {
    const failures = await run([link(FIRST)], [link(FIRST)])
    expect(failures).toEqual([
      expect.objectContaining({
        reason: expect.stringContaining('after Next: the message is not'),
      }),
    ])
  })

  it.each([
    ['no link', []],
    ['two links', [link(FIRST), link(FIRST)]],
  ])('fails on %s in the lightbox', async (_case, links) => {
    const failures = await run(links, [link(SECOND)])
    expect(failures).toEqual([
      expect.objectContaining({
        reason: expect.stringContaining('WhatsApp links in the lightbox'),
      }),
    ])
  })
})
