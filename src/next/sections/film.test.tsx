// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getTrade, trades, type TradeId } from '../../content/next/index.ts'
import { drawingsByTrade } from '../drawings/index.ts'
import { PickStateProvider, usePickState } from '../pick-state.tsx'
import { ExplorerSheet } from './ExplorerSheet.tsx'
import { LightboxProvider } from './Lightbox.tsx'
import { TracingFilm } from './TracingFilm.tsx'

const PARKED_X = 582
const COVERED_X = 0
// The film's whole travel is 582 of 600 units: 582px at this width.
const RAIL_WIDTH = 600
const LEAF_LEFT = 14
const LEAF_WIDTH = 100
const TAB_WIDTH = 136
const COVERED_LEFT = LEAF_LEFT + LEAF_WIDTH + 8
const PARKED_LEFT = RAIL_WIDTH - TAB_WIDTH

/** Answers the reduced-motion query; every other query stays unmatched. */
function stubReducedMotion(reduced: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: reduced && query.includes('reduced-motion'),
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

const FRAME_MS = 10

/** Animation frames the test runs itself; events carry the same clock. */
function stubFrames() {
  let now = 1000
  let nextId = 1
  const waiting = new Map<number, FrameRequestCallback>()
  vi.spyOn(Event.prototype, 'timeStamp', 'get').mockImplementation(() => now)
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    waiting.set(nextId, callback)
    return nextId++
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => waiting.delete(id))
  return {
    waiting: () => waiting.size,
    /** One frame, `ms` after the last. */
    frame(ms = FRAME_MS) {
      now += ms
      const due = [...waiting.values()]
      waiting.clear()
      due.forEach((callback) => callback(now))
    },
    advance(ms: number) {
      for (let passed = 0; passed < ms; passed += FRAME_MS) this.frame()
    },
  }
}

/** jsdom has no layout: the rail and its two ends get the widths above. */
function stubLayout() {
  const widths: [string, number][] = [
    ['wz-film-leaf', LEAF_WIDTH],
    ['wz-film-tab', TAB_WIDTH],
  ]
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
    function (this: HTMLElement) {
      return widths.find(([name]) => this.classList.contains(name))?.[1] ?? 0
    },
  )
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.classList.contains('wz-film-leaf') ? LEAF_LEFT : 0
    },
  )
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(
    function (this: Element) {
      return this.classList.contains('wz-film-rail') ? RAIL_WIDTH : 0
    },
  )
}

/** Picks a trade as the tray does. */
function TradePicker() {
  const { pick } = usePickState()
  return trades.map(({ id }) => (
    <button key={id} type="button" onClick={() => pick(id)}>
      pick {id}
    </button>
  ))
}

function Explorer() {
  return (
    <PickStateProvider>
      <LightboxProvider>
        <TradePicker />
        <ExplorerSheet />
      </LightboxProvider>
    </PickStateProvider>
  )
}

function renderExplorer() {
  return render(<Explorer />)
}

function pick(id: TradeId) {
  fireEvent.click(screen.getByRole('button', { name: `pick ${id}` }))
}

function find<T extends Element = HTMLElement>(selector: string): T {
  const element = document.querySelector<T>(`#wz-panel ${selector}`)
  if (!element) throw new Error(`No ${selector}`)
  return element
}

const tab = () => find('.wz-film-tab')
const leaf = () => find('.wz-film-leaf')
const edge = () => find('.wz-film-edge-hit')
const filmX = () => Number(find('#wz-film-clip rect').getAttribute('x'))
const statusText = () => screen.getByRole('status').textContent
const strip = () => find('.wz-drawing-note').textContent

function expectShown(view: 'problem' | 'fixed') {
  const fixed = view === 'fixed'
  expect(tab().getAttribute('aria-pressed')).toBe(String(fixed))
  expect(leaf().getAttribute('aria-pressed')).toBe(String(!fixed))
  expect(filmX()).toBe(fixed ? COVERED_X : PARKED_X)
}

beforeEach(() => {
  // jsdom has no pointer capture.
  Element.prototype.setPointerCapture = vi.fn()
  stubReducedMotion(true)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(Element.prototype, 'setPointerCapture')
})

describe("The film's two ends", () => {
  it('mirror their pressed state, names and hints', () => {
    renderExplorer()
    expectShown('problem')
    expect(leaf().getAttribute('aria-label')).toBe('The problem, shown now')
    expect(leaf().textContent).toBe('The problemshown now')
    expect(tab().getAttribute('aria-label')).toBe(
      'Fixed: pull the film over to see it fixed',
    )
    expect(tab().textContent).toBe('Fixed‹ pull across')

    fireEvent.click(tab())

    expectShown('fixed')
    expect(leaf().getAttribute('aria-label')).toBe(
      'The problem: slide the film back to see the problem',
    )
    expect(leaf().textContent).toBe('The problemslide back ›')
    expect(tab().getAttribute('aria-label')).toBe('Fixed, shown now')
    expect(tab().textContent).toBe('Fixedshown now')
  })

  it('keep their hints and the grip out of the accessibility tree', () => {
    renderExplorer()
    for (const end of [leaf(), tab()]) {
      const hint = end.querySelector('.wz-film-hint')
      expect(hint?.getAttribute('aria-hidden')).toBe('true')
    }
    expect(find('.wz-film-grip').getAttribute('aria-hidden')).toBe('true')
  })

  it('announce a change and nothing at load', () => {
    renderExplorer()
    expect(statusText()).toBe('')
    fireEvent.click(tab())
    expect(statusText()).toBe('Showing it fixed.')
    fireEvent.click(tab())
    expect(statusText()).toBe('Showing the problem.')
  })

  it('are native buttons, so Enter and Space press them', () => {
    renderExplorer()
    for (const end of [leaf(), tab()]) {
      expect(end.tagName).toBe('BUTTON')
      expect(end.getAttribute('type')).toBe('button')
      // Neither key is taken from the browser, which clicks for it.
      expect(fireEvent.keyDown(end, { key: 'Enter' })).toBe(true)
      expect(fireEvent.keyDown(end, { key: ' ' })).toBe(true)
    }
    // The click a browser makes of either key has detail 0.
    fireEvent.click(tab(), { detail: 0 })
    expectShown('fixed')
    fireEvent.click(tab(), { detail: 0 })
    expectShown('problem')
  })

  it('uncover from "The problem", which does nothing while it is shown', () => {
    renderExplorer()
    fireEvent.click(leaf())
    expectShown('problem')
    expect(statusText()).toBe('')

    fireEvent.click(tab())
    fireEvent.click(leaf())
    expectShown('problem')
    expect(statusText()).toBe('Showing the problem.')
  })

  it.each([
    ['the tab', tab],
    ['"The problem"', leaf],
  ])('cover with ArrowLeft and uncover with ArrowRight on %s', (_name, end) => {
    renderExplorer()
    // fireEvent returns false once the key's default is prevented.
    expect(fireEvent.keyDown(end(), { key: 'ArrowRight' })).toBe(true)
    expectShown('problem')
    expect(fireEvent.keyDown(end(), { key: 'ArrowLeft' })).toBe(false)
    expectShown('fixed')
    expect(fireEvent.keyDown(end(), { key: 'ArrowLeft' })).toBe(true)
    expectShown('fixed')
    expect(fireEvent.keyDown(end(), { key: 'ArrowRight' })).toBe(false)
    expectShown('problem')
  })

  it('leave every other key, and the arrows with a modifier, to the browser', () => {
    renderExplorer()
    for (const key of ['ArrowUp', 'ArrowDown', 'Home', 'End', 'Escape', 'a']) {
      expect(fireEvent.keyDown(tab(), { key })).toBe(true)
    }
    for (const modifier of ['altKey', 'ctrlKey', 'metaKey']) {
      const event = { key: 'ArrowLeft', [modifier]: true }
      expect(fireEvent.keyDown(tab(), event)).toBe(true)
    }
    expectShown('problem')
  })
})

describe('The film and the sheet', () => {
  it('takes the strip note along', () => {
    renderExplorer()
    const { problemNote, fixedNote } = getTrade('paving').drawing
    expect(strip()).toBe(problemNote)
    fireEvent.click(tab())
    expect(strip()).toBe(fixedNote)
    fireEvent.click(leaf())
    expect(strip()).toBe(problemNote)
  })

  it('opens every other trade on the problem, with nothing announced', () => {
    renderExplorer()
    for (const { id } of trades.slice(1)) {
      fireEvent.click(tab())
      expectShown('fixed')
      pick(id)
      expectShown('problem')
      expect(statusText()).toBe('')
      expect(strip()).toBe(getTrade(id).drawing.problemNote)
    }
  })

  it('stays where it is when a part is lit and held', () => {
    renderExplorer()
    fireEvent.click(tab())
    const key = find('.wz-key-btn[data-part="b"]')
    fireEvent.focus(key)
    fireEvent.click(key)
    expectShown('fixed')
    // Both layers light the held part.
    expect(
      document.querySelectorAll(
        '#wz-panel :is(.wz-glow, .wz-glow-area).wz-held',
      ),
    ).toHaveLength(2)
  })
})

describe("The film's drawing", () => {
  const drawingOf = (id: TradeId) => (
    <TracingFilm TradeDrawing={drawingsByTrade[id]} />
  )

  it.each(trades.map(({ id }) => id))('repeats no id for %s', (id) => {
    const { container } = render(drawingOf(id))
    const ids = [...container.querySelectorAll('[id]')].map(({ id }) => id)
    expect(ids.length).toBeGreaterThan(0)
    expect(new Set(ids).size).toBe(ids.length)
    const references = [
      ...container.innerHTML.matchAll(/url\((?:&quot;)?#([^)&]+)/g),
    ].map((match) => match[1])
    expect(references.filter((name) => !ids.includes(name))).toEqual([])
  })

  it.each(trades.map(({ id }) => id))(
    'stacks the problem, the film, its edge and the markers for %s',
    (id) => {
      const { container } = render(drawingOf(id))
      const svg = container.querySelector('.wz-canvas svg') as SVGElement
      expect(svg.hasAttribute('data-state')).toBe(false)
      const markerCount = getTrade(id).drawing.parts.length
      const children = [...svg.children]
      expect(children.map((child) => child.tagName)).toEqual([
        'title',
        'defs',
        'defs',
        'g',
        'g',
        'g',
        ...Array(markerCount).fill('g'),
      ])
      const [base, film, filmEdge, ...markers] = children.slice(3)
      expect(base.getAttribute('data-state')).toBe('problem')
      expect(film.getAttribute('clip-path')).toBe('url(#wz-film-clip)')
      expect(film.children[0].getAttribute('class')).toBe('wz-film-paper')
      expect(film.children[1].getAttribute('data-state')).toBe('fixed')
      expect(filmEdge.getAttribute('aria-hidden')).toBe('true')
      for (const marker of markers) {
        expect(marker.classList.contains('wz-marker')).toBe(true)
      }
      // The same artwork twice, so neither layer lacks a part of the other.
      expect(film.children[1].querySelectorAll('*')).toHaveLength(
        base.querySelectorAll('*').length,
      )
    },
  )

  it("ends the problem's notes at the film", () => {
    const css = readFileSync('src/next/sections/film.css', 'utf8')
    const rule = css.slice(
      css.indexOf("g[data-state='problem'] .wz-if-problem .wz-note,"),
    )
    expect(rule.slice(0, rule.indexOf('}'))).toMatch(
      /\.wz-if-problem \.wz-note-back \{\s+clip-path: url\(#wz-film-open\);/,
    )
    render(drawingOf('paving'))
    const open = document.querySelector('#wz-film-open rect')
    const rightEdge = () =>
      Number(open?.getAttribute('x')) + Number(open?.getAttribute('width'))
    expect(rightEdge()).toBe(PARKED_X)
    fireEvent.click(document.querySelector('.wz-film-tab') as Element)
    expect(rightEdge()).toBe(COVERED_X)
  })

  it('takes the pointer along its edge only while it can be pulled', () => {
    renderExplorer()
    fireEvent.click(edge())
    expectShown('fixed')
    expect(document.querySelector('.wz-film-edge-hit')).toBeNull()
    fireEvent.click(leaf())
    expect(edge()).toBeDefined()
  })

  it('has no style attribute in the server markup and waits at the right end', () => {
    const root = document.createElement('div')
    root.innerHTML = renderToString(<Explorer />)
    expect(root.querySelector('.wz-film-tab')).not.toBeNull()
    expect(root.querySelector('[style]')).toBeNull()
    expect(root.querySelector('[data-placed]')).toBeNull()
    const css = readFileSync('src/next/sections/film.css', 'utf8')
    expect(css).toMatch(/\n\.wz-film-tab \{[^}]*\n {2}right: 0;/)
    expect(css).toMatch(
      /\n\.wz-film-tab\[data-placed\] \{\s+right: auto;\s+left: 0;/,
    )
  })
})

const POINTER = 7
const START_X = 500

function press(target: Element, x = START_X) {
  fireEvent.pointerDown(target, { pointerId: POINTER, button: 0, clientX: x })
}

function moveTo(target: Element, x: number) {
  fireEvent.pointerMove(target, { pointerId: POINTER, clientX: x })
}

/** The browser follows a mouse's release with a click, moved or not. */
function release(target: Element) {
  fireEvent.pointerUp(target, { pointerId: POINTER })
  fireEvent.click(target, { detail: 1 })
}

function drag(target: Element, distance: number) {
  press(target)
  moveTo(target, START_X + distance)
  release(target)
}

const tabTransform = () => tab().style.transform
/** The tab's place on the rail, in px. */
const tabLeft = () => Number(/^translateX\((.+)px\)$/.exec(tabTransform())?.[1])

describe('Dragging the film', () => {
  // 15% of the 582px travel is 87.3px.
  const SHORT = 87
  const FAR = 88

  beforeEach(stubLayout)

  it('places the tab beside "The problem" and at the right end', () => {
    renderExplorer()
    expect(tab().hasAttribute('data-placed')).toBe(true)
    expect(tabTransform()).toBe(`translateX(${PARKED_LEFT}px)`)
    fireEvent.click(tab())
    expect(tabTransform()).toBe(`translateX(${COVERED_LEFT}px)`)
  })

  it('counts a move under 4px as a press', () => {
    renderExplorer()
    press(tab())
    moveTo(tab(), START_X - 3)
    expect(filmX()).toBe(PARKED_X)
    expect(tab().hasAttribute('data-dragging')).toBe(false)
    release(tab())
    expectShown('fixed')
  })

  it.each([
    ['tab', tab],
    ['edge', edge],
  ])('follows the pointer from the %s and stops at both ends', (_, handle) => {
    renderExplorer()
    const target = handle()
    press(target)
    expect(Element.prototype.setPointerCapture).toHaveBeenCalledWith(POINTER)
    moveTo(target, START_X - 200)
    expect(filmX()).toBe(PARKED_X - 200)
    expect(target.hasAttribute('data-dragging')).toBe(true)
    const left =
      COVERED_LEFT +
      ((PARKED_X - 200) / PARKED_X) * (PARKED_LEFT - COVERED_LEFT)
    expect(tabLeft()).toBeCloseTo(left)
    moveTo(target, START_X - 2000)
    expect(filmX()).toBe(COVERED_X)
    moveTo(target, START_X + 2000)
    expect(filmX()).toBe(PARKED_X)
    release(target)
    expect(target.hasAttribute('data-dragging')).toBe(false)
    expectShown('problem')
  })

  it.each([
    ['tab', tab],
    ['edge', edge],
  ])(
    'from the %s, snaps back under 15 percent and flips above it',
    (_, handle) => {
      renderExplorer()
      drag(handle(), -SHORT)
      expectShown('problem')
      expect(statusText()).toBe('')
      drag(handle(), -FAR)
      expectShown('fixed')
      expect(statusText()).toBe('Showing it fixed.')
    },
  )

  it('snaps back and flips the same way when pulled off again', () => {
    renderExplorer()
    fireEvent.click(tab())
    drag(tab(), SHORT)
    expectShown('fixed')
    drag(tab(), FAR)
    expectShown('problem')
  })

  it('takes the first press after a drag that got no click', () => {
    renderExplorer()
    press(tab())
    moveTo(tab(), START_X - FAR)
    fireEvent.pointerUp(tab(), { pointerId: POINTER })
    expectShown('fixed')
    // From the keyboard there is no pointerdown to clear the drag.
    fireEvent.click(tab(), { detail: 0 })
    expectShown('problem')

    press(tab())
    moveTo(tab(), START_X - FAR)
    fireEvent.pointerUp(tab(), { pointerId: POINTER })
    press(tab())
    release(tab())
    expectShown('problem')
  })

  it('goes back when the browser takes the pointer, and takes the next press', () => {
    renderExplorer()
    press(tab())
    moveTo(tab(), START_X - 300)
    fireEvent.pointerCancel(tab(), { pointerId: POINTER })
    expectShown('problem')
    expect(tab().hasAttribute('data-dragging')).toBe(false)
    // The pointer is gone: its later moves are not the film's.
    moveTo(tab(), START_X - 300)
    expectShown('problem')
    // No pointerdown between: a cancel must not leave a click to swallow.
    fireEvent.click(tab(), { detail: 1 })
    expectShown('fixed')
  })

  it('ignores other buttons and other pointers', () => {
    renderExplorer()
    fireEvent.pointerDown(tab(), { pointerId: POINTER, button: 2 })
    moveTo(tab(), -FAR)
    expect(filmX()).toBe(PARKED_X)

    press(tab())
    fireEvent.pointerMove(tab(), { pointerId: 8, clientX: START_X - 300 })
    fireEvent.pointerUp(tab(), { pointerId: 8 })
    expect(filmX()).toBe(PARKED_X)
    moveTo(tab(), START_X - 300)
    expect(filmX()).toBe(PARKED_X - 300)
  })

  it.each([
    ['the tab', 'the tab', tab, tab],
    ['the tab', 'the edge', tab, edge],
    ['the edge', 'the edge', edge, edge],
    ['the edge', 'the tab', edge, tab],
  ])(
    'keeps a drag of %s when a second pointer uses %s',
    (_first, _second, first, second) => {
      renderExplorer()
      const dragged = first()
      const other = second()
      const stranger = { pointerId: 8 }
      press(dragged)
      moveTo(dragged, START_X - 300)

      fireEvent.pointerDown(other, { ...stranger, button: 0, clientX: 40 })
      fireEvent.pointerMove(other, { ...stranger, clientX: 400 })
      fireEvent.pointerUp(other, stranger)
      fireEvent.pointerCancel(other, stranger)
      fireEvent.lostPointerCapture(other, stranger)
      fireEvent.click(other, { detail: 1 })

      expect(Element.prototype.setPointerCapture).toHaveBeenCalledTimes(1)
      expect(filmX()).toBe(PARKED_X - 300)
      expect(statusText()).toBe('')
      expect(dragged.hasAttribute('data-dragging')).toBe(true)

      moveTo(dragged, START_X - FAR)
      release(dragged)
      expectShown('fixed')
      expect(document.querySelector('[data-dragging]')).toBeNull()
    },
  )

  it('still snaps back a short drag that a second pointer pressed into', () => {
    renderExplorer()
    press(tab())
    moveTo(tab(), START_X - SHORT)
    fireEvent.pointerDown(edge(), { pointerId: 8, button: 0, clientX: 40 })
    release(tab())
    expectShown('problem')
    expect(document.querySelector('[data-dragging]')).toBeNull()
  })

  it('goes back when the capture is lost with no release, and takes the next press', () => {
    renderExplorer()
    press(tab())
    moveTo(tab(), START_X - 300)
    fireEvent.lostPointerCapture(tab(), { pointerId: POINTER })
    expectShown('problem')
    expect(tab().hasAttribute('data-dragging')).toBe(false)

    fireEvent.pointerDown(tab(), { pointerId: 8, button: 0, clientX: START_X })
    fireEvent.pointerUp(tab(), { pointerId: 8 })
    fireEvent.click(tab(), { detail: 1 })
    expectShown('fixed')
  })

  it('lets the same pointer start again', () => {
    renderExplorer()
    press(tab())
    moveTo(tab(), START_X - 300)
    drag(tab(), -FAR)
    expectShown('fixed')
  })

  it('drops the drag of an edge that left the page', () => {
    renderExplorer()
    press(edge())
    moveTo(edge(), START_X - 20)
    fireEvent.keyDown(tab(), { key: 'ArrowLeft' })
    expectShown('fixed')

    moveTo(tab(), START_X)
    expectShown('fixed')
    fireEvent.pointerDown(tab(), { pointerId: 8, button: 0, clientX: START_X })
    fireEvent.pointerUp(tab(), { pointerId: 8 })
    fireEvent.click(tab(), { detail: 1 })
    expectShown('problem')
  })

  it('places the tab again when the rail or "The problem" changes size', () => {
    const observed: Element[] = []
    let resized = () => {}
    const disconnect = vi.fn()
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          // The markers' own observer watches the svg, not the rail.
          this.callback = callback
        }
        callback: () => void
        observe(element: Element) {
          if (!element.className.toString().startsWith('wz-film')) return
          observed.push(element)
          resized = this.callback
        }
        disconnect = disconnect
      },
    )
    const { unmount } = renderExplorer()
    expect(observed).toEqual([find('.wz-film-rail'), leaf()])
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(400)
    act(() => resized())
    expect(tabTransform()).toBe(`translateX(${400 - TAB_WIDTH}px)`)
    // 44px of a 400px drawing.
    expect(edge().getAttribute('width')).toBe('66')
    unmount()
    expect(disconnect).toHaveBeenCalled()
  })
})

describe("The film's snap", () => {
  beforeEach(() => {
    stubReducedMotion(false)
    stubLayout()
  })

  it('eases out over 220ms from the press and then rests', () => {
    const frames = stubFrames()
    renderExplorer()
    fireEvent.click(tab())
    expect(tab().getAttribute('aria-pressed')).toBe('true')
    expect(filmX()).toBe(PARKED_X)
    // The frame at 100ms draws what is seen at 110ms, half the way through.
    frames.advance(100)
    expect(filmX()).toBeCloseTo(PARKED_X * 0.5 ** 3)
    frames.advance(110)
    expectShown('fixed')
    expect(tabTransform()).toBe(`translateX(${COVERED_LEFT}px)`)
    expect(frames.waiting()).toBe(0)
  })

  it('gives way to a new press halfway', () => {
    const frames = stubFrames()
    renderExplorer()
    fireEvent.click(tab())
    frames.advance(50)
    const halfway = filmX()
    fireEvent.click(leaf())
    expect(frames.waiting()).toBe(1)
    frames.frame(0)
    expect(filmX()).toBe(halfway)
    frames.advance(220)
    expectShown('problem')
  })

  it('never steps back when a short frame follows a long one', () => {
    const frames = stubFrames()
    renderExplorer()
    fireEvent.click(tab())
    const seen = [60, 5, 5, 40, 5].map((ms) => {
      frames.frame(ms)
      return filmX()
    })
    expect(seen).toEqual([...seen].sort((a, b) => b - a))
    expect(seen[0]).toBeLessThan(PARKED_X)
  })

  it('is caught by a drag, and finishes when that ends without a move', () => {
    const frames = stubFrames()
    renderExplorer()
    fireEvent.click(tab())
    frames.advance(50)
    const halfway = filmX()
    press(tab())
    expect(frames.waiting()).toBe(0)
    expect(filmX()).toBe(halfway)
    fireEvent.pointerCancel(tab(), { pointerId: POINTER })
    frames.advance(220)
    expectShown('fixed')
  })

  it('stops when the drawing goes', () => {
    const frames = stubFrames()
    renderExplorer()
    fireEvent.click(tab())
    frames.advance(50)
    expect(frames.waiting()).toBe(1)
    pick('roofs')
    expect(frames.waiting()).toBe(0)
    expectShown('problem')
  })

  it('is instant under reduced motion', () => {
    stubReducedMotion(true)
    const frames = stubFrames()
    renderExplorer()
    fireEvent.click(tab())
    expect(frames.waiting()).toBe(0)
    expectShown('fixed')
  })
})
