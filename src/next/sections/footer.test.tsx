// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import { Footer } from './Footer.tsx'

afterEach(cleanup)

function renderFooter() {
  render(<Footer />)
  return screen.getByRole('contentinfo')
}

describe('Footer title block', () => {
  it('opens the footer: decorative logo, sign-written lettering, then the dial', () => {
    const footer = renderFooter()

    const head = footer.querySelector('.wz-ft-head')
    expect(head).toBe(footer.querySelector('.wz-wrap')?.firstElementChild)
    expect([...(head?.children ?? [])].map((part) => part.className)).toEqual([
      'wz-ft-logo',
      'wz-ft-lettering',
      'wz-ft-dial',
    ])
    const logo = head?.querySelector('img')
    expect(
      ['alt', 'width', 'height'].map((name) => logo?.getAttribute(name)),
    ).toEqual(['', '84', '84'])
    expect(
      [...(head?.querySelectorAll('.wz-ft-lettering p') ?? [])].map(
        (line) => line.textContent,
      ),
    ).toEqual([
      'Building work by',
      'Winzelle Projects',
      'Family-run. NHBRC registered. Free consultations and quotes.',
    ])
  })

  it('paints the only tel: link of the footer in the dial, under "Phone"', () => {
    const footer = renderFooter()

    const calls = footer.querySelectorAll('a[href^="tel:"]')
    expect(calls).toHaveLength(1)
    expect(calls[0].getAttribute('href')).toBe('tel:+27828781557')
    expect(calls[0].textContent).toBe('082 878 1557')
    expect(
      calls[0].closest('.wz-ft-dial')?.firstElementChild?.textContent,
    ).toBe('Phone')
  })

  it('leaves the grid three cells: two field lists and the page nav', () => {
    const footer = renderFooter()

    const cells = [...(footer.querySelector('.wz-ft-grid')?.children ?? [])]
    expect(cells.map((cell) => cell.tagName)).toEqual(['DL', 'DL', 'NAV'])
    expect(
      cells
        .slice(0, 2)
        .map((list) =>
          [...list.querySelectorAll('dt')].map((term) => term.textContent),
        ),
    ).toEqual([
      ['Address', 'Area'],
      ['Email', 'Facebook'],
    ])
    const nav = within(footer).getByRole('navigation', { name: 'On this page' })
    expect(within(nav).getAllByRole('link')).toHaveLength(4)
  })
})
