// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import {
  act,
  cleanup,
  createEvent,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest'

import {
  contactFacts,
  getTrade,
  getWorkPhoto,
  openingPhotoIds,
  photoCaption,
  trades,
  workPhotos,
  workPhotosFor,
  type Trade,
} from '../../content/next/index.ts'
import { drawingsByTrade } from '../drawings/index.ts'
import { HomeBoard } from '../NextPage.tsx'
import { PickStateProvider, usePickState } from '../pick-state.tsx'
import {
  buildWhatsAppLink,
  photoMessage,
  withSuburb,
  workMessage,
} from '../whatsapp.ts'

const TOTAL_PRINTS = workPhotos.length

// jsdom has no modal dialogs: open and close toggle the attribute and fire
// the close event like a browser does.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function close() {
    if (!this.hasAttribute('open')) return
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

beforeEach(() => {
  window.scrollBy = vi.fn()
  Element.prototype.scrollIntoView = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

function renderPage() {
  return render(
    <PickStateProvider>
      <HomeBoard />
    </PickStateProvider>,
  )
}

function board(): HTMLElement {
  return document.getElementById('wz-prints') as HTMLElement
}

function shownPrints(): HTMLElement[] {
  return [...board().querySelectorAll<HTMLElement>('figure')].filter(
    (print) => !print.hidden,
  )
}

function shownCaptions(): string[] {
  return shownPrints().map(
    (print) => print.querySelector('figcaption')?.textContent ?? '',
  )
}

function tags(): HTMLElement {
  return screen.getByRole('group', { name: 'Show our work by kind' })
}

function tag(label: string): HTMLElement {
  return within(tags()).getByRole('button', { name: label })
}

function pickTile(trade: Trade) {
  const tiles = screen.getByRole('group', { name: 'Kinds of work' })
  fireEvent.click(within(tiles).getByRole('button', { name: trade.label }))
}

function status(): string {
  return document.querySelector('.wz-work-status')?.textContent ?? ''
}

function askHref(): string | null {
  return document.getElementById('wz-work-wa')?.getAttribute('href') ?? null
}

function dialog(): HTMLDialogElement {
  return document.getElementById('wz-lightbox') as HTMLDialogElement
}

function openerFor(container: Element, caption: string): HTMLElement {
  return within(container as HTMLElement).getByRole('button', {
    name: `Open photo: ${caption}`,
  })
}

function lightboxCaption(): string {
  return dialog().querySelector('.wz-lb-caption-text')?.textContent ?? ''
}

function lightboxCount(): string {
  return dialog().querySelector('.wz-lb-count')?.textContent ?? ''
}

function lightboxPart(selector: string): HTMLElement {
  return dialog().querySelector(selector) as HTMLElement
}

function lightboxButton(name: string): HTMLElement {
  return within(dialog()).getByRole('button', { name })
}

function openFirstPrint() {
  renderPage()
  fireEvent.click(openerFor(board(), photoCaption(workPhotos[0])))
}

interface Point {
  x: number
  y?: number
  pointerType?: string
  isPrimary?: boolean
}

/**
 * jsdom has no PointerEvent, so fireEvent.pointer* drops pointerType and
 * isPrimary: they are set on a plain event here.
 */
function pointer(type: string, target: Element, point: Point) {
  const { x, y = 0, pointerType = 'touch', isPrimary = true } = point
  const event = new MouseEvent(type, {
    bubbles: true,
    clientX: x,
    clientY: y,
  })
  Object.defineProperties(event, {
    pointerType: { value: pointerType },
    isPrimary: { value: isPrimary },
  })
  fireEvent(target, event)
}

function swipe(from: Point, to: Point) {
  const print = lightboxPart('.wz-lb-print')
  pointer('pointerdown', print, from)
  pointer('pointerup', print, to)
}

/** A mouse press and its click, where they started. */
function click(target: Element) {
  pointer('pointerdown', target, { x: 0, pointerType: 'mouse' })
  pointer('pointerup', target, { x: 0, pointerType: 'mouse' })
  fireEvent.click(target)
}

/**
 * A finger or a pen down and up again on the screen, with no click. False
 * when the touchend was cancelled.
 */
function tap(target: Element, from: Point, to: Point = from): boolean {
  pointer('pointerdown', target, from)
  pointer('pointerup', target, to)
  return fireEvent.touchEnd(target, {
    changedTouches: [{ clientX: to.x, clientY: to.y ?? 0 }],
  })
}

describe('Our work board', () => {
  it('pins the fourteen prints in board order with alt text and captions', () => {
    renderPage()

    expect(shownCaptions()).toEqual(workPhotos.map(photoCaption))
    const alts = shownPrints().map((print) => print.querySelector('img')?.alt)
    expect(alts).toEqual(workPhotos.map((photo) => photo.alt))
  })

  it('spreads the opening photos out and keeps them off the last row', () => {
    const positions = openingPhotoIds
      .map((id) => workPhotos.findIndex((photo) => photo.id === id))
      .sort((a, b) => a - b)

    for (let i = 1; i < positions.length; i++) {
      expect(positions[i] - positions[i - 1]).toBeGreaterThan(1)
    }
    // The last row holds at most three prints at any width.
    expect(Math.max(...positions)).toBeLessThan(TOTAL_PRINTS - 3)
  })

  it('opens unfiltered with "All our work" pressed and no status', () => {
    renderPage()

    expect(tag('All our work').getAttribute('aria-pressed')).toBe('true')
    expect(shownPrints()).toHaveLength(TOTAL_PRINTS)
    expect(status()).toBe('')
    expect(askHref()).toBe(buildWhatsAppLink(workMessage(null)))
  })

  it('tags "All our work" and every trade with photos, in picker order', () => {
    renderPage()

    const labels = within(tags())
      .getAllByRole('button')
      .map((button) => button.textContent)
    const withPhotos = trades.filter(
      (trade) => workPhotosFor(trade.id).length > 0,
    )
    expect(labels).toEqual([
      'All our work',
      ...withPhotos.map((trade) => trade.label),
    ])
    expect(withPhotos.map((trade) => trade.id)).not.toContain('pools')
    expect(withPhotos.map((trade) => trade.id)).not.toContain('other')
  })

  it('agrees on the count for every trade, from a tile or from its tag', () => {
    // The drawings are most of the page's elements, React redraws them on
    // every press, and no count depends on them.
    for (const trade of trades)
      vi.spyOn(drawingsByTrade, trade.id).mockImplementation(() => <></>)
    renderPage()
    // A role query over the whole page is slow in jsdom: find the two groups
    // once and search only inside them.
    const tiles = within(screen.getByRole('group', { name: 'Kinds of work' }))
    const tagButtons = within(tags())
    const allTag = tagButtons.getByRole('button', { name: 'All our work' })

    for (const trade of trades) {
      const expected = workPhotosFor(trade.id)
      fireEvent.click(tiles.getByRole('button', { name: trade.label }))
      const fromTile = { captions: shownCaptions(), status: status() }

      if (!expected.length) {
        expect(fromTile.captions).toHaveLength(TOTAL_PRINTS)
        expect(fromTile.status).toBe(trade.noPhotosStatus)
        expect(allTag.getAttribute('aria-pressed')).toBe('true')
        continue
      }

      expect(fromTile.captions).toEqual(expected.map(photoCaption))
      const noun = expected.length === 1 ? 'photo' : 'photos'
      expect(fromTile.status).toBe(`${trade.label}: ${expected.length} ${noun}`)
      const tradeTag = tagButtons.getByRole('button', { name: trade.label })
      expect(tradeTag.getAttribute('aria-pressed')).toBe('true')

      fireEvent.click(allTag)
      expect(shownPrints()).toHaveLength(TOTAL_PRINTS)
      fireEvent.click(tradeTag)
      expect({ captions: shownCaptions(), status: status() }).toEqual(fromTile)
    }
  })

  it('keeps a trade with no photos in the ask while showing all our work', () => {
    renderPage()

    pickTile(getTrade('pools'))
    expect(shownPrints()).toHaveLength(TOTAL_PRINTS)
    expect(askHref()).toBe(buildWhatsAppLink(workMessage(getTrade('pools'))))

    pickTile(getTrade('other'))
    expect(askHref()).toBe(buildWhatsAppLink(workMessage(getTrade('other'))))
  })

  it('names the tag in the ask, and nothing for "All our work"', () => {
    renderPage()

    fireEvent.click(tag('Roofs'))
    expect(askHref()).toBe(buildWhatsAppLink(workMessage(getTrade('roofs'))))

    fireEvent.click(tag('All our work'))
    expect(askHref()).toBe(buildWhatsAppLink(workMessage(null)))
    expect(status()).toBe('')
  })

  it('filters the board again when the same tile is picked after a tag', () => {
    renderPage()

    pickTile(getTrade('roofs'))
    fireEvent.click(tag('All our work'))
    expect(shownPrints()).toHaveLength(TOTAL_PRINTS)

    pickTile(getTrade('roofs'))
    expect(shownCaptions()).toEqual(workPhotosFor('roofs').map(photoCaption))
  })

  it('asks about "work like this" when one photo shows', () => {
    renderPage()
    const lead = () => document.getElementById('wz-work-ask-lead')?.textContent

    expect(lead()).toBe('Want work like one of these?')
    fireEvent.click(tag('Walls and building'))
    expect(shownPrints()).toHaveLength(1)
    expect(lead()).toBe('Want work like this?')
    fireEvent.click(tag('Paving'))
    expect(lead()).toBe('Want work like one of these?')
  })

  it('links to Facebook from the label sheet', () => {
    renderPage()

    expect(
      screen.getByText('A few of our jobs. There are more on Facebook.'),
    ).toBeDefined()
    const link = screen.getByRole('link', {
      name: 'See more of our work on Facebook',
    })
    expect(link.getAttribute('href')).toBe(contactFacts.facebookUrl)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noopener')
  })

  it('scrolls the matches into view from a tag when they sit above the window', () => {
    renderPage()
    fireEvent.click(tag('Paving'))
    // jsdom lays everything out at 0, under the sticky bar's clearance.
    expect(window.scrollBy).toHaveBeenCalled()
  })

  it('renders without inline styles', () => {
    const { container } = renderPage()
    expect(container.querySelector('[style]')).toBeNull()
  })
})

describe('Lightbox', () => {
  it('opens a board print with its caption, count, WhatsApp and Facebook', () => {
    renderPage()
    const photo = workPhotos[0]
    const opener = openerFor(board(), photoCaption(photo))

    fireEvent.click(opener)

    expect(dialog().open).toBe(true)
    expect(document.activeElement).toBe(lightboxButton('Close'))
    expect(lightboxCaption()).toBe(photoCaption(photo))
    expect(lightboxCount()).toBe(`1 of ${TOTAL_PRINTS}`)
    expect(within(dialog()).getByRole('img').getAttribute('alt')).toBe(
      photo.alt,
    )
    const whatsapp = within(dialog()).getByRole('link', { name: 'WhatsApp us' })
    expect(whatsapp.getAttribute('href')).toBe(
      buildWhatsAppLink(photoMessage(photoCaption(photo))),
    )
    expect(whatsapp.getAttribute('target')).toBe('_blank')
    const facebook = within(dialog()).getByRole('link', {
      name: 'More of our work on Facebook',
    })
    expect(facebook.getAttribute('href')).toBe(contactFacts.facebookUrl)
  })

  it('pages with the arrow keys and the buttons, wrapping at the ends', () => {
    renderPage()
    fireEvent.click(openerFor(board(), photoCaption(workPhotos[0])))

    fireEvent.keyDown(dialog(), { key: 'ArrowRight' })
    expect(lightboxCaption()).toBe(photoCaption(workPhotos[1]))
    fireEvent.keyDown(dialog(), { key: 'ArrowLeft' })
    fireEvent.keyDown(dialog(), { key: 'ArrowLeft' })
    expect(lightboxCaption()).toBe(photoCaption(workPhotos[TOTAL_PRINTS - 1]))
    expect(lightboxCount()).toBe(`${TOTAL_PRINTS} of ${TOTAL_PRINTS}`)

    fireEvent.click(screen.getByRole('button', { name: 'Next photo' }))
    expect(lightboxCaption()).toBe(photoCaption(workPhotos[0]))
    fireEvent.click(screen.getByRole('button', { name: 'Previous photo' }))
    expect(lightboxCaption()).toBe(photoCaption(workPhotos[TOTAL_PRINTS - 1]))
  })

  it('pages on a sideways swipe of 40px or more on the print', () => {
    openFirstPrint()
    const [first, second] = workPhotos.map(photoCaption)

    swipe({ x: 300 }, { x: 261 })
    expect(lightboxCaption()).toBe(first)
    swipe({ x: 300 }, { x: 260 })
    expect(lightboxCaption()).toBe(second)
    swipe({ x: 260 }, { x: 300, pointerType: 'pen' })
    expect(lightboxCaption()).toBe(first)
  })

  it('ignores a vertical drag, a mouse and a second finger', () => {
    openFirstPrint()
    const first = photoCaption(workPhotos[0])

    swipe({ x: 300 }, { x: 250, y: 51 })
    swipe({ x: 300, pointerType: 'mouse' }, { x: 100 })
    expect(lightboxCaption()).toBe(first)

    const print = lightboxPart('.wz-lb-print')
    pointer('pointerdown', print, { x: 300 })
    pointer('pointerdown', print, { x: 320, isPrimary: false })
    pointer('pointerup', print, { x: 100 })
    expect(lightboxCaption()).toBe(first)
  })

  it('forgets a swipe the browser takes over', () => {
    openFirstPrint()
    const print = lightboxPart('.wz-lb-print')

    pointer('pointerdown', print, { x: 300 })
    pointer('pointercancel', print, { x: 250 })
    pointer('pointerup', print, { x: 100 })
    expect(lightboxCaption()).toBe(photoCaption(workPhotos[0]))
  })

  it.each(['touch', 'pen'])(
    'closes on a %s tap of the wash without a click, also after a swipe',
    (pointerType) => {
      renderPage()
      const opener = openerFor(board(), photoCaption(workPhotos[0]))

      fireEvent.click(opener)
      tap(dialog(), { x: 0, pointerType })
      expect(dialog().open).toBe(false)

      fireEvent.click(opener)
      swipe({ x: 300, pointerType }, { x: 200, pointerType })
      expect(lightboxCount()).toBe(`2 of ${TOTAL_PRINTS}`)
      tap(dialog(), { x: 0, pointerType })
      expect(dialog().open).toBe(false)
    },
  )

  it('does not close a wash tap on pointerup alone', () => {
    openFirstPrint()

    pointer('pointerdown', dialog(), { x: 0 })
    pointer('pointerup', dialog(), { x: 0 })
    expect(dialog().open).toBe(true)
  })

  it('cancels the touchend of a wash tap, so no click reaches the page', () => {
    openFirstPrint()

    // fireEvent returns false when a handler called preventDefault.
    expect(tap(lightboxPart('.wz-lb-photo'), { x: 0 })).toBe(true)
    expect(tap(dialog(), { x: 0 })).toBe(false)
  })

  it('leaves a touchend it cannot cancel alone after a scroll', () => {
    openFirstPrint()
    pointer('pointerdown', dialog(), { x: 0 })

    // Chrome logs an error when a page tries to cancel a scroll's touchend.
    const touchEnd = createEvent.touchEnd(dialog(), { cancelable: false })
    const preventDefault = vi.spyOn(touchEnd, 'preventDefault')
    fireEvent(dialog(), touchEnd)
    expect(preventDefault).not.toHaveBeenCalled()
    expect(dialog().open).toBe(true)
  })

  it('stays open after a sideways touch drag of 40px on the wash', () => {
    openFirstPrint()

    tap(dialog(), { x: 300 }, { x: 260 })
    expect(dialog().open).toBe(true)
  })

  it.each(['mouse', 'pen'])(
    'closes a %s press on the wash without touch events on its click',
    (pointerType) => {
      openFirstPrint()

      pointer('pointerdown', dialog(), { x: 0, pointerType })
      pointer('pointerup', dialog(), { x: 0, pointerType })
      expect(dialog().open).toBe(true)
      fireEvent.click(dialog())
      expect(dialog().open).toBe(false)
    },
  )

  it('stays open when a drag from the print ends on the wash', () => {
    openFirstPrint()

    pointer('pointerdown', lightboxPart('.wz-lb-caption-text'), {
      x: 300,
      pointerType: 'mouse',
    })
    // The browser sends that click to the nearest shared ancestor.
    fireEvent.click(dialog())
    expect(dialog().open).toBe(true)
  })

  it('closes from the wash and the Close tab, returning focus to the print', () => {
    renderPage()
    const opener = openerFor(board(), photoCaption(workPhotos[2]))

    fireEvent.click(opener)
    click(dialog())
    expect(dialog().open).toBe(false)
    expect(document.activeElement).toBe(opener)

    fireEvent.click(opener)
    click(lightboxPart('.wz-lb-print'))
    expect(dialog().open).toBe(true)
    fireEvent.click(lightboxButton('Close'))
    expect(dialog().open).toBe(false)
    expect(document.activeElement).toBe(opener)
  })

  it('carries the typed suburb in the caption link', () => {
    let setSuburb: (suburb: string) => void = () => {}
    function SuburbProbe() {
      setSuburb = usePickState().setSuburb
      return null
    }
    render(
      <PickStateProvider>
        <SuburbProbe />
        <HomeBoard />
      </PickStateProvider>,
    )
    act(() => setSuburb(' Walmer '))
    fireEvent.click(openerFor(board(), photoCaption(workPhotos[0])))

    const link = within(dialog()).getByRole('link', { name: 'WhatsApp us' })
    const message = photoMessage(photoCaption(workPhotos[0]))
    expect(link.getAttribute('href')).toBe(
      buildWhatsAppLink(withSuburb(message, ' Walmer ')),
    )
    expect(decodeURIComponent(link.getAttribute('href') ?? '')).toContain(
      'Walmer',
    )
  })

  it('writes no style attribute when opening and paging', () => {
    openFirstPrint()
    fireEvent.keyDown(dialog(), { key: 'ArrowRight' })
    swipe({ x: 300 }, { x: 200 })

    expect(dialog().querySelector('[style]')).toBeNull()
    expect(dialog().getAttribute('style')).toBeNull()
  })

  it('returns focus to the print when the browser closes it (Esc)', () => {
    renderPage()
    const opener = openerFor(board(), photoCaption(workPhotos[3]))

    fireEvent.click(opener)
    dialog().close()
    expect(document.activeElement).toBe(opener)
  })

  it('pages only through the prints the filter shows', () => {
    renderPage()
    fireEvent.click(tag('Paving'))
    const [first, second] = workPhotosFor('paving')

    fireEvent.click(openerFor(board(), photoCaption(second)))
    expect(lightboxCount()).toBe('2 of 2')
    fireEvent.keyDown(dialog(), { key: 'ArrowRight' })
    expect(lightboxCaption()).toBe(photoCaption(first))
  })

  it('opens the opening prints as their own set of four', () => {
    const { container } = renderPage()
    const cluster = container.querySelector('.wz-cluster') as HTMLElement
    const photo = getWorkPhoto(openingPhotoIds[1])

    fireEvent.click(openerFor(cluster, photoCaption(photo)))
    expect(lightboxCaption()).toBe(photoCaption(photo))
    expect(lightboxCount()).toBe(`2 of ${openingPhotoIds.length}`)
  })

  it('opens the explorer print alone, without paging', () => {
    const { container } = renderPage()
    const media = container.querySelector('.wz-panel-media') as HTMLElement
    const opener = within(media).getByRole('button')

    fireEvent.click(opener)
    expect(lightboxCount()).toBe('')
    const paging = dialog().querySelectorAll<HTMLButtonElement>(
      '.wz-lb-prev, .wz-lb-next',
    )
    expect(paging).toHaveLength(2)
    for (const button of paging) expect(button.hidden).toBe(true)
    const caption = lightboxCaption()
    fireEvent.keyDown(dialog(), { key: 'ArrowRight' })
    swipe({ x: 300 }, { x: 100 })
    expect(lightboxCaption()).toBe(caption)
    expect(document.activeElement).toBe(lightboxButton('Close'))
  })

  it('locks the page behind an open photo in CSS', () => {
    const css = readFileSync('src/next/sections/work.css', 'utf8')
    expect(css).toMatch(
      /html:has\(\.wz-lightbox\[open\]\)\s*\{\s*overflow:\s*hidden;/,
    )
    expect(css).toMatch(
      /html:has\(\.wz-lightbox\[open\]\) body\s*\{\s*overflow-x:\s*visible;/,
    )
  })
})

// The print's paper each side of the photo, from 1100px.
const PRINT_PAPER_PX = 24

describe('Lightbox print sizes', () => {
  const css = readFileSync('src/next/sections/work.css', 'utf8')

  function declared(id: string, property: string): number[] {
    const rule = css.match(new RegExp(`\\.wz-work-${id} \\{([^}]*)\\}`))?.[1]
    const value = rule?.match(new RegExp(`${property}: ([^;]+);`))?.[1]
    if (!value) throw new Error(`${id} has no ${property}`)
    return value.split('/').map((part) => Number.parseFloat(part))
  }

  it.each(workPhotos)('never shows $id above its source size', (photo) => {
    const [printWidth] = declared(photo.id, '--lb-w')
    const [across, down] = declared(photo.id, '--ar')
    const boxWidth = printWidth - PRINT_PAPER_PX
    const boxHeight = (boxWidth * down) / across

    // object-fit: cover scales by the larger of the two.
    expect(
      Math.max(boxWidth / photo.width, boxHeight / photo.height),
    ).toBeLessThanOrEqual(1)
  })
})
