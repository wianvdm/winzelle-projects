// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { MeasuredOverlap } from '../lib/overlap.mjs'
import step from '../steps/g20-shortcuts.mjs'
import gate from './g20-overlap.mjs'

const WINDOW_HEIGHT = 844
const WINDOW_WIDTH = 390
const STICKY_PX = 10
const RAIL_HEIGHT = 44
const TAIL = { top: 2000, height: 500 }
/** Page boxes of what stands still, as [top, bottom]. */
const BANDS = {
  '.wz-key': [2000, 2200],
  '.wz-panel-ask': [2320, 2430],
  '[data-wz-preview="foot"]': [2390, 2430],
  '[data-wz-preview="head"]': [1500, 1540],
} as const
const ASK = '.wz-panel-ask'
const FOOT = '.wz-message-preview[data-wz-preview="foot"]'
const HEAD = '[data-wz-preview="head"]'
const RAIL = '.wz-rail-tags'
const UP = '.wz-rail-up'
const DOWN = '.wz-rail-down'

const HEAD_PREVIEW =
  '<p class="wz-message-preview" data-wz-preview="head">Hello. </p>'

const pageOf = (state: string) =>
  [
    '<div class="wz-panel-head">',
    state === 'slip-chosen' ? HEAD_PREVIEW : '',
    '</div><div class="wz-tail"><ol class="wz-key"></ol>',
    '<div class="wz-panel-ask"><a href="#"></a>',
    '<p class="wz-message-preview" data-wz-preview="foot">Hello. </p></div>',
    '<div class="wz-rail-tags">',
    '<button class="wz-rail-up">Up</button>',
    '<a class="wz-rail-down" href="#wz-work">Down</a>',
    '</div></div>',
  ].join('')

/** What the rail does once judged; a right page steps aside over its guards. */
interface Product {
  guards: (keyof typeof BANDS)[]
  judgeFrame: number
  away: Partial<CSSStyleDeclaration>
  /** Overrides the judgement, given the rail's top in the window. */
  isAway?: (top: number, frame: number) => boolean
  maxScroll: number
  downLeft: number
}

const RIGHT: Product = {
  guards: ['.wz-key', ASK],
  judgeFrame: 2,
  away: { opacity: '0', pointerEvents: 'none' },
  maxScroll: 10000,
  downLeft: 220,
}

let product = RIGHT
let scrolled = 0
let frame = 0
let tops: number[] = []

const found = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!

function railTop() {
  const stuck = scrolled + WINDOW_HEIGHT - STICKY_PX - RAIL_HEIGHT
  const rest = TAIL.top + TAIL.height - RAIL_HEIGHT
  return Math.min(Math.max(stuck, TAIL.top), rest) - scrolled
}

const boxAt = (top: number, height: number, left = 20, width = 350) =>
  ({
    top,
    bottom: top + height,
    height,
    left,
    right: left + width,
    width,
  }) as DOMRect

function boxOf(element: Element) {
  if (element.matches('.wz-tail'))
    return boxAt(TAIL.top - scrolled, TAIL.height)
  if (element.matches(RAIL)) return boxAt(railTop(), RAIL_HEIGHT)
  if (element.matches(UP)) return boxAt(railTop(), RAIL_HEIGHT, 20, 150)
  if (element.matches(DOWN))
    return boxAt(railTop(), RAIL_HEIGHT, product.downLeft, 150)
  const band = Object.entries(BANDS).find(([name]) => element.matches(name))
  if (!band) return boxAt(0, 0, 0, 0)
  const [top, bottom] = band[1]
  return boxAt(top - scrolled, bottom - top)
}

const chain = (element: HTMLElement | null): HTMLElement[] =>
  element ? [element, ...chain(element.parentElement)] : []

const opacityChain = (element: HTMLElement) =>
  chain(element).reduce(
    (opacity, node) => opacity * Number(node.style.opacity || 1),
    1,
  )

const isRendered = (element: HTMLElement) =>
  !chain(element).some((node) => node.hidden || node.style.display === 'none')

// display: contents leaves an element no box, though its children have theirs.
const isShown = (element: HTMLElement) =>
  element.style.display !== 'contents' &&
  isRendered(element) &&
  opacityChain(element) > 0

const holds = (box: DOMRect, x: number, y: number) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom

const elementsFromPoint = (x: number, y: number) =>
  [...document.querySelectorAll<HTMLElement>(`${RAIL}, ${RAIL} > *`)].filter(
    (element) =>
      isRendered(element) &&
      element.style.pointerEvents !== 'none' &&
      holds(boxOf(element), x, y),
  )

const overlapsGuard = (top: number) =>
  product.guards.some((guard) => {
    const [from, to] = BANDS[guard]
    return top < to - scrolled && top + RAIL_HEIGHT > from - scrolled
  })

/** The product judging its rail a few frames after a scroll. */
function judge() {
  const rail = document.querySelector<HTMLElement>(RAIL)
  if (!rail) return
  const away = (product.isAway ?? overlapsGuard)(railTop(), frame)
  const style = away ? product.away : { opacity: '', pointerEvents: '' }
  const tags = [...rail.querySelectorAll<HTMLElement>(`${UP}, ${DOWN}`)]
  for (const element of [rail, ...tags]) Object.assign(element.style, style)
}

function nextFrame(callback: (time: number) => void) {
  frame += 1
  if (frame >= product.judgeFrame) judge()
  queueMicrotask(() => callback(0))
}

function scrollTo({ top }: { top: number }) {
  tops.push(top)
  scrolled = Math.min(top, product.maxScroll)
  frame = 0
  vi.stubGlobal('scrollY', scrolled)
}

beforeEach(() => {
  product = RIGHT
  scrolled = 0
  tops = []
  vi.stubGlobal('scrollY', 0)
  vi.stubGlobal('innerHeight', WINDOW_HEIGHT)
  vi.stubGlobal('innerWidth', WINDOW_WIDTH)
  vi.stubGlobal('scrollTo', scrollTo)
  vi.stubGlobal('requestAnimationFrame', nextFrame)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      return boxOf(this)
    },
  )
  Object.assign(document, { elementsFromPoint })
  Object.assign(window, { __probe: { shared: { isShown, opacityChain } } })
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

interface Pair {
  a: string
  b: string
}

/** The overlap library's reading: the first shown match of each side. */
function measure({ a, b }: Pair): MeasuredOverlap {
  const sides = [a, b].map((selector) => [
    ...document.querySelectorAll<HTMLElement>(selector),
  ])
  const [first, second] = sides.map((matches) => matches.find(isShown))
  if (!first || !second) return { a, b, area: 0, hidden: ['b'] }
  const [one, two] = [boxOf(first), boxOf(second)]
  const height = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top)
  return { a, b, area: Math.max(0, height) * one.width }
}

type Measure = (pair: Pair) => MeasuredOverlap

function run(state = 'load', reading: Measure = measure) {
  const overlapPairs = vi.fn(async (pairs: Pair[]) => pairs.map(reading))
  const result = step.run(
    { evaluate: async (expression) => new Function(`return ${expression}`)() },
    { state, overlapPairs },
  )
  return { result, overlapPairs }
}

function runOn(state = 'load') {
  document.body.innerHTML = pageOf(state)
  return run(state)
}

async function judged(state = 'load') {
  const result = await runOn(state).result
  return gate.verdict({
    G20: [{ step: 'g20-shortcuts', state, size: 390, result }],
  })
}

const CHANGES = {
  missing: (element: HTMLElement) => element.remove(),
  hidden: (element: HTMLElement) => element.setAttribute('hidden', ''),
  'display: none': (element: HTMLElement) => {
    element.style.display = 'none'
  },
  doubled: (element: HTMLElement) => element.after(element.cloneNode(true)),
  'hidden second': (element: HTMLElement) => {
    const second = element.cloneNode(true) as HTMLElement
    second.hidden = true
    element.after(second)
  },
}
type Change = keyof typeof CHANGES

const EVERY_CHANGE = Object.keys(CHANGES) as Change[]
const UNSHOWN: Change[] = ['hidden', 'display: none']
const COUNTED: Change[] = ['missing', 'doubled', 'hidden second']
const WRONG_SUBJECT = 'G20: subjects not as expected'
const APART = 'the rail and its tags do not show together'
const AT_REST = 'the rail is not shown at rest'

type Case = [Change, string, string, string]
const cases = (
  changes: Change[],
  subjects: [string, string],
  says: string,
): Case[] => changes.map((change) => [change, ...subjects, says])

const CASES: Case[] = [
  ...cases(EVERY_CHANGE, ['.wz-tail', 'load'], WRONG_SUBJECT),
  ...cases(EVERY_CHANGE, [ASK, 'load'], WRONG_SUBJECT),
  ...cases(EVERY_CHANGE, [FOOT, 'load'], WRONG_SUBJECT),
  ...cases(EVERY_CHANGE, [HEAD, 'slip-chosen'], WRONG_SUBJECT),
  ...cases(COUNTED, [RAIL, 'load'], WRONG_SUBJECT),
  ...cases(UNSHOWN, [RAIL, 'load'], AT_REST),
  ...cases(COUNTED, [UP, 'load'], WRONG_SUBJECT),
  ...cases(UNSHOWN, [UP, 'load'], APART),
  ...cases(COUNTED, [DOWN, 'load'], WRONG_SUBJECT),
  ...cases(UNSHOWN, [DOWN, 'load'], APART),
]

const WRONG_PAGES: [string, () => void][] = [
  [
    'a second, empty tail',
    () =>
      found('.wz-tail').insertAdjacentHTML(
        'afterend',
        '<div class="wz-tail"></div>',
      ),
  ],
  [
    'a tail with no box of its own',
    () => {
      found('.wz-tail').style.display = 'contents'
    },
  ],
  [
    'a second, empty rail outside the tail',
    () =>
      found('.wz-tail').insertAdjacentHTML(
        'afterend',
        '<div class="wz-rail-tags"></div>',
      ),
  ],
  [
    'a second up tag outside the rail',
    () => found(RAIL).after(found(UP).cloneNode(true)),
  ],
  [
    'a second down tag outside the rail',
    () => found(RAIL).after(found(DOWN).cloneNode(true)),
  ],
  ['a rail outside the tail', () => found('.wz-tail').after(found(RAIL))],
  [
    'a second, empty WhatsApp row',
    () =>
      found(ASK).insertAdjacentHTML(
        'afterend',
        '<div class="wz-panel-ask"></div>',
      ),
  ],
  ['the up tag outside the rail', () => found(RAIL).after(found(UP))],
  ['the down tag outside the rail', () => found(RAIL).after(found(DOWN))],
  [
    'a head preview with no slip chosen',
    () => found('.wz-panel-head').insertAdjacentHTML('beforeend', HEAD_PREVIEW),
  ],
  [
    'a preview of neither kind',
    () =>
      document.body.insertAdjacentHTML(
        'beforeend',
        '<p class="wz-message-preview">Hello. </p>',
      ),
  ],
]

const unmark = (selector: string) =>
  found(selector).setAttribute('data-wz-preview', 'neither')

describe("G20's shortcuts step", () => {
  it.each([
    ['load', [ASK, FOOT]],
    ['roofs-chosen', [ASK, FOOT]],
    ['slip-chosen', [ASK, FOOT, HEAD]],
  ])('passes a right page in %s', async (state, others) => {
    const verdict = await judged(state)

    expect(verdict.status).toBe('pass')
    expect((verdict.measured![0] as { pairs: unknown }).pairs).toEqual(
      others.map((b) => ({ a: RAIL, b, area: 0 })),
    )
  })

  it('scrolls through the tail in 50px steps to the rail at rest', async () => {
    await runOn().result

    expect(tops).toEqual([
      1156, 1206, 1256, 1306, 1356, 1406, 1456, 1506, 1556, 1606, 1656, 1706,
    ])
  })

  it('reads the rail once it has been judged again', async () => {
    product = { ...RIGHT, judgeFrame: 4 }

    expect((await judged()).status).toBe('pass')
  })

  it('fails a shown rail over a subject, with each pair’s worst', async () => {
    product = { ...RIGHT, guards: ['.wz-key'] }

    const verdict = await judged()

    expect(verdict.status).toBe('fail')
    const failures = verdict.failures as MeasuredOverlap[]
    expect(failures.map(({ b, area }) => [b, area])).toEqual([
      [ASK, 15400],
      [FOOT, 11900],
    ])
  })

  it('keeps a side missing at a later stop only', async () => {
    document.body.innerHTML = pageOf('load')
    let readings = 0

    const { result } = run('load', (pair) => {
      readings += 1
      // Two pairs a stop, so the third reading is the second stop's first.
      return readings === 3
        ? { ...measure(pair), missing: ['b'] }
        : measure(pair)
    })

    expect((await result)[0]).toMatchObject({ b: ASK, missing: ['b'] })
  })

  it('throws when a side is not shown at a stop', async () => {
    document.body.innerHTML = pageOf('load')

    const { result } = run('load', (pair) => ({
      ...measure(pair),
      hidden: ['b'],
    }))

    await expect(result).rejects.toThrow(`G20: not shown: ${RAIL} / ${ASK}`)
  })

  it.each(CASES)(
    'throws with a %s %s in %s',
    async (change, selector, state, says) => {
      document.body.innerHTML = pageOf(state)
      CHANGES[change](found(selector))

      const { result } = run(state)

      await expect(result).rejects.toThrow(says)
    },
  )

  it.each([
    ['load', FOOT],
    ['slip-chosen', HEAD],
  ])('throws in %s when %s is of neither kind', async (state, selector) => {
    document.body.innerHTML = pageOf(state)
    unmark(selector)

    await expect(run(state).result).rejects.toThrow(WRONG_SUBJECT)
  })

  it.each(WRONG_PAGES)('measures nothing with %s', async (_case, spoil) => {
    document.body.innerHTML = pageOf('load')
    spoil()

    const { result, overlapPairs } = run()

    await expect(result).rejects.toThrow(WRONG_SUBJECT)
    expect(overlapPairs).not.toHaveBeenCalled()
  })

  it('throws when a preview holds no text', async () => {
    document.body.innerHTML = pageOf('load')
    found(FOOT).textContent = ' '

    await expect(run().result).rejects.toThrow('holds no text')
  })

  it.each<[string, Partial<Product>, string]>([
    ['is never shown', { isAway: () => true }, AT_REST],
    [
      'is aside at the end',
      { isAway: (top) => overlapsGuard(top) || scrolled > 1700 },
      AT_REST,
    ],
    ['has a tag outside the window at the end', { downLeft: 400 }, AT_REST],
    ['never comes to the tail’s end', { maxScroll: 1456 }, AT_REST],
    ['never steps aside', { isAway: () => false }, 'never seen aside'],
    [
      'steps aside only below the window',
      { isAway: (top) => top + RAIL_HEIGHT / 2 > WINDOW_HEIGHT },
      'never seen aside',
    ],
    ['takes a press while aside', { away: { opacity: '0' } }, 'takes a press'],
    [
      'is half transparent',
      { away: { opacity: '0.5', pointerEvents: 'none' } },
      'half transparent',
    ],
    [
      'never holds still',
      { isAway: (_top, frames) => frames % 2 === 0 },
      'never held still',
    ],
  ])('throws when the rail %s', async (_case, wrong, says) => {
    product = { ...RIGHT, ...wrong }

    await expect(runOn().result).rejects.toThrow(says)
  })

  it('throws with focus inside the rail', async () => {
    document.body.innerHTML = pageOf('load')
    found(UP).focus()

    await expect(run().result).rejects.toThrow('focus is inside the rail')
  })
})
