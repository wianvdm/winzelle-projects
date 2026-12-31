// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  getTrade,
  getWorkPhoto,
  photoCaption,
  trades,
} from '../../content/next/index.ts'
import { HomeBoard } from '../NextPage.tsx'
import { PickStateProvider, usePickState } from '../pick-state.tsx'
import {
  buildWhatsAppLink,
  defaultMessage,
  tradeMessage,
  unsureMessage,
} from '../whatsapp.ts'
import { useSlipPress } from './TradeBoard.tsx'

const scrollIntoView = vi.fn()

beforeEach(() => {
  scrollIntoView.mockClear()
  Element.prototype.scrollIntoView = scrollIntoView
  window.scrollBy = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
  Reflect.deleteProperty(document, 'timeline')
})

function renderBoard() {
  return render(
    <PickStateProvider>
      <HomeBoard />
    </PickStateProvider>,
  )
}

function tile(label: string): HTMLElement {
  const group = screen.getByRole('group', { name: 'Kinds of work' })
  return within(group).getByRole('button', { name: label })
}

function panel(): HTMLElement {
  return document.getElementById('wz-panel') as HTMLElement
}

function whatsappLinks(): HTMLAnchorElement[] {
  return [...document.querySelectorAll<HTMLAnchorElement>('a[href*="wa.me"]')]
}

function tiles(): HTMLElement[] {
  const group = screen.getByRole('group', { name: 'Kinds of work' })
  return within(group).getAllByRole('button')
}

function pressedKinds(): (string | undefined)[] {
  return tiles()
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.dataset.kind)
}

function shownKinds(): (string | undefined)[] {
  return tiles()
    .filter((button) => button.hasAttribute('data-wz-shown'))
    .map((button) => button.dataset.kind)
}

/** Every media query answers `matches`; reduced motion answers `reduced`. */
function stubMedia({
  oneColumn,
  reduced = false,
}: {
  oneColumn: boolean
  reduced?: boolean
}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduced-motion') ? reduced : oneColumn,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

describe('What needs doing? tiles', () => {
  it('shows ten tiles in picker order with Paving on the sheet at load', () => {
    renderBoard()

    expect(
      screen.getByRole('heading', { level: 2, name: 'What needs doing?' }),
    ).toBeDefined()
    expect(tiles().map((button) => button.textContent)).toEqual(
      trades.map((trade) => `${trade.label}On the sheet →Open below ↓`),
    )
    expect(
      tiles().map((button) => button.getAttribute('aria-pressed')),
    ).toEqual(trades.map(() => 'false'))
    expect(shownKinds()).toEqual(['paving'])
    for (const button of tiles()) {
      expect(button.getAttribute('aria-controls')).toBe('wz-panel')
      expect(
        button.querySelector('.wz-drawing-tile')?.getAttribute('aria-hidden'),
      ).toBe('true')
    }
    expect(
      within(panel()).getByRole('heading', { level: 3, name: 'Paving' }),
    ).toBeDefined()
  })

  it('keeps the general WhatsApp messages at their defaults until a tile is picked', () => {
    renderBoard()

    expect(document.getElementById('wz-hero-wa')?.getAttribute('href')).toBe(
      buildWhatsAppLink(defaultMessage()),
    )
    expect(document.getElementById('wz-panel-wa')?.getAttribute('href')).toBe(
      buildWhatsAppLink(tradeMessage(getTrade('paving'))),
    )
  })

  it.each(trades.map((trade) => [trade.label, trade.id] as const))(
    'picking %s names it in every contextual WhatsApp message and keeps the labels',
    (label, id) => {
      renderBoard()
      const labelsBefore = whatsappLinks().map((link) => link.textContent)

      fireEvent.click(tile(label))

      const expected = buildWhatsAppLink(tradeMessage(getTrade(id)))
      for (const linkId of ['wz-hero-wa', 'wz-panel-wa']) {
        expect(document.getElementById(linkId)?.getAttribute('href')).toBe(
          expected,
        )
      }
      const sticky = document.getElementById('wz-sticky') as HTMLElement
      expect(
        within(sticky)
          .getByRole('link', { name: 'WhatsApp us' })
          .getAttribute('href'),
      ).toBe(expected)
      expect(whatsappLinks().map((link) => link.textContent)).toEqual(
        labelsBefore,
      )
      expect(tile(label).getAttribute('aria-pressed')).toBe('true')
      expect(shownKinds()).toEqual([id])
      expect(
        within(panel()).getByRole('heading', { level: 3, name: label }),
      ).toBeDefined()
    },
  )

  it('follows the tiles with the sheet, then the "Not sure" card, in Tab order', () => {
    renderBoard()
    const tiles = screen.getByRole('group', { name: 'Kinds of work' })
    const unsure = screen.getByRole('heading', {
      name: 'Not sure which it is?',
    })

    expect(
      tiles.compareDocumentPosition(panel()) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    expect(
      panel().compareDocumentPosition(unsure) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('keeps the "Not sure" card on its own message', () => {
    renderBoard()
    fireEvent.click(tile('Roofs'))

    const card = screen
      .getByRole('heading', { level: 3, name: 'Not sure which it is?' })
      .closest('div') as HTMLElement
    expect(
      within(card)
        .getByRole('link', { name: 'WhatsApp us a photo' })
        .getAttribute('href'),
    ).toBe(buildWhatsAppLink(unsureMessage()))
  })

  it('moves the pressed and shown state to the picked tile only', () => {
    renderBoard()
    fireEvent.click(tile('Pools'))

    expect(pressedKinds()).toEqual(['pools'])
    expect(shownKinds()).toEqual(['pools'])
  })

  it('styles the shown tile by its own attribute, never by the pressed state', () => {
    const css = readFileSync('src/next/sections/trades.css', 'utf8')
    const selectors = css.match(/[^{}]+(?=\{)/g) ?? []

    expect(
      selectors.filter(
        (selector) =>
          selector.includes('.wz-tile') && selector.includes('aria-pressed'),
      ),
    ).toEqual([])
    expect(css).toContain('.wz-tile[data-wz-shown] {')
  })
})

function mockTop(element: HTMLElement, top: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    top,
  } as DOMRect)
}

describe('Scrolling after a tile press', () => {
  it('leaves the window alone beside the tiles while the sheet top clears the bar', () => {
    stubMedia({ oneColumn: false })
    renderBoard()
    mockTop(panel(), 80)

    fireEvent.click(tile('Roofs'), { detail: 1 })

    expect(window.scrollBy).not.toHaveBeenCalled()
  })

  it.each([
    ['mouse', 1],
    ['keyboard', 0],
  ])(
    'brings the sheet up under the bar beside the tiles after a %s press',
    (_input, detail) => {
      stubMedia({ oneColumn: false })
      renderBoard()
      mockTop(panel(), -200)
      mockTop(tile('Roofs'), 300)

      // Enter or Space on a button clicks with no pointer presses: detail 0.
      fireEvent.click(tile('Roofs'), { detail })

      expect(window.scrollBy).toHaveBeenCalledTimes(1)
      expect(window.scrollBy).toHaveBeenCalledWith({
        top: -272,
        behavior: 'smooth',
      })
      expect(scrollIntoView).not.toHaveBeenCalled()
    },
  )

  it('stops beside the tiles where the pressed tile meets the bar', () => {
    stubMedia({ oneColumn: false })
    renderBoard()
    mockTop(panel(), -200)
    mockTop(tile('Roofs'), -400)

    fireEvent.click(tile('Roofs'))

    expect(window.scrollBy).toHaveBeenCalledWith({
      top: -472,
      behavior: 'smooth',
    })
  })

  it.each([
    [900, 828],
    [72, 0],
    [-200, -272],
  ])(
    'always follows the sheet on one column, its top at %i',
    (panelTop, scroll) => {
      stubMedia({ oneColumn: true })
      renderBoard()
      mockTop(panel(), panelTop)
      // No tile cap on one column.
      mockTop(tile('Roofs'), 100)

      fireEvent.click(tile('Roofs'))

      expect(window.scrollBy).toHaveBeenCalledTimes(1)
      expect(window.scrollBy).toHaveBeenCalledWith({
        top: scroll,
        behavior: 'smooth',
      })
      expect(scrollIntoView).not.toHaveBeenCalled()
    },
  )

  it('scrolls instantly under reduced motion', () => {
    stubMedia({ oneColumn: false, reduced: true })
    renderBoard()
    mockTop(panel(), -200)
    mockTop(tile('Something else'), 300)

    fireEvent.click(tile('Something else'))

    expect(window.scrollBy).toHaveBeenCalledWith({
      top: -272,
      behavior: 'auto',
    })
  })
})

/** jsdom has neither animations nor a timeline; one animation stands in. */
function stubLanding(pressTime: number) {
  const animation = { startTime: null as number | null }
  const getAnimations = vi.fn(() => [animation])
  Object.defineProperty(Element.prototype, 'getAnimations', {
    configurable: true,
    value: getAnimations,
  })
  Object.defineProperty(document, 'timeline', {
    configurable: true,
    value: { currentTime: pressTime },
  })
  return { animation, getAnimations }
}

describe('Landing after a tile press', () => {
  it("starts the new drawing's landing at the press, not at a second one", () => {
    renderBoard()
    const { animation, getAnimations } = stubLanding(1234)

    fireEvent.click(tile('Roofs'))

    expect(animation.startTime).toBe(1234)
    expect(getAnimations.mock.contexts).toEqual([
      panel().querySelector('.wz-landing'),
    ])
    animation.startTime = null

    fireEvent.click(tile('Roofs'))

    expect(animation.startTime).toBeNull()
  })
})

/** Drives the slip hook alone; the slips themselves are in slips.test.tsx. */
function SlipProbe() {
  const pressSlip = useSlipPress()
  const { symptomId } = usePickState()
  return (
    <button type="button" onClick={() => pressSlip('water')}>
      water slip: {symptomId ?? 'none'}
    </button>
  )
}

describe('Scrolling after a slip press', () => {
  function renderSlip({
    oneColumn,
    panelTop,
  }: {
    oneColumn: boolean
    panelTop: number
  }) {
    stubMedia({ oneColumn })
    render(
      <PickStateProvider>
        <HomeBoard />
        <SlipProbe />
      </PickStateProvider>,
    )
    mockTop(panel(), panelTop)
  }

  function pressSlip() {
    act(() => {
      screen.getByRole('button', { name: /^water slip/ }).click()
    })
  }

  it.each([
    [900, 824],
    [76, 0],
    [-200, -276],
  ])('follows the sheet on one column, its top at %i', (panelTop, scroll) => {
    renderSlip({ oneColumn: true, panelTop })

    pressSlip()

    expect(window.scrollBy).toHaveBeenCalledTimes(1)
    expect(window.scrollBy).toHaveBeenCalledWith({
      top: scroll,
      behavior: 'smooth',
    })
    expect(
      within(panel()).getByRole('heading', {
        level: 3,
        name: getTrade('damp').label,
      }),
    ).toBeDefined()
  })

  it('leaves the window alone beside the tiles while the sheet top clears 76px', () => {
    renderSlip({ oneColumn: false, panelTop: 76 })

    pressSlip()

    expect(window.scrollBy).not.toHaveBeenCalled()
  })

  it('brings the sheet up beside the tiles when its top is under 76px', () => {
    renderSlip({ oneColumn: false, panelTop: 75 })

    pressSlip()

    expect(window.scrollBy).toHaveBeenCalledWith({
      top: -1,
      behavior: 'smooth',
    })
  })

  it('never scrolls on the press that drops the slip', () => {
    renderSlip({ oneColumn: true, panelTop: 900 })
    pressSlip()
    vi.mocked(window.scrollBy).mockClear()

    pressSlip()

    expect(
      screen.getByRole('button', { name: 'water slip: none' }),
    ).toBeDefined()
    expect(window.scrollBy).not.toHaveBeenCalled()
  })
})

describe('Explorer sheet', () => {
  it('marks Paving as an example until the visitor picks', () => {
    renderBoard()
    const heading = within(panel()).getByRole('heading', {
      level: 3,
      name: 'Paving',
    })
    const example = within(panel()).getByText('For example')
    expect(example.className).toBe('wz-panel-example wz-voice')
    expect(heading.previousElementSibling).toBe(example)
    expect(example.closest('[aria-live="polite"]')).not.toBeNull()

    fireEvent.click(tile('Paving'))

    expect(within(panel()).queryByText('For example')).toBeNull()
  })

  it('shows the line, the WhatsApp note and what the job involves', () => {
    renderBoard()
    fireEvent.click(tile('Kitchens, ceilings and carpentry'))
    const trade = getTrade('kitchens')
    const sheet = within(panel())

    expect(sheet.getByText(trade.line)).toBeDefined()
    expect(
      sheet.getByText(
        `Opens WhatsApp with a message about ${trade.noun}. Add your suburb and a photo.`,
      ),
    ).toBeDefined()
    expect(
      sheet.getByRole('heading', { level: 4, name: 'What the job involves' }),
    ).toBeDefined()
    expect(sheet.getByText(trade.involves)).toBeDefined()
    expect(sheet.getByRole('link', { name: 'WhatsApp us' }).id).toBe(
      'wz-panel-wa',
    )
  })

  it('pins the matching print for a trade with photos', () => {
    renderBoard()
    fireEvent.click(tile('Small plumbing and electrical'))
    const photo = getWorkPhoto('bathroom-basin')

    const image = within(panel()).getByRole('img', { name: photo.alt })
    expect(image.getAttribute('width')).toBe(String(photo.width))
    expect(within(panel()).getByText(photoCaption(photo))).toBeDefined()
    expect(image.closest('figure')?.className).toContain('wz-panel-plumbing')
  })

  it.each([['Pools', 'pools'] as const, ['Something else', 'other'] as const])(
    'pins the no-photo note for %s',
    (label, id) => {
      renderBoard()
      fireEvent.click(tile(label))

      expect(panel().querySelector('.wz-panel-media img')).toBeNull()
      expect(
        within(panel()).getByText(getTrade(id).noPhotoFallbackNote as string),
      ).toBeDefined()
    },
  )

  it('lays the fixed drawing over the problem and pulls it across', () => {
    renderBoard()
    const sheet = within(panel())
    const { problemNote, fixedNote } = getTrade('paving').drawing
    const strip = () => panel().querySelector('.wz-drawing-note')?.textContent
    const problem = sheet.getByRole('button', {
      name: 'The problem, shown now',
    })
    const fixed = sheet.getByRole('button', {
      name: 'Fixed: pull the film over to see it fixed',
    })
    const layers = [...panel().querySelectorAll('.wz-canvas [data-state]')]
    expect(layers.map((layer) => layer.getAttribute('data-state'))).toEqual([
      'problem',
      'fixed',
    ])
    expect(problem.getAttribute('aria-pressed')).toBe('true')
    expect(fixed.getAttribute('aria-pressed')).toBe('false')
    expect(strip()).toBe(problemNote)

    fireEvent.click(fixed)

    expect(problem.getAttribute('aria-pressed')).toBe('false')
    expect(fixed.getAttribute('aria-pressed')).toBe('true')
    expect(fixed.getAttribute('aria-label')).toBe('Fixed, shown now')
    expect(strip()).toBe(fixedNote)
    // The film moves; neither layer changes its view.
    expect(layers.map((layer) => layer.getAttribute('data-state'))).toEqual([
      'problem',
      'fixed',
    ])
    expect(
      sheet.queryByRole('button', { name: /Show it fixed|Show the problem/ }),
    ).toBeNull()
  })
})

describe('Drawing key and markers', () => {
  function keyButton(name: RegExp): HTMLElement {
    const key = screen.getByRole('list', { name: 'Parts of the drawing' })
    return within(key).getByRole('button', { name })
  }

  function strip(): string {
    return panel().querySelector('.wz-drawing-note')?.textContent ?? ''
  }

  it("lists the open trade's parts as buttons", () => {
    renderBoard()
    fireEvent.click(tile('Cracks and structural'))

    const key = screen.getByRole('list', { name: 'Parts of the drawing' })
    expect(
      within(key)
        .getAllByRole('button')
        .map((button) => button.dataset.part),
    ).toEqual(getTrade('cracks').drawing.parts.map((part) => part.key))
  })

  it('holds a part from the key, shows it in the strip and lets Escape release it', () => {
    renderBoard()
    const part = getTrade('paving').drawing.parts[1]
    const button = keyButton(new RegExp(part.name))
    const marker = () =>
      panel().querySelector(`.wz-marker[data-part="${part.key}"]`)

    fireEvent.focus(button)
    fireEvent.click(button)
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(strip()).toBe(`${part.name}: ${part.note}`)
    expect(
      panel()
        .querySelector(`.wz-marker[data-part="${part.key}"]`)
        ?.classList.contains('wz-held'),
    ).toBe(true)

    fireEvent.keyDown(button, { key: 'Escape' })
    expect(button.getAttribute('aria-pressed')).toBe('false')
    expect(strip()).toBe(getTrade('paving').drawing.problemNote)
    // Released and dark, though its key button keeps focus.
    expect(button.classList.contains('wz-hot')).toBe(false)
    expect(marker()?.classList.contains('wz-hot')).toBe(false)
    expect(marker()?.classList.contains('wz-held')).toBe(false)
  })

  it('releases the held part with Escape from another key button', () => {
    renderBoard()
    const held = getTrade('paving').drawing.parts[0]
    const other = getTrade('paving').drawing.parts[1]
    const heldButton = keyButton(new RegExp(held.name))
    const otherButton = keyButton(new RegExp(other.name))

    fireEvent.click(heldButton)
    expect(heldButton.getAttribute('aria-pressed')).toBe('true')

    fireEvent.focus(otherButton)
    fireEvent.keyDown(otherButton, { key: 'Escape' })
    expect(heldButton.getAttribute('aria-pressed')).toBe('false')
    expect(strip()).toBe(getTrade('paving').drawing.problemNote)
  })

  it('lights a part while its key button has focus', () => {
    renderBoard()
    const button = keyButton(/Kerb/)

    fireEvent.focus(button)
    expect(button.classList.contains('wz-hot')).toBe(true)
    expect(
      panel()
        .querySelector('.wz-marker[data-part="d"]')
        ?.classList.contains('wz-hot'),
    ).toBe(true)

    fireEvent.blur(button)
    expect(button.classList.contains('wz-hot')).toBe(false)
  })

  it('holds a part from a tapped marker and names it in the strip', () => {
    renderBoard()
    fireEvent.click(tile('Roofs'))
    const part = getTrade('roofs').drawing.parts[0]

    fireEvent.click(
      panel().querySelector(`.wz-marker[data-part="${part.key}"]`) as Element,
    )

    expect(strip()).toBe(`${part.name}: ${part.note}`)
    expect(keyButton(new RegExp(part.name)).getAttribute('aria-pressed')).toBe(
      'true',
    )
  })

  it('releases the held part when the sheet changes trade', () => {
    renderBoard()
    fireEvent.click(keyButton(/Pavers/))
    fireEvent.click(tile('Walls and building'))

    const key = screen.getByRole('list', { name: 'Parts of the drawing' })
    expect(
      within(key)
        .getAllByRole('button')
        .some((button) => button.getAttribute('aria-pressed') === 'true'),
    ).toBe(false)
    expect(panel().querySelector('.wz-landing')).not.toBeNull()
  })
})

const SEVEN_LINKS = [
  'hero',
  'sticky',
  'panel',
  'unsure',
  'story',
  'work ask',
  'contact card',
] as const

function pageLinkHrefs(): Record<(typeof SEVEN_LINKS)[number], string> {
  const hrefIn = (selector: string) =>
    document
      .querySelector(`${selector} a[href*="wa.me"]`)
      ?.getAttribute('href') ?? ''
  return {
    hero: document.getElementById('wz-hero-wa')?.getAttribute('href') ?? '',
    sticky: hrefIn('#wz-sticky'),
    panel: document.getElementById('wz-panel-wa')?.getAttribute('href') ?? '',
    unsure: hrefIn('.wz-unsure'),
    story: hrefIn('#wz-story'),
    'work ask':
      document.getElementById('wz-work-wa')?.getAttribute('href') ?? '',
    'contact card': hrefIn('#wz-contact'),
  }
}

function StoreProbe() {
  const { pickSymptom, setSuburb, clear } = usePickState()
  return (
    <>
      <button
        type="button"
        onClick={() => {
          pickSymptom('water')
          setSuburb(' Walmer ')
        }}
      >
        choose water in Walmer
      </button>
      <button type="button" onClick={clear}>
        clear choice
      </button>
    </>
  )
}

function linkTo(message: string): string {
  return `https://wa.me/27828781557?text=${encodeURIComponent(message)}`
}

describe("The page's WhatsApp links", () => {
  it('carry the symptom and suburb, and keep the suburb after Clear', () => {
    render(
      <PickStateProvider>
        <HomeBoard />
        <StoreProbe />
      </PickStateProvider>,
    )
    const water = linkTo(
      "Hello Winzelle, water is coming in at my property. I'll send a photo. My suburb is: Walmer",
    )
    const unsure = linkTo(
      "Hello Winzelle, I'm not sure what kind of work my job needs. I'll send a photo. My suburb is: Walmer",
    )

    act(() => {
      screen.getByRole('button', { name: 'choose water in Walmer' }).click()
    })

    expect(pageLinkHrefs()).toEqual({
      hero: water,
      sticky: water,
      panel: water,
      unsure,
      story: water,
      'work ask': linkTo(
        "Hello Winzelle, I saw your photos and I need help with damp or a leak. I'll send a photo. My suburb is: Walmer",
      ),
      'contact card': water,
    })

    act(() => {
      screen.getByRole('button', { name: 'clear choice' }).click()
    })

    const general = linkTo(
      "Hello Winzelle, please come and look at a job at my property. I'll send a photo. My suburb is: Walmer",
    )
    expect(pageLinkHrefs()).toEqual({
      hero: general,
      sticky: general,
      panel: linkTo(
        "Hello Winzelle, I need help with paving. I'll send a photo. My suburb is: Walmer",
      ),
      unsure,
      story: linkTo(
        "Hello Winzelle, I have some maintenance or building work for the family to look at. I'll send a photo. My suburb is: Walmer",
      ),
      'work ask': linkTo(
        "Hello Winzelle, I saw your photos and I have a job like those. I'll send a photo. My suburb is: Walmer",
      ),
      'contact card': general,
    })
    expect(pressedKinds()).toEqual([])
    expect(shownKinds()).toEqual(['paving'])
  })

  it('adds the typed suburb to the lightbox caption link', () => {
    render(
      <PickStateProvider>
        <HomeBoard />
        <StoreProbe />
      </PickStateProvider>,
    )
    // jsdom has no modal dialogs.
    HTMLDialogElement.prototype.showModal = vi.fn()
    const photo = getWorkPhoto('bathroom-basin')
    act(() => {
      screen.getByRole('button', { name: 'choose water in Walmer' }).click()
    })
    // The pick drops the slip and keeps the suburb.
    fireEvent.click(tile('Small plumbing and electrical'))

    fireEvent.click(
      within(panel()).getByRole('button', {
        name: `Open photo: ${photoCaption(photo)}`,
      }),
    )

    expect(
      document
        .querySelector('#wz-lightbox a.wz-whatsapp')
        ?.getAttribute('href'),
    ).toBe(
      linkTo(
        `Hello Winzelle, I saw your photo “${photoCaption(photo)}”. I'd like to ask about a job like this. I'll send a photo. My suburb is: Walmer`,
      ),
    )
  })
})

describe('What needs doing? markup', () => {
  it('has no inline styles', () => {
    const { container } = renderBoard()
    expect(container.querySelector('[style]')).toBeNull()
  })
})
