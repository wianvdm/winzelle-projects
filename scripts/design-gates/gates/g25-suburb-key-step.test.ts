// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import gate from './g25-suburb-key.mjs'
import step from '../steps/g25-suburb-key.mjs'

const NAMES = [
  'Central',
  'Charlo',
  'Fairview',
  'Kabega',
  'Lorraine',
  'Newton Park',
  'Sunridge Park',
  'Walmer',
  'Westering',
]
const PATCHED = ['Charlo', 'Fairview']
const PHONE = 390
const PHONE_FITS = 3
const WIDE_FITS = 11
const MORE = '.wz-key-more'
const BUSINESS = '.wz-key-business'

/** What a broken page, or a probe that cannot reach it, does differently. */
interface Faults {
  noKey?: boolean
  noDots?: boolean
  restless?: boolean
  noShowButton?: boolean
  dotOffMap?: boolean
  noPin?: boolean
  noTabStopBeforeMap?: boolean
  noButton?: boolean
  noRescue?: boolean
  dotsAnswer?: boolean
  buttonInList?: boolean
}

/** A page whose key and map behave as the gate wants, apart from the faults. */
function fakePage(size: number, faults: Faults = {}) {
  const log: string[] = []
  let width = size
  let before: string[] = []
  let after: string[] = []
  let open = false
  let pressed: string[] = []
  let focus = 'the page body'

  const names = () => [...before, ...NAMES, ...after]
  const fits = () => (width === PHONE ? PHONE_FITS : WIDE_FITS)
  const overflows = () => !faults.noButton && names().length > fits()
  const shown = () => (overflows() && !open ? fits() : names().length)

  function clamp() {
    if (!overflows()) open = false
    if (faults.noRescue) {
      focus = 'the page body'
      return
    }
    const tag = focus.replace('the tag ', '')
    if (focus.startsWith('the tag ') && names().indexOf(tag) >= shown())
      focus = 'the more button'
    if (focus === 'the more button' && !overflows())
      focus = `the tag ${names().at(-1)}`
  }

  const button = () => ({
    shown: overflows(),
    text: open ? 'Show fewer' : `All ${names().length} suburbs`,
    expanded: overflows() ? String(open) : null,
    row: overflows() ? (open ? 4 : 1) : null,
    alone: open,
  })

  const key = () => ({
    names: names(),
    counts: names().map(() => 1),
    shown: shown(),
    prefix: true,
    rows: open ? 5 : 2,
    button: faults.noButton ? null : button(),
    about: ['Fairview'],
    focus,
  })

  const note = { shown: true, inFrame: true }
  const areaOf = (name: string) => ({
    count: 1,
    kind: PATCHED.includes(name) ? 'patch' : 'outline',
    painted: true,
    holdsPoint: true,
    pointInFrame: true,
    underNote: true,
  })
  const target = () => {
    const [name] = pressed
    const suburb = name && name !== 'Winzelle'
    return {
      pressed,
      spots: suburb
        ? [
            {
              suburb: name,
              name,
              about: name === 'Fairview',
              photos: 1,
              ...note,
            },
          ]
        : [],
      area: suburb ? areaOf(name) : { count: 0 },
      notes: name === 'Winzelle' ? [note] : [],
      back: Boolean(name),
      focus,
    }
  }

  const points = () =>
    [...NAMES, ...(faults.noPin ? [] : ['pin'])].map((name, index) => ({
      target: name === 'pin' ? 'the home pin' : `the ${name} dot`,
      x: index,
      y: 0,
      overMap: !(faults.dotOffMap && index === 0),
    }))

  const calls: Record<string, (...args: never[]) => unknown> = {
    'motion.waitForRest': () => ({
      rest: !faults.restless,
      moving: ['div.leaflet-map-pane'],
    }),
    'g25.waitForMap': () => !faults.noDots,
    'g25.dots': () => NAMES.map((suburb, x) => ({ suburb, x, y: 0 })),
    'g25.key': key,
    'g25.target': target,
    'g25.mapPoints': points,
    'g25.tabStops': () => [],
    'g25.focusBeforeMap': () => !faults.noTabStopBeforeMap,
    'g25.tabLanding': () => ({
      inMap: false,
      onShowButton: true,
      on: 'button',
    }),
    'g25.focusTag': (index: number) => {
      focus = `the tag ${names()[index]}`
    },
    'g25.focusMore': () => {
      focus = 'the more button'
    },
    'g25.addStandIns': (added: string[], position: string) => {
      log.push(`stand-ins ${position}: ${new Set(added).size}`)
      if (position === 'first') before = added
      else after = added
      clamp()
    },
    'g25.removeStandIns': () => {
      log.push('stand-ins removed')
      before = []
      after = []
      clamp()
    },
  }

  function pressMore() {
    if (!overflows()) throw new Error(`no shown element matches ${MORE}`)
    open = !open
    focus = open ? `the tag ${names()[fits()]}` : 'the more button'
  }

  function pressEntry(selector: string) {
    if (selector === BUSINESS) {
      pressed = ['Winzelle']
      focus = '"Get directions"'
      return
    }
    const index = Number(/nth-child\((\d+)\)/.exec(selector)![1]) - 1
    if (index >= shown())
      throw new Error(`no shown element matches ${selector}`)
    pressed = [names()[index]]
    focus = `the tag ${names()[index]}`
  }

  const tree = (expression: unknown) => {
    const role = (expression as { role: string }).role
    if (role === 'list') return [{ backendDOMNodeId: 1 }]
    const items = Array.from({ length: shown() }, () => ({
      name: { value: '1 photo' },
    }))
    if (role === 'button' && faults.buttonInList)
      return [...items, { name: { value: 'Show fewer' } }]
    return items
  }

  const page = {
    evaluate: async (expression: string) =>
      expression.includes('wz-map-open') ? !faults.noShowButton : !faults.noKey,
    call: async (name: string, ...args: unknown[]) =>
      calls[name](...(args as never[])),
    send: async (method: string, params?: Record<string, unknown>) => {
      if (method === 'Runtime.evaluate') return { result: { objectId: 'doc' } }
      if (method === 'DOM.resolveNode') return { object: { objectId: 'list' } }
      if (method === 'Accessibility.queryAXTree') return { nodes: tree(params) }
      width = params!.width as number
      log.push(`width ${width}`)
      clamp()
      return {}
    },
    click: async ({ x }: { x: number }) => {
      log.push(`click ${x}`)
      if (faults.dotsAnswer) pressed = [NAMES[0]]
    },
  }
  const context = {
    size,
    viewport: { width: size, height: 844, mobile: size === PHONE },
    press: async (selector: string) => {
      log.push(`press ${selector}`)
      if (selector === MORE) pressMore()
      else pressEntry(selector)
    },
    key: async (name: string) => {
      log.push(`key ${name}`)
      if (name !== 'Escape') return
      pressed = []
      focus = 'the Winzelle entry'
    },
  }
  return { page, context, log }
}

async function run(size: number, faults?: Faults) {
  const { page, context, log } = fakePage(size, faults)
  return { result: await step.run(page, context), log }
}

async function verdictOf(faults?: Faults) {
  const G25 = await Promise.all(
    [1280, 1440, PHONE].map(async (size) => ({
      step: 'g25-suburb-key',
      state: 'load',
      size,
      result: (await run(size, faults)).result,
    })),
  )
  return gate.verdict({ G25 })
}

describe("G25's suburb key step", () => {
  it('measures all the verdict asks of a right page', async () => {
    await expect(verdictOf()).resolves.toMatchObject({
      status: 'pass',
      failures: [],
    })
  })

  it('returns at once on a page without the key', async () => {
    const { result, log } = await run(1280, { noKey: true })

    expect(result).toEqual({ found: false })
    expect(log).toEqual([])
  })

  it('presses the dots and the pin before any entry on a phone', async () => {
    const { log } = await run(PHONE)
    const firstPress = log.findIndex((line) => line.startsWith('press '))

    expect(
      log.slice(0, firstPress).filter((line) => line.startsWith('click ')),
    ).toHaveLength(NAMES.length + 1)
    expect(log.slice(0, firstPress)).toContain('key Tab')
  })

  it('presses every entry, opening the key for the hidden ones', async () => {
    const { log } = await run(PHONE)
    const presses = log.filter((line) => line.startsWith('press '))

    expect(presses[0]).toBe(`press ${MORE}`)
    expect(presses.filter((line) => line.includes('nth-child'))).toHaveLength(
      NAMES.length,
    )
    expect(log).toContain('key Escape')
    expect(log.filter((line) => line.startsWith('width '))).toEqual([
      'width 1000',
      'width 390',
    ])
  })

  it('runs the fixture of 25 at a computer width and takes it out', async () => {
    const { log } = await run(1440)

    expect(log.filter((line) => line.startsWith('stand-ins'))).toEqual([
      'stand-ins last: 16',
      'stand-ins removed',
      'stand-ins first: 16',
      'stand-ins removed',
    ])
  })

  it.each<[string, number, Faults, string]>([
    ['the map drew no dots', 1280, { noDots: true }, 'drew no dots'],
    ['the page never rests', 1280, { restless: true }, 'no rest; moving: div'],
    [
      'the map may already be live',
      PHONE,
      { noShowButton: true },
      'no "Show the map" button',
    ],
    [
      'nothing before the map takes focus',
      PHONE,
      { noTabStopBeforeMap: true },
      'Tab is untried',
    ],
    [
      'a dot cannot be pressed at its place',
      PHONE,
      { dotOffMap: true },
      'the Central dot is not over the map',
    ],
    ['there is no home pin', PHONE, { noPin: true }, 'no home pin'],
  ])('throws when %s', async (_case, size, faults, message) => {
    await expect(run(size, faults)).rejects.toThrow(message)
  })

  it.each<[string, Faults, string]>([
    [
      'has no more button',
      { noButton: true },
      'as loaded: there is no "All 9 suburbs" button',
    ],
    [
      'loses focus on a new clamp',
      { noRescue: true },
      'when the focused button goes: focus is on the page body, not on the tag Westering',
    ],
    [
      'answers a press on the phone map',
      { dotsAnswer: true },
      'the map: a press on the Central dot presses an entry before "Show the map" is pressed',
    ],
    [
      'has its button inside the list',
      { buttonInList: true },
      'as loaded: the more button is inside the list',
    ],
  ])('leads to a fail when the page %s', async (_case, faults, reason) => {
    const result = await verdictOf(faults)

    expect(result.status).toBe('fail')
    expect(result.failures.map((failure) => failure.reason)).toContain(reason)
  })
})

/** The in-page functions, run on the print's markup. */
function inPage() {
  const extended: Record<string, (...args: never[]) => unknown> = {}
  Object.assign(window, {
    __probe: {
      shared: {
        isShown: (element: Element) => !element.closest('[hidden]'),
        selectorOf: (element: Element) => element.className,
        clean: (text?: string | null) =>
          (text || '').replace(/\s+/g, ' ').trim(),
        round: (value: number) => value,
        frame: async () => {},
      },
      extend: (_name: string, functions: typeof extended) =>
        Object.assign(extended, functions),
    },
  })
  const source = readFileSync(
    path.resolve('scripts/design-gates/inpage/g25-suburb-key.js'),
    'utf8',
  )
  new Function(source)()
  return <Result>(name: string, ...args: unknown[]) =>
    extended[name](...(args as never[])) as Result
}

const tag = (name: string, about = '') =>
  `<li><button class="wz-key-tag" aria-pressed="false">${name} <span class="wz-key-count">2<span class="wz-key-unit"> photos</span>${about}</span></button></li>`

const PRINT = `
  <figure>
    <div class="wz-map-frame"><div class="wz-map-bay" tabindex="-1">
      <div class="wz-map-spot" data-suburb="Central" data-shown>
        <span class="wz-map-spot-name">Central</span>
        <span class="wz-map-photos"><img><img></span>
      </div>
      <div class="wz-map-business"><span class="wz-map-business-links"><a href="#">Get directions</a></span></div>
    </div></div>
    <div class="wz-map-key">
      <div class="wz-key-run">
        <ul class="wz-key-list">${tag('Central')}${tag('Fairview', ' (about)')}</ul>
        <button class="wz-key-more" hidden>All 2 suburbs</button>
      </div>
      <p><button class="wz-key-business" aria-pressed="true">Winzelle, 10 King Place</button></p>
    </div>
  </figure>`

/** jsdom lays nothing out: each tag gets a row of its own. */
function layOut() {
  document.body.innerHTML = PRINT
  document.querySelectorAll('li > button').forEach((button, row) => {
    button.getBoundingClientRect = () =>
      ({ top: row * 40, height: 32 }) as DOMRect
  })
}

/** Adds a drawn shape; jsdom has no SVG geometry, so it says what it holds. */
function layOutShape(className: string, holdsPoint: boolean) {
  Object.assign(window, {
    DOMPoint: class {
      matrixTransform() {
        return this
      }
    },
  })
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  path.setAttribute('class', className)
  path.style.fill = 'rgb(31, 94, 138)'
  path.style.fillOpacity = '0.12'
  Object.assign(path, {
    getScreenCTM: () => ({ inverse: () => ({}) }),
    isPointInFill: () => holdsPoint,
  })
  document.querySelector('.wz-map-bay')!.append(path)
  return path
}

describe("G25's measurements in the page", () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('reads the key from its tags', () => {
    layOut()

    expect(inPage()('key')).toMatchObject({
      names: ['Central', 'Fairview'],
      counts: [2, 2],
      shown: 2,
      prefix: true,
      rows: 2,
      button: { shown: false, expanded: null },
      about: ['Fairview'],
      focus: 'the page body',
    })
  })

  it('names the focused element and the pressed entry', () => {
    layOut()
    const call = inPage()
    call('focusTag', 1)

    expect(call('target')).toMatchObject({
      pressed: ['Winzelle'],
      spots: [{ suburb: 'Central', name: 'Central', photos: 2 }],
      area: { count: 0 },
      focus: 'the tag Fairview',
    })
    document.querySelector<HTMLElement>('.wz-map-business a')!.focus()
    expect(call('target')).toMatchObject({ focus: '"Get directions"' })
  })

  it('reads the name of a note without its "(about)"', () => {
    layOut()
    const name = document.querySelector('.wz-map-spot-name')!
    name.innerHTML = 'Fairview<span> (about)</span>'

    expect(inPage()('target')).toMatchObject({
      spots: [{ name: 'Fairview', about: true }],
    })
  })

  it.each([
    ['holds the point of the shown suburb', true],
    ['lies beside it', false],
  ])('tells that a drawn shape %s', (_case, holdsPoint) => {
    layOut()
    layOutShape('wz-map-outline', holdsPoint)

    expect(inPage()('target')).toMatchObject({
      area: { count: 1, kind: 'outline', painted: true, holdsPoint },
    })
  })

  it('counts every shape and misses the gradient of a patch', () => {
    layOut()
    layOutShape('wz-map-patch', true).style.fill = 'url("#gone")'
    layOutShape('wz-map-outline', true)

    expect(inPage()('target')).toMatchObject({
      area: { count: 2, kind: 'patch', painted: false },
    })
  })

  it('adds stand-in tags, fires the font event and takes them out', async () => {
    layOut()
    const call = inPage()
    let clamps = 0
    const fonts = new EventTarget()
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fonts,
    })
    fonts.addEventListener('loadingdone', () => clamps++)

    await call('addStandIns', ['Mill Park', 'Humewood'], 'first')
    expect(call<{ names: string[] }>('key').names).toEqual([
      'Mill Park',
      'Humewood',
      'Central',
      'Fairview',
    ])
    await call('removeStandIns')

    expect(call<{ names: string[] }>('key').names).toHaveLength(2)
    expect(clamps).toBe(2)
  })
})
