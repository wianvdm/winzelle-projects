// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from 'vitest'

import { photoNotes, workPhotos } from '../../content/next/index.ts'
import { PickStateProvider } from '../pick-state.tsx'
import { LightboxProvider } from './Lightbox.tsx'
import { OurWork } from './OurWork.tsx'

const PHONE_KEY_QUERY = '(max-width: 520px)'
const KITCHENETTE = 'kitchenette-l'
const ROOF = 'waterproof-roof'
/** The board's width beside the label sheet. jsdom reports 0, which would
 *  let code that sizes prints to the board pass unnoticed. */
const BOARD_WIDTH_PX = 782

let windowWidth = 1280
let widthListeners: (() => void)[] = []

function matches(query: string): boolean {
  const widest = /^\(max-width: (\d+)px\)$/.exec(query)?.[1]
  return widest !== undefined && windowWidth <= Number(widest)
}

function resizeTo(width: number) {
  windowWidth = width
  act(() => widthListeners.forEach((listener) => listener()))
}

// jsdom has no modal dialogs: showing one sets the attribute as a browser does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
})

beforeEach(() => {
  windowWidth = 1280
  widthListeners = []
  vi.stubGlobal('scrollBy', vi.fn())
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return matches(query)
    },
    addEventListener: (_type: string, listener: () => void) =>
      widthListeners.push(listener),
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

function Section() {
  return (
    <PickStateProvider>
      <LightboxProvider>
        <OurWork />
      </LightboxProvider>
    </PickStateProvider>
  )
}

function find<Found extends Element = HTMLElement>(
  selector: string,
  within: ParentNode = document,
): Found {
  const found = within.querySelector<Found>(selector)
  if (!found) throw new Error(`nothing matches ${selector}`)
  return found
}

const print = (id: string) => find(`.wz-prints .wz-work-${id}`)
const film = (id: string) => find('.wz-notes-film', print(id))
const liftButton = (id: string) => find('.wz-notes-lift', print(id))
const liftAll = () => find('.wz-lift-all')
const details = (id: string) => find<HTMLDetailsElement>('details', print(id))
const keyButton = (id: string, part: string) =>
  find(`.wz-notes-key-btn[data-part="${part}"]`, print(id))
const marker = (id: string, part: string) =>
  find(`.wz-notes-marker[data-part="${part}"]`, print(id))
const pressed = (button: Element) => button.getAttribute('aria-pressed')
const lit = (id: string, state: 'hot' | 'held') =>
  [...print(id).querySelectorAll(`.wz-${state}`)].map(
    (element) => element.classList[0],
  )

/** Every element that shows a part's state: its glow, marker and key button. */
const WHOLE_PART = ['wz-notes-glow', 'wz-notes-marker', 'wz-notes-key-btn']

describe('Our notes on the prints', () => {
  it('traces the five photos with their films, tags and thirteen callouts', () => {
    render(<Section />)

    const traced = [...document.querySelectorAll('.wz-traced')]
    expect(traced).toHaveLength(5)
    expect(document.querySelectorAll('.wz-notes-key-btn')).toHaveLength(13)
    expect(document.querySelectorAll('.wz-notes-marker')).toHaveLength(13)
    const films = photoNotes.map(({ photoId }) => ({
      photoId,
      viewBox: find('.wz-notes-trace', film(photoId)).getAttribute('viewBox'),
      tag: find('.wz-notes-tag', film(photoId)).dataset.side,
      text: find('.wz-notes-tag', film(photoId)).textContent,
    }))
    expect(films).toEqual(
      [
        [ROOF, '0 0 320 180', 'right'],
        [KITCHENETTE, '0 0 320 240', 'right'],
        ['wall-facebrick', '0 0 320 213', 'right'],
        ['paving-forecourt', '0 0 320 180', 'top-right'],
        ['roof-verge-paint', '0 0 320 200', 'left'],
      ].map(([photoId, viewBox, tag]) => ({
        photoId,
        viewBox,
        tag,
        text: 'Our notes',
      })),
    )
  })

  it('draws the ticks, leaders, dots and markers where they were traced', () => {
    render(<Section />)
    const attributes = (selector: string, name: string) =>
      [...film(ROOF).querySelectorAll(selector)].map((element) =>
        element.getAttribute(name),
      )

    expect(attributes('.wz-notes-tick', 'd')).toEqual([
      'M6 15V6h9 M314 15V6h-9 M6 165v9h9 M314 165v9h-9',
    ])
    const leaders = ['M116 128 L155 96', 'M96 20 L82 48', 'M286 52 L252 82']
    expect(attributes('.wz-notes-glow path', 'd')).toEqual(leaders)
    expect(attributes('.wz-notes-casing', 'd')).toEqual(leaders)
    expect(attributes('.wz-notes-leader', 'd')).toEqual(leaders)
    expect(attributes('.wz-notes-dot', 'cx')).toEqual(['155', '82', '252'])
    expect(attributes('.wz-notes-dot', 'cy')).toEqual(['96', '48', '82'])
    expect(attributes('.wz-notes-dot', 'r')).toEqual(['2.8', '2.8', '2.8'])
    expect(attributes('.wz-notes-marker', 'transform')).toEqual([
      'translate(116 128)',
      'translate(96 20)',
      'translate(286 52)',
    ])
    expect(attributes('.wz-notes-disc', 'r')).toEqual(['11', '11', '11'])
  })

  it('names every callout in the key, with the letter kept from the name', () => {
    render(<Section />)
    const key = find('ol', print(KITCHENETTE))
    expect(key.getAttribute('aria-label')).toBe('Callouts on the photo')
    expect([...key.querySelectorAll('li')].map((li) => li.textContent)).toEqual(
      [
        'aTimber counter: L-shaped top returning as a peninsula.',
        'bCupboards & drawers: white units with black handles on metal feet.',
        'cSink & mixer: stainless sink with black tap on the back run.',
      ],
    )
    for (const letter of key.querySelectorAll('.wz-notes-key-letter')) {
      expect(letter.getAttribute('aria-hidden')).toBe('true')
    }
  })

  it('orders a traced print as frame, bar, key and caption', () => {
    render(<Section />)
    const names = (element: Element) =>
      [...element.children].map((child) => child.className || child.localName)
    expect(names(print(ROOF))).toEqual([
      'wz-print-frame',
      'wz-notes-bar',
      'wz-notes-details',
      'wz-voice',
    ])
    expect(names(find('.wz-print-frame', print(ROOF)))).toEqual([
      'wz-print-open',
      'wz-notes-film',
    ])
    expect(names(print('ceiling-fan'))).toEqual(['wz-print-open', 'wz-voice'])
  })

  it('keeps the film and its markers from the keyboard and screen readers', () => {
    render(<Section />)
    for (const { photoId } of photoNotes) {
      expect(film(photoId).getAttribute('aria-hidden')).toBe('true')
      expect(
        film(photoId).querySelector('a, button, input, [tabindex], [role]'),
      ).toBeNull()
    }
  })
})

describe('Holding a part', () => {
  it('mirrors the held part in aria-pressed, one part at a time', () => {
    render(<Section />)
    fireEvent.click(keyButton(KITCHENETTE, 'a'))
    expect(pressed(keyButton(KITCHENETTE, 'a'))).toBe('true')
    expect(lit(KITCHENETTE, 'held')).toEqual(WHOLE_PART)

    fireEvent.click(keyButton(KITCHENETTE, 'b'))
    expect(pressed(keyButton(KITCHENETTE, 'a'))).toBe('false')
    expect(pressed(keyButton(KITCHENETTE, 'b'))).toBe('true')

    fireEvent.click(keyButton(KITCHENETTE, 'b'))
    expect(pressed(keyButton(KITCHENETTE, 'b'))).toBe('false')
    expect(lit(KITCHENETTE, 'held')).toEqual([])
  })

  it('holds a part on its own print only', () => {
    render(<Section />)
    fireEvent.click(keyButton(KITCHENETTE, 'a'))
    expect(lit(ROOF, 'held')).toEqual([])
  })

  it('releases a held part on Escape and keeps that press to itself', () => {
    render(<Section />)
    const button = keyButton(KITCHENETTE, 'a')
    fireEvent.click(button)

    // fireEvent returns false when a handler called preventDefault, which is
    // what stops an open site note from folding on the same press.
    expect(fireEvent.keyDown(button, { key: 'Escape' })).toBe(false)
    expect(pressed(button)).toBe('false')
    expect(lit(KITCHENETTE, 'hot')).toEqual([])
    expect(fireEvent.keyDown(button, { key: 'Escape' })).toBe(true)
  })

  it('leaves a held part alone on any other key', () => {
    render(<Section />)
    const button = keyButton(KITCHENETTE, 'a')
    fireEvent.click(button)
    expect(fireEvent.keyDown(button, { key: 'Tab' })).toBe(true)
    expect(pressed(button)).toBe('true')
  })

  it('holds a part from its marker', () => {
    render(<Section />)
    fireEvent.click(marker(KITCHENETTE, 'c'))
    expect(pressed(keyButton(KITCHENETTE, 'c'))).toBe('true')
    fireEvent.click(marker(KITCHENETTE, 'c'))
    expect(pressed(keyButton(KITCHENETTE, 'c'))).toBe('false')
  })
})

describe('Lighting a part', () => {
  it.each([
    ['marker', marker],
    ['key button', keyButton],
  ])('lights the part under a mouse on its %s', (_name, target) => {
    render(<Section />)
    const element = target(KITCHENETTE, 'b')
    fireEvent.pointerEnter(element, { pointerType: 'mouse' })
    expect(lit(KITCHENETTE, 'hot')).toEqual(WHOLE_PART)
    fireEvent.pointerLeave(element, { pointerType: 'mouse' })
    expect(lit(KITCHENETTE, 'hot')).toEqual([])
  })

  it.each([
    ['marker', marker],
    ['key button', keyButton],
  ])('does not light a part under a touch on its %s', (_name, target) => {
    render(<Section />)
    fireEvent.pointerEnter(target(KITCHENETTE, 'b'), { pointerType: 'touch' })
    expect(lit(KITCHENETTE, 'hot')).toEqual([])
  })

  it('lights the focused key button until focus leaves it', () => {
    render(<Section />)
    act(() => keyButton(KITCHENETTE, 'b').focus())
    expect(lit(KITCHENETTE, 'hot')).toEqual(WHOLE_PART)
    act(() => keyButton(KITCHENETTE, 'b').blur())
    expect(lit(KITCHENETTE, 'hot')).toEqual([])
  })

  it('puts the light out on a press, held or let go', () => {
    render(<Section />)
    const button = keyButton(KITCHENETTE, 'b')
    fireEvent.pointerEnter(button, { pointerType: 'mouse' })
    fireEvent.click(button)
    expect(lit(KITCHENETTE, 'hot')).toEqual([])
    fireEvent.click(button)
    expect(lit(KITCHENETTE, 'hot')).toEqual([])
  })
})

describe('Lifting the notes', () => {
  it('lifts one print and lays it back', () => {
    render(<Section />)
    const button = liftButton(ROOF)
    expect(button.textContent).toBe('Lift our notes')
    expect(pressed(button)).toBe('false')
    expect(film(ROOF).dataset.lifted).toBe('false')

    fireEvent.click(button)
    expect(button.textContent).toBe('Lay our notes back')
    expect(pressed(button)).toBe('true')
    expect(film(ROOF).dataset.lifted).toBe('true')
    expect(film(KITCHENETTE).dataset.lifted).toBe('false')

    fireEvent.click(button)
    expect(button.textContent).toBe('Lift our notes')
    expect(film(ROOF).dataset.lifted).toBe('false')
  })

  it("starts the film's move from the press, both ways and on every film", () => {
    const now = 1234
    const moves: { startTime: number | null }[] = []
    const getAnimations = vi.fn(() => {
      const move = { startTime: null }
      moves.push(move)
      return [move]
    })
    Object.defineProperty(document, 'timeline', {
      configurable: true,
      value: { currentTime: now },
    })
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      configurable: true,
      value: getAnimations,
    })
    onTestFinished(() => {
      Reflect.deleteProperty(document, 'timeline')
      Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
    })
    render(<Section />)
    const filmsMovedBy = (button: HTMLElement) => {
      moves.length = 0
      getAnimations.mockClear()
      fireEvent.click(button)
      expect(moves.every((move) => move.startTime === now)).toBe(true)
      return getAnimations.mock.contexts
    }

    expect(filmsMovedBy(liftButton(ROOF))).toEqual([film(ROOF)])
    expect(filmsMovedBy(liftButton(ROOF))).toEqual([film(ROOF)])
    expect(filmsMovedBy(liftAll())).toEqual(
      photoNotes.map(({ photoId }) => film(photoId)),
    )
  })

  it('lets go of the held and the lit part, for good', () => {
    render(<Section />)
    fireEvent.click(keyButton(ROOF, 'a'))
    fireEvent.pointerEnter(keyButton(ROOF, 'b'), { pointerType: 'mouse' })
    expect(lit(ROOF, 'held')).toEqual(WHOLE_PART)
    expect(lit(ROOF, 'hot')).toEqual(WHOLE_PART)

    fireEvent.click(liftButton(ROOF))
    expect([...lit(ROOF, 'held'), ...lit(ROOF, 'hot')]).toEqual([])
    fireEvent.click(liftButton(ROOF))
    expect([...lit(ROOF, 'held'), ...lit(ROOF, 'hot')]).toEqual([])
  })

  it('lays the notes back before it holds a part pressed on a lifted print', () => {
    render(<Section />)
    fireEvent.click(liftButton(ROOF))
    fireEvent.click(keyButton(ROOF, 'b'))
    expect(film(ROOF).dataset.lifted).toBe('false')
    expect(pressed(liftButton(ROOF))).toBe('false')
    expect(pressed(keyButton(ROOF, 'b'))).toBe('true')
  })

  it('lifts every print, unless all are lifted already', () => {
    render(<Section />)
    const lifted = () =>
      photoNotes.map(({ photoId }) => film(photoId).dataset.lifted)
    expect(liftAll().textContent).toBe('Lift all our notes')
    expect(pressed(liftAll())).toBe('false')
    fireEvent.click(keyButton(KITCHENETTE, 'a'))

    // One lifted print of five: the press lifts the other four.
    fireEvent.click(liftButton(ROOF))
    fireEvent.click(liftAll())
    expect(lifted()).toEqual(Array(5).fill('true'))
    expect(liftAll().textContent).toBe('Lay all our notes back')
    expect(pressed(liftAll())).toBe('true')
    expect(lit(KITCHENETTE, 'held')).toEqual([])

    fireEvent.click(liftAll())
    expect(lifted()).toEqual(Array(5).fill('false'))
    expect(liftAll().textContent).toBe('Lift all our notes')
  })

  it('follows the prints: lifting the fifth presses lift-all, laying one back does not hold it', () => {
    render(<Section />)
    for (const { photoId } of photoNotes) fireEvent.click(liftButton(photoId))
    expect(pressed(liftAll())).toBe('true')
    fireEvent.click(liftButton(ROOF))
    expect(pressed(liftAll())).toBe('false')
  })

  it('stands on the label sheet after the status line, with its note', () => {
    render(<Section />)
    const row = find('.wz-work-status + .wz-lift-all-row')
    expect(find('p', row).textContent).toBe(
      'Five prints carry our notes on what was done.',
    )
  })
})

describe('The key under a print', () => {
  const summary = () => find('summary', print(ROOF))
  const css = readFileSync('src/next/sections/notes.css', 'utf8')
  const phoneStart = css.indexOf(`@media ${PHONE_KEY_QUERY}`)

  it('is closed by default at 520px and says how many callouts it holds', () => {
    windowWidth = 520
    render(<Section />)
    expect(details(ROOF).open).toBe(false)
    expect(summary().textContent).toBe('What we did (3)')
    expect(find('summary', print('wall-facebrick')).textContent).toBe(
      'What we did (2)',
    )
  })

  it.each([521, 1099, 1280])('is open at %ipx', (width) => {
    windowWidth = width
    render(<Section />)
    for (const { photoId } of photoNotes) {
      expect(details(photoId).open).toBe(true)
    }
  })

  it('shows its summary at 520px and less only', () => {
    expect(phoneStart).toBeGreaterThan(0)
    expect(css.slice(0, phoneStart)).toMatch(
      /\n\.wz-notes-summary \{\s*display: none;\s*\}/,
    )
    expect(css.slice(phoneStart)).toMatch(
      /\n {2}\.wz-notes-summary \{\s*display: flex;/,
    )
  })

  it('opens and closes for the reader at 520px', () => {
    windowWidth = 520
    render(<Section />)
    const toggle = (open: boolean) => {
      details(ROOF).open = open
      fireEvent(details(ROOF), new Event('toggle'))
    }
    toggle(true)
    // The held part renders the print again, which must not close the key.
    fireEvent.click(keyButton(ROOF, 'a'))
    expect(details(ROOF).open).toBe(true)
    toggle(false)
    fireEvent.click(liftButton(ROOF))
    expect(details(ROOF).open).toBe(false)
  })

  it('opens from a marker, which also holds the part', () => {
    windowWidth = 390
    render(<Section />)
    fireEvent.click(marker(ROOF, 'c'))
    expect(details(ROOF).open).toBe(true)
    expect(pressed(keyButton(ROOF, 'c'))).toBe('true')
    expect(details(KITCHENETTE).open).toBe(false)
  })

  it('shows when the window grows past 520px, and folds again below it', () => {
    windowWidth = 520
    render(<Section />)
    resizeTo(521)
    expect(details(ROOF).open).toBe(true)
    // The browser reports the key's own opening too; the reader did not open it.
    fireEvent(details(ROOF), new Event('toggle'))
    resizeTo(520)
    expect(details(ROOF).open).toBe(false)
  })

  it('is open in the server markup and hydrates closed at 520px without a warning', () => {
    const warnings = vi.spyOn(console, 'error').mockImplementation(() => {})
    const container = document.createElement('div')
    document.body.append(container)
    container.innerHTML = renderToString(<Section />)
    expect(container.querySelectorAll('details[open]')).toHaveLength(5)

    windowWidth = 520
    render(<Section />, { container, hydrate: true })
    expect(container.querySelectorAll('details[open]')).toHaveLength(0)
    expect(warnings).not.toHaveBeenCalled()
  })
})

describe('The board around the notes', () => {
  it('sets no inline style on any print, whatever the filter shows', () => {
    const { container } = render(<Section />)
    const tags = [...container.querySelectorAll('.wz-tag')]
    expect(tags.length).toBeGreaterThan(1)
    for (const tag of tags) {
      fireEvent.click(tag)
      expect(container.querySelector('.wz-print[style]')).toBeNull()
    }
    fireEvent.click(find('.wz-tag[data-kind="walls"]'))
    expect(container.querySelectorAll('.wz-print:not([hidden])')).toHaveLength(
      1,
    )
    expect(container.querySelector('[style]')).toBeNull()
  })

  it.each([
    ['walls', 1],
    ['paving', 2],
    ['roofs', 3],
  ])('keeps the CSS widths when %s shows %i prints', (kind, count) => {
    const { container } = render(<Section />)
    Object.defineProperty(find('.wz-prints'), 'clientWidth', {
      value: BOARD_WIDTH_PX,
    })
    const sizes = () =>
      [...container.querySelectorAll('.wz-print :is(source, img)')].map(
        (candidate) => candidate.getAttribute('sizes'),
      )
    const onTheFullBoard = sizes()

    fireEvent.click(find(`.wz-tag[data-kind="${kind}"]`))

    expect(container.querySelectorAll('.wz-print:not([hidden])')).toHaveLength(
      count,
    )
    expect(
      container.querySelector('.wz-print[style], [data-own-row]'),
    ).toBeNull()
    expect(sizes()).toEqual(onTheFullBoard)
  })

  it('has no style attribute in the server markup', () => {
    const container = document.createElement('div')
    container.innerHTML = renderToString(<Section />)
    expect(container.querySelector('.wz-notes-film')).not.toBeNull()
    expect(container.querySelector('[style]')).toBeNull()
  })

  it('still opens the photo under a film in the lightbox', () => {
    render(<Section />)
    const opener = find('.wz-print-open', print(ROOF))
    fireEvent.click(opener)
    expect(find<HTMLDialogElement>('#wz-lightbox').open).toBe(true)
    expect(find('.wz-lb-photo img').getAttribute('alt')).toBe(workPhotos[0].alt)
    expect(find('.wz-lb-count').textContent).toBe('1 of 14')
  })

  it('names the shown width of each kind of print for the srcset pick', () => {
    render(<Section />)
    const sizes = (id: string) =>
      [...print(id).querySelectorAll('source, img')].map((candidate) =>
        candidate.getAttribute('sizes'),
      )
    const traced = '(max-width: 1099px) 100vw, 324px'
    const plain = '(max-width: 1099px) 50vw, 400px'
    expect(sizes(ROOF)).toEqual([traced, traced])
    expect(sizes('bathroom-basin')).toEqual([plain, plain])
  })
})
