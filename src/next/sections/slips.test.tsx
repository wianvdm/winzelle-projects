// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { getTrade } from '../../content/next/index.ts'
import { HomeBoard } from '../NextPage.tsx'
import { PickStateProvider } from '../pick-state.tsx'
import { buildWhatsAppLink } from '../whatsapp.ts'
import { SymptomSlips } from './SymptomSlips.tsx'

const NONE_CHOSEN =
  'Pick what you see: your WhatsApp message says it, and the kind of work that covers it opens.'

const SLIPS = [
  [
    'Water coming in?',
    'damp',
    'Hello Winzelle, water is coming in at my property.',
  ],
  [
    'Wall cracked?',
    'cracks',
    'Hello Winzelle, a wall at my property has cracked.',
  ],
  [
    'Paving sunk?',
    'paving',
    'Hello Winzelle, the paving at my property has sunk.',
  ],
  [
    'Paint peeling?',
    'painting',
    'Hello Winzelle, the paint at my property is peeling.',
  ],
  [
    'Something else?',
    'other',
    "Hello Winzelle, I have a problem at my property that I can't put a name to.",
  ],
] as const

const ENDING = " I'll send a photo. My suburb is: "

beforeEach(() => {
  window.scrollBy = vi.fn()
})

afterEach(() => {
  cleanup()
  Reflect.deleteProperty(Element.prototype, 'getAnimations')
  Reflect.deleteProperty(document, 'timeline')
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

function renderBoard() {
  render(
    <PickStateProvider>
      <HomeBoard />
    </PickStateProvider>,
  )
}

function slipGroup(): HTMLElement {
  return screen.getByRole('group', { name: 'Or start from what you see:' })
}

function slip(label: string): HTMLElement {
  return within(slipGroup()).getByRole('button', { name: label })
}

function pressedSlips(): (string | null)[] {
  return within(slipGroup())
    .queryAllByRole('button', { pressed: true })
    .map((button) => button.textContent)
}

function status(): string | null | undefined {
  return document.querySelector('.wz-tray [role="status"]')?.textContent
}

function openedLine(label: string): string {
  return `Opened ${label}. Press the slip again to let it go; the work stays open.`
}

function openTradeName(): string | null | undefined {
  return document.querySelector('#wz-panel h3')?.textContent
}

function panelHref(): string | null | undefined {
  return document.getElementById('wz-panel-wa')?.getAttribute('href')
}

describe('Symptom slips', () => {
  it('stand in the tray between the helper line and the tiles', () => {
    renderBoard()
    const tray = document.querySelector('.wz-tray') as HTMLElement

    expect([...tray.children].map((child) => child.className)).toEqual([
      'wz-h2',
      'wz-tray-how',
      'wz-symptom-slips',
      'wz-tiles',
    ])
    const block = tray.querySelector('.wz-symptom-slips') as HTMLElement
    expect([...block.children].map((child) => child.textContent)).toEqual([
      'Or start from what you see:',
      SLIPS.map(([label]) => label).join(''),
      NONE_CHOSEN,
      'Or pick the kind of work:',
    ])
  })

  it('are five toggle buttons in a group named by the first lead, none pressed at load', () => {
    renderBoard()
    const buttons = within(slipGroup()).getAllByRole('button')

    expect(buttons.map((button) => button.textContent)).toEqual(
      SLIPS.map(([label]) => label),
    )
    for (const button of buttons) {
      expect(button.getAttribute('type')).toBe('button')
      expect(button.getAttribute('aria-pressed')).toBe('false')
    }
  })

  it('say what to do in a polite status line at load', () => {
    renderBoard()
    const line = document.querySelector('.wz-tray [role="status"]')

    expect(line?.getAttribute('aria-live')).toBe('polite')
    expect(line?.textContent).toBe(NONE_CHOSEN)
  })

  it.each(SLIPS)(
    '%s opens its trade, says so and puts its wording in the sheet link',
    (label, tradeId, message) => {
      renderBoard()

      fireEvent.click(slip(label))

      const trade = getTrade(tradeId)
      expect(pressedSlips()).toEqual([label])
      expect(openTradeName()).toBe(trade.label)
      expect(status()).toBe(openedLine(trade.label))
      expect(panelHref()).toBe(buildWhatsAppLink(`${message}${ENDING}`))
    },
  )

  it('let the chosen slip go on a second press and keep its trade open', () => {
    renderBoard()
    fireEvent.click(slip('Water coming in?'))

    fireEvent.click(slip('Water coming in?'))

    expect(pressedSlips()).toEqual([])
    expect(openTradeName()).toBe(getTrade('damp').label)
    expect(status()).toBe(NONE_CHOSEN)
  })

  it("start the new drawing's landing at the choosing press, not the dropping one", () => {
    renderBoard()
    const { animation, getAnimations } = stubLanding(1234)

    fireEvent.click(slip('Water coming in?'))

    expect(animation.startTime).toBe(1234)
    expect(getAnimations.mock.contexts).toEqual([
      document.querySelector('#wz-panel .wz-landing'),
    ])
    animation.startTime = null

    fireEvent.click(slip('Water coming in?'))

    expect(animation.startTime).toBeNull()
  })

  it('lose their press to a tile press', () => {
    renderBoard()
    fireEvent.click(slip('Water coming in?'))
    const tiles = screen.getByRole('group', { name: 'Kinds of work' })

    fireEvent.click(within(tiles).getByRole('button', { name: 'Paving' }))

    expect(pressedSlips()).toEqual([])
    expect(status()).toBe(NONE_CHOSEN)
  })

  it('carry no inline style in server output, which the CSP would refuse', () => {
    const markup = renderToStaticMarkup(
      <PickStateProvider>
        <SymptomSlips onPress={() => {}} />
      </PickStateProvider>,
    )

    expect(markup).toContain('wz-symptom-slip')
    expect(markup).not.toContain('style=')
  })
})
