// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { PickStateProvider } from '../pick-state.tsx'
import { Story } from './Story.tsx'

afterEach(cleanup)

const QUOTE =
  'Like Joshua crossing the Jordan, we are also faced with uncertainties but the Lord promised us that He will be with us all the way — we need to be “strong and courageous” (Josh 1:9) and He will never forsake us.'

function renderSignOff() {
  render(
    <PickStateProvider>
      <Story />
    </PickStateProvider>,
  )
  const signoff = screen.getByRole('complementary', { name: 'Sign-off' })
  return {
    signoff,
    quote: signoff.querySelector('blockquote')!,
    note: signoff.querySelector('.wz-signoff-note')!,
    slip: signoff.querySelector('[lang="af"]')!,
  }
}

describe('Sign-off', () => {
  it('quotes the family verbatim and signs the note', () => {
    const { signoff, quote, note } = renderSignOff()

    expect(quote.textContent).toBe(QUOTE)
    expect(note.contains(quote)).toBe(true)
    expect(
      note.contains(within(signoff).getByText('The Winzelle family')),
    ).toBe(true)
  })

  it('hides the ink rule from assistive technology', () => {
    const { note } = renderSignOff()

    const rule = note.querySelector('svg')
    expect(rule?.getAttribute('aria-hidden')).toBe('true')
    expect(rule?.getAttribute('focusable')).toBe('false')
  })

  it('puts the Afrikaans motto on a slip after the note, outside the quote', () => {
    const { quote, note, slip } = renderSignOff()

    expect(slip.textContent).toBe('Wees sterk en vasberade. Jos 1:9')
    expect(note.compareDocumentPosition(slip)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    )
    expect(quote.contains(slip)).toBe(false)
  })

  it('pins the story sheet and the note, not the aside or the slip', () => {
    const { signoff, note, slip } = renderSignOff()
    const sheet = screen.getByRole('article')

    expect(
      [sheet, note, signoff, slip].map((element) =>
        element.classList.contains('wz-pin'),
      ),
    ).toEqual([true, true, false, false])
  })
})

describe('sign-off.css', () => {
  const css = readFileSync(
    resolve(process.cwd(), 'src/next/sections/sign-off.css'),
    'utf8',
  )
  const zIndexOf = (selector: string) =>
    Number(
      css.match(new RegExp(`\\${selector} \\{[^}]*?z-index: (\\d+);`))?.[1],
    )

  it('keeps the note above the slip tucked under it', () => {
    expect(zIndexOf('.wz-signoff-note')).toBeGreaterThan(
      zIndexOf('.wz-signoff-slip'),
    )
  })
})
