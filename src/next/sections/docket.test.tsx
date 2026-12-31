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

import { HomeBoard } from '../NextPage.tsx'
import { PickStateProvider } from '../pick-state.tsx'
import { WorksDocket } from './WorksDocket.tsx'

const EMPTY_JOB = 'none yet, pick one below'
const ENDING = " I'll send a photo. My suburb is: "
const DEFAULT_MESSAGE = `Hello Winzelle, please come and look at a job at my property.${ENDING}`
const PAVING_MESSAGE = `Hello Winzelle, I need help with paving.${ENDING}`
const WATER_MESSAGE = `Hello Winzelle, water is coming in at my property.${ENDING}`
const OTHER_MESSAGE = `Hello Winzelle, I have a problem at my property that I can't put a name to.${ENDING}`
const SUBURB_MAX_LENGTH = 48

beforeEach(() => {
  window.scrollBy = vi.fn()
})

afterEach(cleanup)

function renderBoard() {
  render(
    <PickStateProvider>
      <HomeBoard />
    </PickStateProvider>,
  )
}

function docket(): HTMLElement {
  return screen.getByRole('group', { name: 'Works docket' })
}

function field(): HTMLInputElement {
  return within(docket()).getByRole('textbox', { name: 'Suburb' })
}

function type(suburb: string) {
  fireEvent.change(field(), { target: { value: suburb } })
}

function pressTile(label: string) {
  const tiles = screen.getByRole('group', { name: 'Kinds of work' })
  fireEvent.click(within(tiles).getByRole('button', { name: label }))
}

function pressSlip(label: string) {
  const slips = screen.getByRole('group', {
    name: 'Or start from what you see:',
  })
  fireEvent.click(within(slips).getByRole('button', { name: label }))
}

function clearButton(): HTMLElement | null {
  return within(docket()).queryByRole('button', { name: 'Clear' })
}

function job(): string | null | undefined {
  return docket().querySelector('[aria-live="polite"]')?.textContent
}

function carbonText(): string | null | undefined {
  return docket().querySelector('.wz-docket-message')?.textContent
}

function sentBy(link: Element | null): string | null {
  const href = link?.getAttribute('href')
  return href ? new URL(href).searchParams.get('text') : null
}

const heroMessage = () => sentBy(document.getElementById('wz-hero-wa'))

const whatsappLinks = () =>
  [...document.querySelectorAll('a[href^="https://wa.me/"]')].map(sentBy)

const STATES = [
  {
    name: 'nothing picked',
    reach: () => {},
    job: EMPTY_JOB,
    message: DEFAULT_MESSAGE,
  },
  {
    name: 'a trade',
    reach: () => pressTile('Paving'),
    job: 'Paving',
    message: PAVING_MESSAGE,
  },
  {
    name: 'a slip',
    reach: () => pressSlip('Water coming in?'),
    job: 'Water coming in? (Damp, leaks and waterproofing)',
    message: WATER_MESSAGE,
  },
  {
    name: "a slip whose label is its trade's",
    reach: () => pressSlip('Something else?'),
    job: 'Something else?',
    message: OTHER_MESSAGE,
  },
]

describe('Works docket', () => {
  it.each(STATES)('names the job and copies the message for $name', (state) => {
    renderBoard()

    state.reach()

    expect(job()).toBe(state.job)
    expect(carbonText()).toBe(state.message)
    expect(carbonText()).toBe(heroMessage())

    type('Walmer')

    expect(carbonText()).toBe(`${state.message}Walmer`)
    expect(carbonText()).toBe(heroMessage())
  })

  it('keeps the two lines of the bar apart in its text', () => {
    renderBoard()

    expect(docket().querySelector('p')?.textContent).toBe(
      'Works docket what your WhatsApp will say',
    )
  })

  it('links the empty job row to the tray heading', () => {
    renderBoard()

    const link = within(docket()).getByRole('link', { name: EMPTY_JOB })

    expect(link.getAttribute('href')).toBe('#wz-what-title')
    expect(document.getElementById('wz-what-title')).not.toBeNull()
    expect(clearButton()).toBeNull()
  })

  it('keeps one job value element as its content changes', () => {
    renderBoard()
    const value = docket().querySelector('[aria-live="polite"]')

    pressTile('Paving')

    expect(docket().querySelector('[aria-live="polite"]')).toBe(value)
  })

  it('clears the job and keeps the typed suburb', () => {
    renderBoard()
    pressSlip('Water coming in?')
    type('Walmer')
    expect(screen.queryByText('For example')).toBeNull()
    expect(clearButton()?.getAttribute('type')).toBe('button')

    fireEvent.click(clearButton()!)

    expect(job()).toBe(EMPTY_JOB)
    expect(clearButton()).toBeNull()
    expect(screen.getByText('For example')).not.toBeNull()
    expect(field().value).toBe('Walmer')
    expect(carbonText()).toBe(`${DEFAULT_MESSAGE}Walmer`)
    expect(carbonText()).toBe(heroMessage())
  })

  it('trims the suburb in the links and leaves the field as typed', () => {
    renderBoard()

    type('  Sunridge Park  ')

    expect(field().value).toBe('  Sunridge Park  ')
    expect(whatsappLinks().length).toBeGreaterThan(0)
    for (const message of whatsappLinks())
      expect(message).toMatch(/My suburb is: Sunridge Park$/)
  })

  it('caps a suburb set past the maximum length', () => {
    renderBoard()

    type('a'.repeat(SUBURB_MAX_LENGTH + 12))

    expect(field().maxLength).toBe(SUBURB_MAX_LENGTH)
    expect(field().value).toBe('a'.repeat(SUBURB_MAX_LENGTH))
  })

  it('drops an emoji the cap would cut in half', () => {
    renderBoard()
    const before = 'a'.repeat(SUBURB_MAX_LENGTH - 1)

    type(`${before}😀`)

    expect(field().value).toBe(before)
    expect(heroMessage()).toBe(`${DEFAULT_MESSAGE}${before}`)
  })

  it('keeps an emoji that ends at the maximum length', () => {
    renderBoard()
    const whole = `${'a'.repeat(SUBURB_MAX_LENGTH - 2)}😀`

    type(whole)

    expect(field().value).toBe(whole)
  })

  const LONE_SURROGATES = [
    ['high', '\uD83D'],
    ['low', '\uDE00'],
  ].flatMap(([half, surrogate]) => [
    [half, 'at the start', `${surrogate}Walmer`],
    [half, 'in the middle', `Wal${surrogate}mer`],
    [half, 'at the end', `Walmer${surrogate}`],
  ])

  it.each(LONE_SURROGATES)(
    'drops a lone %s surrogate %s',
    (_half, _place, typed) => {
      renderBoard()

      type(typed!)

      expect(field().value).toBe('Walmer')
      expect(heroMessage()).toBe(`${DEFAULT_MESSAGE}Walmer`)
      expect(carbonText()).toBe(heroMessage())
    },
  )

  it('shows markup typed into the field as text', () => {
    renderBoard()

    type('<b>x</b>')

    expect(carbonText()).toBe(`${DEFAULT_MESSAGE}<b>x</b>`)
    expect(docket().querySelector('b')).toBeNull()
  })

  it('has one suburb field, labelled, described and hinted', () => {
    renderBoard()

    expect(screen.getAllByRole('textbox', { name: 'Suburb' })).toHaveLength(1)
    expect(field().placeholder).toBe('your suburb')
    expect(field().autocomplete).toBe('address-level2')
    const hint = document.getElementById(
      field().getAttribute('aria-describedby')!,
    )
    expect(hint?.textContent).toBe(
      'Or type it in WhatsApp. Add your photo there.',
    )
  })

  it('renders on the server without a style attribute', () => {
    const markup = renderToStaticMarkup(
      <PickStateProvider>
        <WorksDocket />
      </PickStateProvider>,
    )

    expect(markup).toContain('Works docket')
    expect(markup).not.toContain('style=')
  })
})
