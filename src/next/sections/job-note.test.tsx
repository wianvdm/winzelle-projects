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

import { JobNote } from './JobNote.tsx'

const COLUMN_QUERY = '(max-width: 1099px)'

let oneColumn = false
let columnListeners: Array<() => void> = []
const scrollTo = vi.fn()

beforeEach(() => {
  oneColumn = false
  columnListeners = []
  scrollTo.mockClear()
  vi.stubGlobal('scrollTo', scrollTo)
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === COLUMN_QUERY && oneColumn
    },
    addEventListener: (_type: string, listener: () => void) =>
      columnListeners.push(listener),
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function renderNote() {
  return render(
    <JobNote>
      <div className="card" />
    </JobNote>,
  )
}

const one = <E extends Element = HTMLElement>(selector: string) => {
  const found = document.querySelector<E>(selector)
  if (!found) throw new Error(`nothing matches ${selector}`)
  return found
}
const strip = () => one('.wz-job-note .wz-fold-button')
const body = () => one('#wz-steps-body')
const step = (number: number) => one(`.wz-step[data-step="${number}"]`)
const hold = (number: number) =>
  within(step(number)).getByRole('button', { hidden: true })
const leaf = (number: number) =>
  step(number).querySelector<HTMLElement>('.wz-step-leaf')!
const flagged = (flag: string) =>
  [...document.querySelectorAll<HTMLElement>(`.wz-step[${flag}]`)].map(
    (item) => item.dataset.step,
  )
const open = () => fireEvent.click(strip())

function changeWidth(toOneColumn: boolean) {
  oneColumn = toOneColumn
  act(() => columnListeners.forEach((listener) => listener()))
}

describe('JobNote', () => {
  it('starts folded under the card, with its two lines in the strip', () => {
    renderNote()

    expect(
      [...one('.wz-contact-stack').children].map((child) => child.className),
    ).toEqual(['card', 'wz-fold wz-job-note wz-pin wz-pin-small'])
    expect(strip().parentElement?.tagName).toBe('H3')
    expect(strip().getAttribute('aria-expanded')).toBe('false')
    expect(strip().getAttribute('aria-controls')).toBe('wz-steps-body')
    expect(one('.wz-fold-title').textContent).toBe('How a job goes')
    expect(
      [...document.querySelectorAll('.wz-job-sum')].map((line) => [
        line.querySelector('.wz-job-sum-num')?.textContent,
        line.lastChild?.textContent,
      ]),
    ).toEqual([
      ['1', 'You WhatsApp us a photo'],
      ['2', 'We come and look: the visit is free'],
    ])
    expect(body().hidden).toBe(true)
  })

  it('carries the four steps, the phone number and a named sketch each', () => {
    renderNote()
    open()

    expect(screen.getByRole('button', { name: /Fold up/ })).toBeDefined()
    expect(
      [...body().querySelectorAll('h3')].map((heading) => [
        heading.querySelector('.wz-step-hold > span:last-child')?.textContent,
        heading.nextElementSibling?.textContent,
      ]),
    ).toEqual([
      [
        'You WhatsApp a photo',
        'Send a picture of the spot and your suburb, or phone 082 878 1557.',
      ],
      ['We come and look', 'The visit and the quote are free.'],
      ['Then the work', 'The written quote is signed off before we start.'],
      [
        'Then the handover',
        'The site is tidied, the rubble carted away, and we walk through it together.',
      ],
    ])
    expect(
      screen.getByRole('link', { name: '082 878 1557' }).getAttribute('href'),
    ).toBe('tel:+27828781557')
    expect(screen.getAllByRole('img').length).toBe(4)
    expect(
      [...body().querySelectorAll('figcaption')].map(
        (caption) => caption.textContent,
      ),
    ).toEqual(['Photo', 'Free visit', 'On site', 'Handed over'])
    expect(hold(1).getAttribute('aria-describedby')).toBe('wz-steps-hint')
    expect(document.querySelector('[style]')).toBeNull()
  })

  it.each(['mouse', 'pen'])(
    'makes a step hot when a %s moves over it, without holding it',
    (pointerType) => {
      renderNote()
      open()

      fireEvent.pointerMove(step(2), { pointerType })
      expect(flagged('data-hot')).toEqual(['2'])
      expect(flagged('data-held')).toEqual([])
      expect(flagged('data-passed')).toEqual(['1'])
      fireEvent.pointerOut(step(2), { pointerType })
      expect(flagged('data-hot')).toEqual([])
    },
  )

  it('stays cold when a sheet only arrives under the pointer, or for touch', () => {
    renderNote()
    open()

    fireEvent.pointerOver(step(2), { pointerType: 'mouse' })
    expect(flagged('data-hot')).toEqual([])

    fireEvent.pointerMove(step(3), { pointerType: 'touch' })
    expect(flagged('data-hot')).toEqual([])
  })

  it('makes a step hot under keyboard focus, without holding it', () => {
    renderNote()
    open()
    const button = hold(3)
    // jsdom cannot tell keyboard focus from any other.
    const matches = button.matches.bind(button)
    vi.spyOn(button, 'matches').mockImplementation(
      (selector) => selector === ':focus-visible' || matches(selector),
    )

    act(() => button.focus())
    expect(flagged('data-hot')).toEqual(['3'])
    expect(hold(3).getAttribute('aria-pressed')).toBe('false')
    act(() => button.blur())
    expect(flagged('data-hot')).toEqual([])
  })

  it('holds one step at a time from anywhere on its sheet, not the phone link', () => {
    renderNote()
    open()

    fireEvent.click(screen.getByRole('link', { name: '082 878 1557' }))
    expect(flagged('data-held')).toEqual([])

    fireEvent.click(leaf(1))
    expect(flagged('data-held')).toEqual(['1'])
    expect(hold(1).getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(hold(4))
    expect(flagged('data-held')).toEqual(['4'])
    expect(hold(1).getAttribute('aria-pressed')).toBe('false')
    expect(flagged('data-passed')).toEqual(['1', '2', '3'])

    fireEvent.click(leaf(4))
    expect(flagged('data-held')).toEqual([])
  })

  it('releases a held step on Escape before anything else hears it', () => {
    renderNote()
    open()
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    fireEvent.click(leaf(2))

    const releasing = fireEvent.keyDown(hold(2), { key: 'Escape' })
    expect(releasing).toBe(false)
    expect(flagged('data-held')).toEqual([])
    expect(outside).not.toHaveBeenCalled()
    expect(strip().getAttribute('aria-expanded')).toBe('true')

    const passed = fireEvent.keyDown(hold(2), { key: 'Escape' })
    expect(passed).toBe(true)
    expect(outside).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', outside)
  })

  it('releases the held step when the note is folded', () => {
    renderNote()
    open()
    fireEvent.click(leaf(2))

    open()
    open()
    expect(flagged('data-held')).toEqual([])
  })

  it('opens the steps after the stack on a computer and inside the note on one column', () => {
    renderNote()
    expect(body().previousElementSibling).toBe(one('.wz-contact-stack'))
    open()
    fireEvent.click(leaf(3))

    changeWidth(true)
    expect(body().parentElement).toBe(one('.wz-job-note'))
    expect(body().hidden).toBe(false)
    expect(flagged('data-held')).toEqual(['3'])
    expect(body().classList.contains('wz-fold-revealing')).toBe(false)

    changeWidth(false)
    expect(body().previousElementSibling).toBe(one('.wz-contact-stack'))
    expect(flagged('data-held')).toEqual(['3'])
  })

  // The strip sits at strip.top and the steps end at bodyBottom, both in
  // window px of a 768px window.
  function placeBoxes(stripTop: number, bodyBottom: number) {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: Element) {
        const isBody = this.id === 'wz-steps-body'
        return { top: stripTop, bottom: isBody ? bodyBottom : 0 } as DOMRect
      },
    )
  }

  it.each([
    ['just enough to show the steps', 500, 900, 900 + 16 - 768],
    ['no further than the strip under the bar', 200, 1500, 200 - 86],
  ])('scrolls %s on opening', (_name, stripTop, bodyBottom, top) => {
    renderNote()
    placeBoxes(stripTop, bodyBottom)
    open()

    expect(scrollTo).toHaveBeenCalledWith({ top, behavior: 'smooth' })
  })

  it('never scrolls up, on folding, or on one column', () => {
    renderNote()
    placeBoxes(500, 600)
    open()
    expect(scrollTo).not.toHaveBeenCalled()

    placeBoxes(500, 900)
    open()
    expect(scrollTo).not.toHaveBeenCalled()

    changeWidth(true)
    open()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('draws the line between the stations and fills it to the held one', () => {
    renderNote()
    open()
    const run = one('.wz-steps-run')
    Object.defineProperty(run, 'offsetParent', { value: document.body })
    for (const number of [1, 2, 3, 4]) {
      Object.defineProperty(step(number), 'offsetLeft', {
        value: number * 100,
      })
      const node = step(number).querySelector('.wz-step-node')!
      Object.defineProperties(node, {
        offsetLeft: { value: 0 },
        offsetTop: { value: 0 },
        offsetWidth: { value: 28 },
        offsetHeight: { value: 28 },
      })
      Object.defineProperty(step(number), 'offsetTop', { value: 0 })
    }

    fireEvent.click(leaf(3))
    expect(run.style.getPropertyValue('--from')).toBe('114px')
    expect(run.style.getPropertyValue('--span')).toBe('300px')
    expect(run.style.getPropertyValue('--to')).toBe('200px')
  })
})

describe('job note styles', () => {
  const css = (name: string) =>
    readFileSync(resolve(process.cwd(), 'src/next', name), 'utf8')

  it('keeps the card and note over the print and opens the steps below', () => {
    expect(css('sections/closing.css')).toMatch(
      /\.wz-contact-stack \{\s+position: relative;\s+z-index: 2;\s+grid-area: 1 \/ 2 \/ 2 \/ 3;\s+align-self: start;/,
    )
    expect(css('sections/job-note.css')).toMatch(
      /\.wz-steps-body \{\s+grid-area: 2 \/ 1 \/ 3 \/ -1;\s+margin-top: 24px;/,
    )
  })

  it('makes the card links phone targets on one column', () => {
    const phone = css('sections/closing.css')
    expect(phone.slice(phone.indexOf('@media (max-width: 1099px)'))).toMatch(
      /\.wz-other a \{\s+display: inline-flex;\s+align-items: center;\s+min-height: 44px;/,
    )
  })

  it('stills the sheets under reduced motion', () => {
    expect(css('sections/job-note.css')).toMatch(
      /prefers-reduced-motion: reduce\) \{\s+\.wz-step-leaf,\s+\.wz-step-leaf::after \{\s+transition: none;/,
    )
  })
})
