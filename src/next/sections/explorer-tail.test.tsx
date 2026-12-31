// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { photosBelowTag } from '../../content/next/explorer-tail.ts'
import { trades, type TradeId } from '../../content/next/trades.ts'
import { HomeBoard } from '../NextPage.tsx'
import {
  PickStateProvider,
  usePickState,
  type PickState,
} from '../pick-state.tsx'
import { ExplorerSheet, ONE_COLUMN_QUERY } from './ExplorerSheet.tsx'
import { LightboxProvider } from './Lightbox.tsx'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const ENDING = " I'll send a photo. My suburb is: "

let matching = new Set<string>()
const mediaListeners = new Set<() => void>()
const frames = new Map<number, FrameRequestCallback>()
let nextFrame = 1
const scrollBy = vi.fn()
let store: PickState

beforeEach(() => {
  matching = new Set()
  frames.clear()
  scrollBy.mockClear()
  vi.stubGlobal('scrollBy', scrollBy)
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return matching.has(query)
    },
    addEventListener: (_: string, listener: () => void) =>
      mediaListeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      mediaListeners.delete(listener),
  }))
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(nextFrame, callback)
    return nextFrame++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  mediaListeners.clear()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function StoreProbe() {
  const state = usePickState()
  useEffect(() => {
    store = state
  })
  return null
}

function renderSheet() {
  return render(
    <PickStateProvider>
      <StoreProbe />
      <LightboxProvider>
        <ExplorerSheet />
      </LightboxProvider>
    </PickStateProvider>,
  )
}

function renderPage() {
  return render(
    <PickStateProvider>
      <StoreProbe />
      <HomeBoard />
    </PickStateProvider>,
  )
}

const onPhone = () => matching.add(ONE_COLUMN_QUERY)

function crossToPhone() {
  onPhone()
  act(() => mediaListeners.forEach((listener) => listener()))
}

const find = (selector: string) => document.querySelector<HTMLElement>(selector)

function one(selector: string): HTMLElement {
  const found = find(selector)
  if (!found) throw new Error(`nothing matches ${selector}`)
  return found
}

const all = (selector: string) => [...document.querySelectorAll(selector)]
const pick = (id: TradeId) => act(() => store.pick(id))
const chooseSlip = (id: Parameters<PickState['pickSymptom']>[0]) =>
  act(() => store.pickSymptom(id))
const typeSuburb = (suburb: string) => act(() => store.setSuburb(suburb))
const note = () => one('.wz-panel-ask-note').textContent
const headPreview = () => find('[data-wz-preview="head"]')
const footPreview = () => one('[data-wz-preview="foot"]')
const linkMessage = () =>
  new URL(one('#wz-panel-wa').getAttribute('href') ?? '').searchParams.get(
    'text',
  )
const upTag = () => one('.wz-rail-up')
const downTag = () => find('.wz-rail-down')

const SLIPS = [
  ['water', 'Water coming in'],
  ['crack', 'Wall cracked'],
  ['paving', 'Paving sunk'],
  ['paint', 'Paint peeling'],
  ['other', 'Something else'],
] as const

describe('Helper note on a computer', () => {
  const about = (subject: string, ending: string) =>
    `Opens WhatsApp with a message about ${subject}${ending}`
  const ASKS = '. Add your suburb and a photo.'
  const HAS = '. Your suburb is already in it. Add a photo.'

  it('names the trade, and says so once a suburb is in the message', () => {
    renderSheet()
    pick('roofs')
    expect(note()).toBe(about('a roof', ASKS))

    typeSuburb('   ')
    expect(note()).toBe(about('a roof', ASKS))

    typeSuburb('Walmer')
    expect(note()).toBe(about('a roof', HAS))
  })

  it.each(SLIPS)(
    'quotes the %s slip without its question mark',
    (id, words) => {
      renderSheet()
      chooseSlip(id)
      expect(note()).toBe(about(`“${words}”`, ASKS))

      typeSuburb('Walmer')
      expect(note()).toBe(about(`“${words}”`, HAS))
    },
  )

  it('speaks in the body voice', () => {
    renderSheet()

    expect(one('.wz-panel-ask-note').className).toBe('wz-panel-ask-note')
    expect(readFileSync('src/next/sections/trades.css', 'utf8')).toMatch(
      /\.wz-panel-ask-note \{[^}]*font-family: var\(--font-wz-serif\);[^}]*font-weight: 400;[^}]*letter-spacing: normal;/,
    )
  })
})

describe('The sheet at each width', () => {
  it('keeps the WhatsApp action in the head on a computer, with no tail extras', () => {
    renderSheet()
    chooseSlip('water')

    expect(all('#wz-panel-wa')).toHaveLength(1)
    expect(all('.wz-panel-head .wz-panel-ask #wz-panel-wa')).toHaveLength(1)
    expect(
      [...one('.wz-tail').children].map((child) => child.className),
    ).toEqual(['wz-key', 'wz-panel-foot wz-foot-with-note'])
    expect(all('.wz-message-preview, .wz-rail-tags')).toEqual([])
  })

  it('moves the action after the site note on a phone', () => {
    onPhone()
    renderSheet()
    pick('roofs')

    expect(
      [...one('.wz-tail').children].map((child) => child.className),
    ).toEqual([
      'wz-key',
      'wz-panel-foot wz-foot-with-note',
      'wz-panel-ask',
      'wz-rail-tags',
    ])
    expect(one('.wz-panel-foot').lastElementChild?.className).toContain(
      'wz-site-note',
    )
    expect(all('#wz-panel-wa')).toHaveLength(1)
    expect(all('.wz-panel-ask')).toHaveLength(1)
    expect(find('.wz-panel-ask-note')).toBeNull()
    expect([...one('.wz-panel-ask').children]).toEqual([
      one('#wz-panel-wa'),
      footPreview(),
    ])
  })

  it('keeps the site note open and in place across 1100px', () => {
    renderSheet()
    pick('roofs')
    fireEvent.click(one('.wz-site-note .wz-fold-button'))
    const siteNote = one('.wz-site-note')
    const key = one('.wz-key')

    crossToPhone()

    expect(one('.wz-site-note')).toBe(siteNote)
    expect(one('.wz-key')).toBe(key)
    expect(
      one('.wz-site-note .wz-fold-button').getAttribute('aria-expanded'),
    ).toBe('true')
    expect(all('#wz-panel-wa')).toHaveLength(1)
  })
})

describe('Message previews on a phone', () => {
  it.each(trades.map((trade) => trade.id))(
    'show the %s link message under the button',
    (id) => {
      onPhone()
      renderSheet()
      pick(id)
      expect(footPreview().textContent).toBe(linkMessage())

      typeSuburb('Walmer')
      expect(footPreview().textContent).toBe(linkMessage())
      expect(linkMessage()).toContain(`${ENDING}Walmer`)
    },
  )

  it.each(SLIPS)('show the %s slip message in both places', (id) => {
    onPhone()
    renderSheet()
    chooseSlip(id)

    expect(footPreview().textContent).toBe(linkMessage())
    expect(headPreview()?.textContent).toBe(linkMessage())
  })

  it('show the head line only while a slip is chosen, outside the live region', () => {
    onPhone()
    renderSheet()
    pick('damp')
    expect(headPreview()).toBeNull()

    chooseSlip('water')
    expect(headPreview()?.previousElementSibling).toBe(
      one('.wz-panel-head [aria-live="polite"]'),
    )

    chooseSlip('water')
    expect(headPreview()).toBeNull()
  })

  it('keep markup typed as a suburb as text', () => {
    onPhone()
    renderSheet()
    typeSuburb('<b>Walmer</b>')

    expect(footPreview().textContent).toContain('<b>Walmer</b>')
    expect(footPreview().children).toHaveLength(0)
  })
})

const PHOTO_TAGS: [TradeId, string | null][] = [
  ['paving', '2 photos'],
  ['walls', null],
  ['roofs', '3 photos'],
  ['damp', '5 photos'],
  ['cracks', null],
  ['painting', '3 photos'],
  ['kitchens', '3 photos'],
  ['plumbing', '2 photos'],
  ['pools', null],
  ['other', null],
]

describe('Shortcut tags', () => {
  it('are a named group whose tags are never filters', () => {
    onPhone()
    renderSheet()

    const rail = one('.wz-rail-tags')
    expect(rail.getAttribute('role')).toBe('group')
    expect(rail.getAttribute('aria-label')).toBe('Shortcuts from this trade')
    expect(upTag().getAttribute('type')).toBe('button')
    expect(upTag().textContent).toBe('All 10 trades\u00a0↑')
    expect(downTag()?.getAttribute('href')).toBe('#wz-work')
    expect(
      all('.wz-rail-tags [aria-pressed], .wz-rail-tags [data-kind]'),
    ).toEqual([])
    expect(all('.wz-rail-tags .wz-tag-hole')).toEqual([])
    expect(
      all('.wz-rail-tags [aria-hidden="true"]').map((part) => part.textContent),
    ).toEqual(['', '↑', '', '↓'])
  })

  it.each(PHOTO_TAGS)('count the photos of %s: %s', (id, count) => {
    onPhone()
    renderSheet()
    pick(id)

    const text = downTag()?.textContent ?? null
    expect(text).toBe(count && `${count} of this below\u00a0↓`)
  })

  it('counts a single photo in the singular', () => {
    expect(photosBelowTag(1)).toBe('1 photo of this below')
  })
})

function placeBoxes(boxOf: (element: Element) => Partial<DOMRect>) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      return { top: 0, bottom: 0, height: 0, ...boxOf(this) } as DOMRect
    },
  )
}

describe('Following a shortcut tag', () => {
  const stubTop = (selector: string) =>
    placeBoxes((element) => (element.matches(selector) ? { top: 500 } : {}))

  it.each([
    ['smooth', false],
    ['auto', true],
  ])('goes up to the shown tile, %s', (behavior, reduced) => {
    onPhone()
    if (reduced) matching.add(REDUCED_MOTION_QUERY)
    renderPage()
    pick('roofs')
    stubTop('.wz-tray')
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    fireEvent.click(upTag())

    expect(scrollBy).toHaveBeenLastCalledWith({ top: 424, behavior })
    expect(document.activeElement).toBe(one('.wz-tile[data-wz-shown]'))
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
  })

  it.each([
    ['smooth', false],
    ['auto', true],
  ])('goes down to the filtered prints, %s', (behavior, reduced) => {
    onPhone()
    if (reduced) matching.add(REDUCED_MOTION_QUERY)
    renderPage()
    stubTop('#wz-work')
    const focus = vi.spyOn(HTMLElement.prototype, 'focus')

    const followed = fireEvent.click(downTag() as HTMLElement)

    expect(followed).toBe(false)
    expect(store.workTradeId).toBe('paving')
    expect(store.pickedTradeId).toBeNull()
    expect(
      one('#wz-work .wz-tag[data-kind="paving"]').getAttribute('aria-pressed'),
    ).toBe('true')
    expect(scrollBy).toHaveBeenLastCalledWith({ top: 424, behavior })
    const prints = one('#wz-prints')
    expect(prints.getAttribute('tabindex')).toBe('-1')
    expect(document.activeElement).toBe(prints)
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true })
  })
})

const RAIL_BOX = { top: 700, bottom: 744, height: 44 }
const GUARDED = [
  '.wz-key-btn',
  '.wz-involves-label',
  '.wz-involves',
  '.wz-panel-print figcaption',
  '.wz-site-note',
  '.wz-panel-ask',
  '[data-wz-preview="foot"]',
]

describe('The rail steps aside', () => {
  let covering = ''
  let coverBox = { top: 0, bottom: 0, height: 0 }

  beforeEach(() => {
    onPhone()
    covering = ''
    coverBox = { top: 720, bottom: 760, height: 40 }
    placeBoxes((element) => {
      if (element.matches('.wz-rail-tags')) return RAIL_BOX
      return covering && element.matches(covering) ? coverBox : {}
    })
  })

  const runFrames = () =>
    act(() => {
      const due = [...frames.values()]
      frames.clear()
      due.forEach((frame) => frame(0))
    })
  const scrollPage = () => {
    fireEvent.scroll(window)
    runFrames()
  }
  const isAway = () => one('.wz-rail-tags').classList.contains('wz-away')

  it.each(GUARDED)('while %s shares its band, and comes back', (selector) => {
    renderSheet()
    pick('roofs')
    expect(one(selector)).toBeDefined()

    covering = selector
    scrollPage()
    expect(isAway()).toBe(true)

    coverBox = { top: 744, bottom: 784, height: 40 }
    scrollPage()
    expect(isAway()).toBe(false)
  })

  it('ignores a box with no height', () => {
    renderSheet()
    covering = '.wz-involves'
    coverBox = { top: 720, bottom: 720, height: 0 }

    scrollPage()

    expect(isAway()).toBe(false)
  })

  it('measures again after a resize, a page resize and a store change', () => {
    let pageResized = () => {}
    vi.stubGlobal(
      'ResizeObserver',
      class {
        callback: () => void
        constructor(callback: () => void) {
          this.callback = callback
        }
        observe(element: Element) {
          if (element === document.body) pageResized = this.callback
        }
        disconnect() {}
      },
    )
    renderSheet()
    runFrames()
    const triggers = [
      () => fireEvent.resize(window),
      () => act(() => pageResized()),
      () => typeSuburb('Walmer'),
    ]

    for (const trigger of triggers) {
      covering = ''
      scrollPage()
      covering = '.wz-involves'
      trigger()
      runFrames()
      expect(isAway()).toBe(true)
    }
  })

  it('books one frame at a time and drops it on unmount', () => {
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect = disconnect
      },
    )
    const view = renderSheet()
    runFrames()
    const resting = frames.size

    fireEvent.scroll(window)
    fireEvent.scroll(window)
    fireEvent.resize(window)
    expect(frames.size).toBe(resting + 1)

    view.unmount()
    expect(frames.size).toBe(resting)
    expect(disconnect).toHaveBeenCalled()
    fireEvent.scroll(window)
    fireEvent.resize(window)
    expect(frames.size).toBe(resting)
  })

  it('stays visible and pressable while focus is within', () => {
    const css = readFileSync('src/next/sections/explorer-tail.css', 'utf8')

    expect(css).toMatch(
      /\.wz-rail-tags\.wz-away:not\(:focus-within\) \{\s+opacity: 0;/,
    )
    expect(css).toMatch(
      /\.wz-rail-tags\.wz-away:not\(:focus-within\) > \* \{\s+pointer-events: none;/,
    )
    expect(css).toMatch(
      /\.wz-rail-tags > \*,\s+\.wz-rail-tags:focus-within \{\s+pointer-events: auto;/,
    )
    expect(css).toMatch(/\.wz-rail-tags \{[^}]*pointer-events: none;/)
  })
})
