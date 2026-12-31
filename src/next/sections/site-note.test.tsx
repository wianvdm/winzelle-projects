// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { siteNoteLabels, siteNotes } from '../../content/next/site-notes.ts'
import type { TradeId } from '../../content/next/trades.ts'
import { PickStateProvider, usePickState } from '../pick-state.tsx'
import { ExplorerSheet } from './ExplorerSheet.tsx'
import { LightboxProvider } from './Lightbox.tsx'

const COLUMN_QUERY = '(max-width: 1099px)'
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const TRADE_IDS: TradeId[] = [
  'paving',
  'walls',
  'roofs',
  'damp',
  'cracks',
  'painting',
  'kitchens',
  'plumbing',
  'pools',
  'other',
]

let matching: string[] = []
const scrollTo = vi.fn()

beforeEach(() => {
  matching = []
  scrollTo.mockClear()
  vi.stubGlobal('scrollTo', scrollTo)
  vi.stubGlobal('scrollBy', vi.fn())
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: matching.includes(query),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  cleanup()
  document.querySelector('dialog')?.remove()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function Picker() {
  const { pick } = usePickState()
  return TRADE_IDS.map((id) => (
    <button key={id} type="button" data-pick={id} onClick={() => pick(id)} />
  ))
}

function renderSheet(tradeId: TradeId) {
  const view = render(
    <PickStateProvider>
      <Picker />
      <LightboxProvider>
        <ExplorerSheet />
      </LightboxProvider>
    </PickStateProvider>,
  )
  pick(tradeId)
  return view
}

const one = <E extends Element = HTMLElement>(selector: string) => {
  const found = document.querySelector<E>(selector)
  if (!found) throw new Error(`nothing matches ${selector}`)
  return found
}
const pick = (id: TradeId) => fireEvent.click(one(`[data-pick="${id}"]`))
const note = () => document.querySelector('.wz-site-note')
const strip = () => one('.wz-site-note .wz-fold-button')
const body = () => one('#wz-site-body')
const partButton = (letter: string) =>
  one(`.wz-note-part[data-part="${letter}"]`)
const keyButton = (letter: string) => one(`.wz-key-btn[data-part="${letter}"]`)
const isOpen = () => strip().getAttribute('aria-expanded') === 'true'
const press = (element: Element) => fireEvent.click(element)
const pressEscape = (target: Element = document.body) =>
  fireEvent.keyDown(target, { key: 'Escape' })
const focus = (element: HTMLElement) => act(() => element.focus())

function placeBoxes(boxOf: (element: Element) => DOMRect) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      return boxOf(this)
    },
  )
}

describe('SiteNote', () => {
  it('hangs from the sheet for Roofs, Damp and Painting only', () => {
    renderSheet('paving')

    const withNote = TRADE_IDS.filter((id) => {
      pick(id)
      const foot = one('.wz-panel-foot')
      expect(foot.classList.contains('wz-foot-with-note')).toBe(note() !== null)
      return note() !== null
    })
    expect(withNote).toEqual(['roofs', 'damp', 'painting'])
  })

  it.each(['roofs', 'damp', 'painting'] as const)(
    'carries the %s texts, folded at first',
    (id) => {
      renderSheet(id)
      const copy = siteNotes[id]!

      expect(note()?.className).toBe('wz-fold wz-site-note wz-pin')
      expect(strip().parentElement?.tagName).toBe('H4')
      expect(strip().getAttribute('aria-controls')).toBe('wz-site-body')
      expect(isOpen()).toBe(false)
      expect(body().hidden).toBe(true)
      expect(one('.wz-site-note .wz-fold-title').textContent).toBe(
        siteNoteLabels.title,
      )
      expect(
        [...document.querySelectorAll('.wz-condition')].map(
          (condition) => condition.textContent,
        ),
      ).toEqual(copy.conditions.map((condition) => condition.name))
      expect(document.querySelectorAll('.wz-condition .wz-glyph').length).toBe(
        copy.conditions.length,
      )

      press(strip())
      expect(body().hidden).toBe(false)
      expect(
        [...body().querySelectorAll('h5')].map((heading) => [
          heading.textContent,
          heading.nextElementSibling?.textContent,
        ]),
      ).toEqual([
        [siteNoteLabels.why, copy.why],
        [siteNoteLabels.what, copy.what],
      ])
      const parts = within(
        screen.getByRole('list', { name: siteNoteLabels.parts }),
      )
      expect(
        parts
          .getAllByRole('button')
          .map((button) => [button.dataset.part, button.textContent]),
      ).toEqual(copy.parts.map(({ key, name }) => [key, key + name]))
      expect(document.querySelector('[style]')).toBeNull()
    },
  )

  it('keeps one open state across the trades, also past one without a note', () => {
    renderSheet('roofs')
    press(strip())

    pick('damp')
    expect(isOpen()).toBe(true)
    pick('paving')
    expect(note()).toBeNull()
    pick('painting')
    expect(isOpen()).toBe(true)
    expect(body().classList.contains('wz-fold-revealing')).toBe(false)

    press(strip())
    pick('roofs')
    expect(isOpen()).toBe(false)
  })

  it('is folded again after a reload', () => {
    const view = renderSheet('roofs')
    press(strip())
    view.unmount()

    renderSheet('roofs')
    expect(isOpen()).toBe(false)
  })
})

describe('part buttons', () => {
  it('hold the part and mirror its key button, both ways', () => {
    renderSheet('roofs')
    press(strip())

    press(partButton('c'))
    expect(partButton('c').getAttribute('aria-pressed')).toBe('true')
    expect(keyButton('c').getAttribute('aria-pressed')).toBe('true')
    expect(isOpen()).toBe(true)

    press(keyButton('a'))
    expect(partButton('a').getAttribute('aria-pressed')).toBe('true')
    expect(partButton('c').getAttribute('aria-pressed')).toBe('false')

    press(partButton('a'))
    expect(keyButton('a').getAttribute('aria-pressed')).toBe('false')
  })

  it('light the part under a moving mouse and under focus', () => {
    renderSheet('roofs')
    press(strip())
    const lit = () =>
      [...document.querySelectorAll<HTMLElement>('.wz-hot[data-part]')]
        .filter((element) => element.matches('.wz-note-part, .wz-key-btn'))
        .map((element) => element.dataset.part)

    fireEvent.pointerOver(partButton('a'), { pointerType: 'mouse' })
    fireEvent.pointerMove(partButton('a'), { pointerType: 'touch' })
    expect(lit()).toEqual([])
    fireEvent.pointerMove(partButton('a'), { pointerType: 'mouse' })
    expect(lit()).toEqual(['a', 'a'])
    fireEvent.pointerOut(partButton('a'), { pointerType: 'mouse' })
    expect(lit()).toEqual([])

    focus(partButton('c'))
    expect(lit()).toEqual(['c', 'c'])
    act(() => partButton('c').blur())
    expect(lit()).toEqual([])
  })

  it('leave only the held state after a touch', () => {
    renderSheet('roofs')
    press(strip())
    focus(partButton('a'))

    fireEvent(
      partButton('a'),
      Object.assign(new MouseEvent('click', { bubbles: true }), {
        pointerType: 'touch',
      }),
    )
    expect(partButton('a').getAttribute('aria-pressed')).toBe('true')
    expect(partButton('a').classList.contains('wz-hot')).toBe(false)
  })

  it.each([
    ['above the window', -40, 300, 'smooth', []],
    ['below the window', 500, 900, 'smooth', []],
    ['above it, at once', -40, 300, 'auto', [REDUCED_MOTION_QUERY]],
  ])(
    'bring the drawing into view when it is cut off %s',
    (_name, top, bottom, behavior, queries) => {
      matching = queries
      renderSheet('roofs')
      press(strip())
      vi.stubGlobal('scrollY', 1000)
      placeBoxes(() => ({ top, bottom }) as DOMRect)

      press(partButton('a'))
      expect(scrollTo).toHaveBeenLastCalledWith({
        top: 1000 + top - 12,
        behavior,
      })
      // Releasing shows the drawing as well.
      press(partButton('a'))
      expect(scrollTo).toHaveBeenCalledTimes(2)
    },
  )

  it('leave the page still while the whole drawing shows', () => {
    renderSheet('roofs')
    press(strip())
    placeBoxes(() => ({ top: 0, bottom: window.innerHeight }) as DOMRect)

    press(partButton('a'))
    expect(scrollTo).not.toHaveBeenCalled()
  })
})

describe('folding the hanging note', () => {
  it.each(['part', 'key'])(
    'releases the held part first when Escape comes from a %s button',
    (from) => {
      renderSheet('damp')
      press(strip())
      press(partButton('b'))
      const button = from === 'part' ? partButton('a') : keyButton('a')
      focus(button)

      expect(pressEscape(button)).toBe(false)
      expect(partButton('b').getAttribute('aria-pressed')).toBe('false')
      expect(isOpen()).toBe(true)

      pressEscape(button)
      expect(isOpen()).toBe(false)
      expect(document.activeElement).toBe(from === 'part' ? strip() : button)
    },
  )

  it('gives focus back to the strip from the page itself', () => {
    renderSheet('roofs')
    press(strip())
    expect(document.activeElement).toBe(document.body)

    pressEscape()
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(strip())
  })

  it('leaves Escape to an open dialog', () => {
    renderSheet('roofs')
    press(strip())
    const dialog = document.createElement('dialog')
    dialog.setAttribute('open', '')
    document.body.append(dialog)

    pressEscape()
    expect(isOpen()).toBe(true)
    dialog.remove()
    pressEscape()
    expect(isOpen()).toBe(false)
  })

  it('stays open for a click no visitor made', () => {
    renderSheet('roofs')
    press(strip())

    press(document.body)
    expect(isOpen()).toBe(true)
  })

  it('folds under a control it covers and leaves focus there', () => {
    renderSheet('roofs')
    press(strip())
    const covered = keyButton('a')
    const clear = keyButton('b')
    placeBoxes((element) =>
      element === clear
        ? new DOMRect(0, 0, 100, 40)
        : new DOMRect(0, 40, 100, 40),
    )

    focus(clear)
    expect(isOpen()).toBe(true)
    focus(covered)
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(covered)
  })
})

describe('the note in the flow of one column', () => {
  beforeEach(() => {
    matching = [COLUMN_QUERY]
  })

  it('folds on Escape from inside only', () => {
    renderSheet('roofs')
    press(strip())

    focus(keyButton('a'))
    pressEscape(keyButton('a'))
    act(() => keyButton('a').blur())
    pressEscape()
    expect(isOpen()).toBe(true)

    focus(partButton('a'))
    pressEscape(partButton('a'))
    expect(isOpen()).toBe(false)
    expect(document.activeElement).toBe(strip())
  })

  it('stays open when focus lands beside it', () => {
    renderSheet('roofs')
    press(strip())
    placeBoxes(() => new DOMRect(0, 0, 100, 40))

    focus(keyButton('a'))
    expect(isOpen()).toBe(true)
  })
})

describe('document listeners', () => {
  const HEARD = ['keydown', 'pointerdown', 'click', 'focusin']

  /** The types of the document's listeners that are not yet aborted. */
  function watchListeners() {
    const added: { type: string; signal: AbortSignal }[] = []
    const add = document.addEventListener.bind(document)
    vi.spyOn(document, 'addEventListener').mockImplementation(
      (type: string, listener: unknown, options?: unknown) => {
        const signal = (options as AddEventListenerOptions | undefined)?.signal
        if (signal) added.push({ type, signal })
        add(type, listener as EventListener, options as AddEventListenerOptions)
      },
    )
    return () =>
      added.filter(({ signal }) => !signal.aborted).map(({ type }) => type)
  }

  it('are there only while the note is open', () => {
    const listening = watchListeners()
    const view = renderSheet('roofs')
    expect(listening()).toEqual([])

    press(strip())
    expect(listening()).toEqual(HEARD)
    press(strip())
    expect(listening()).toEqual([])

    press(strip())
    pick('paving')
    expect(listening()).toEqual([])
    pick('damp')
    expect(listening()).toEqual(HEARD)
    view.unmount()
    expect(listening()).toEqual([])
  })
})

describe('site note styles', () => {
  const css = (name: string) =>
    readFileSync(resolve(process.cwd(), 'src/next/sections', name), 'utf8')

  it('hangs from the sheet on a computer and sits in the flow on one column', () => {
    const [computer, phone] = css('site-note.css').split(
      '@media (max-width: 1099px)',
    )
    expect(computer).toMatch(
      /\.wz-panel-foot \.wz-site-note \{\s+position: absolute;\s+z-index: 20;\s+top: calc\(100% - 28px\);\s+right: -10px;\s+left: 44px;/,
    )
    expect(phone).toMatch(
      /\.wz-panel-foot \.wz-site-note \{\s+position: relative;\s+z-index: auto;/,
    )
  })

  it('stops the print above the note', () => {
    expect(css('trades.css')).toMatch(
      /\.wz-foot-with-note \.wz-panel-print \{\s+margin-bottom: 0;/,
    )
  })
})
