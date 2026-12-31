// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'

import { getTrade, opening } from '../../content/next/index.ts'
import { HomeBoard, NextPage } from '../NextPage.tsx'
import { PickStateProvider, usePickState } from '../pick-state.tsx'
import { buildWhatsAppLink, defaultMessage, tradeMessage } from '../whatsapp.ts'
import { LightboxProvider } from './Lightbox.tsx'
import { NhbrcSeal, OpeningScreen } from './OpeningScreen.tsx'

afterEach(cleanup)

const FOCUSABLE = 'a[href], button, input, select, textarea, [tabindex]'

function renderOpening() {
  return render(
    <PickStateProvider>
      <LightboxProvider>
        <OpeningScreen
          whatsappHref={buildWhatsAppLink(defaultMessage())}
          currentSectionId={null}
        />
      </LightboxProvider>
    </PickStateProvider>,
  )
}

describe('OpeningScreen', () => {
  it('holds the headline sheet: h1, line of trades, actions and the free note', () => {
    const { container } = renderOpening()

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'We fix, maintain and build in Port Elizabeth.',
      }),
    ).toBeDefined()
    expect(
      screen.getByText(
        'Paving, walls, roofs, waterproofing, painting, kitchens, and small plumbing and electrical jobs, for homes, body corporates and small businesses.',
      ),
    ).toBeDefined()

    const whatsapp = screen.getByRole('link', { name: 'WhatsApp us a photo' })
    expect(whatsapp.id).toBe('wz-hero-wa')
    expect(whatsapp.getAttribute('href')).toBe(
      buildWhatsAppLink(defaultMessage()),
    )
    expect(whatsapp.getAttribute('target')).toBe('_blank')
    expect(whatsapp.getAttribute('rel')).toBe('noopener')

    const phones = screen.getAllByRole('link', { name: '082 878 1557' })
    expect(phones.map((link) => link.getAttribute('href'))).toEqual([
      'tel:+27828781557',
      'tel:+27828781557',
    ])
    expect(container.querySelector('.wz-free')?.textContent).toBe(
      'The visit and the quote are free.',
    )
  })

  it('names who and where in its own line at the head of the subtitle', () => {
    const { container } = renderOpening()

    const who = container.querySelector('.wz-title-sub > span.wz-who')
    expect(who?.textContent).toBe(
      'A family business working across Port Elizabeth (Gqeberha) and most of Nelson Mandela Bay.',
    )
    expect(who?.parentElement?.textContent).toContain('Bay. Paving, walls,')
  })

  it('orders the action, the phone line, the pinned free visit slip and the Meta note', () => {
    const { container } = renderOpening()

    const actions = [...(container.querySelector('.wz-act')?.children ?? [])]
    expect(actions.map((action) => action.getAttribute('class'))).toEqual([
      'wz-whatsapp',
      'wz-act-phone',
      'wz-free wz-pin',
      'wz-meta-note',
    ])
    const stroke = actions[2].querySelector('.wz-free-word > svg')
    expect(stroke?.getAttribute('aria-hidden')).toBe('true')
    expect(stroke?.getAttribute('focusable')).toBe('false')
  })

  it('notes beside the opening actions that WhatsApp is run by Meta', () => {
    renderOpening()

    const note = screen.getByText('WhatsApp is run by Meta.')
    expect(note.className).toBe('wz-meta-note')
    expect(note.closest('.wz-headline')).not.toBeNull()
    expect(
      screen.getByRole('link', { name: 'WhatsApp us a photo' }).textContent,
    ).toBe('WhatsApp us a photo')
  })

  it('shows the NHBRC stamp as registered, with the number from its slot', () => {
    renderOpening()

    const seal = screen.getByRole('img', { name: /^Stamp: NHBRC registered/ })
    expect(seal.textContent).toBe(
      `registeredhome builderNHBRC${opening.nhbrcNumber}`,
    )
  })

  it('renders no registration-number line while the slot is empty', () => {
    render(<NhbrcSeal nhbrcNumber="" />)

    const seal = screen.getByRole('img', { name: 'Stamp: NHBRC registered' })
    expect(seal.textContent).toBe('registeredhome builderNHBRC')
  })

  it('shows and names the registration number once one is set', () => {
    render(<NhbrcSeal nhbrcNumber="0000000000" />)

    const seal = screen.getByRole('img', {
      name: 'Stamp: NHBRC registered, registration number 0000000000',
    })
    expect(seal.textContent).toBe('registeredhome builderNHBRC0000000000')
    // Its own small type, so ten digits fit inside the inner ring.
    expect(seal.querySelector('.wz-seal-number')?.textContent).toBe(
      '0000000000',
    )
  })

  it('pins the four opening prints with alt text, captions and AVIF/WebP sources', () => {
    const { container } = renderOpening()

    const prints = [...container.querySelectorAll('.wz-cluster figure')]
    expect(prints.map((print) => print.querySelector('img')?.alt)).toEqual([
      'A new concrete apron and ramp at the door and gate of a face-brick building',
      'A tiled roof with the verge and ridge freshly painted red, beside a chimney',
      'An L-shaped kitchenette with timber counters, white cupboards and black handles',
      'A curved wall with a glass-block window, waterproofed and painted',
    ])
    expect(
      prints.map((print) => print.querySelector('figcaption')?.textContent),
    ).toEqual([
      'Concrete apron and ramp, Westering, August 2025',
      'Roof verge and ridge painted, Charlo, July 2025',
      'Kitchenette fitted, Sunridge Park, January 2026',
      'Exterior waterproofing and paint, Newton Park, June 2025',
    ])
    for (const print of prints) {
      const caption = print.querySelector('figcaption')?.textContent
      const opener = print.querySelector('button.wz-print-open')
      expect(opener?.getAttribute('aria-label')).toBe(`Open photo: ${caption}`)
      expect(opener?.querySelector('img')).not.toBeNull()
    }

    const roof = prints[1]
    expect(roof.classList.contains('wz-opening-roof-verge-paint')).toBe(true)
    expect(
      roof.querySelector('source[type="image/avif"]')?.getAttribute('srcset'),
    ).toBe(
      '/content/images/work/roof-verge-paint-800.avif 800w, /content/images/work/roof-verge-paint.avif 1050w',
    )

    for (const print of prints) {
      const sets = [
        print.querySelector('source')?.getAttribute('srcset'),
        print.querySelector('img')?.getAttribute('srcset'),
      ]
      for (const candidate of sets.join(', ').split(', ')) {
        const url = candidate.split(' ')[0]
        expect(existsSync(join(process.cwd(), 'public', url))).toBe(true)
      }
    }
  })

  it('crops the roof print to the top of the photo so the lifted tile stays out of frame', () => {
    const css = readFileSync(
      resolve(process.cwd(), 'src/next/sections/sections.css'),
      'utf8',
    )
    const roofRule = css.slice(css.indexOf('.wz-opening-roof-verge-paint {'))
    expect(roofRule.slice(0, roofRule.indexOf('}'))).toMatch(
      /--ar: 8 \/ 5;\s+--op: 50% 0%;/,
    )
  })
})

describe('Paper finish', () => {
  function serverPage(): HTMLElement {
    const root = document.createElement('div')
    root.innerHTML = renderToString(<NextPage />)
    return root
  }

  it('server-renders one noise filter and a hidden grain under the headline and every tile', () => {
    const page = serverPage()

    expect(page.querySelectorAll('#wz-paper-noise')).toHaveLength(1)
    const hosts = [...page.querySelectorAll('.wz-headline, .wz-tile')]
    expect(hosts).toHaveLength(11)
    for (const host of hosts) {
      const grain = host.firstElementChild
      expect(grain?.getAttribute('class')).toBe('wz-grain')
      expect(grain?.getAttribute('aria-hidden')).toBe('true')
      expect(grain?.querySelector('rect')?.getAttribute('filter')).toBe(
        'url(#wz-paper-noise)',
      )
    }
    expect(page.querySelector('[style]')).toBeNull()
  })

  function stylesRule(selector: string): string {
    const css = readFileSync(resolve(process.cwd(), 'src/styles.css'), 'utf8')
    const rule = css.slice(css.indexOf(`\n${selector} {`))
    return rule.slice(0, rule.indexOf('\n}')).replace(/\s+/g, ' ')
  }

  it('lightens the four shadows on the home page only', () => {
    const home = stylesRule('.wz-home')

    expect(home).toContain(
      '--shadow-wz-note: 0 1px 2px rgba(16, 38, 58, 0.13), 4px 7px 13px -3px rgba(16, 38, 58, 0.22);',
    )
    expect(home).toContain(
      '--shadow-wz-sheet: 0 2px 4px rgba(16, 38, 58, 0.14), 10px 16px 30px -8px rgba(16, 38, 58, 0.28);',
    )
    expect(home).toContain(
      '--shadow-wz-print: 0 0 0 1px rgba(16, 38, 58, 0.06), 0 1.5px 2.5px rgba(16, 38, 58, 0.16), 6px 10px 17px -5px rgba(16, 38, 58, 0.28);',
    )
    expect(home).toContain(
      '--shadow-wz-raised: 0 0 0 1px rgba(16, 38, 58, 0.06), 0 3px 5px rgba(16, 38, 58, 0.17), 11px 19px 28px -7px rgba(16, 38, 58, 0.34);',
    )
    // The not-found sheet reads the @theme value.
    expect(stylesRule('@theme static')).toContain(
      '--shadow-wz-sheet: 0 1px 2px rgba(16, 38, 58, 0.16), 10px 18px 36px -10px rgba(16, 38, 58, 0.34);',
    )
  })
})

function PickRoofs() {
  const { pick } = usePickState()
  return (
    <button type="button" onClick={() => pick('roofs')}>
      pick roofs
    </button>
  )
}

describe('NextPage opening', () => {
  it('puts the opening WhatsApp action first in the Tab order, after only the hidden sticky bar', () => {
    const { container } = render(<NextPage />)

    const focusables = [...container.querySelectorAll(FOCUSABLE)]
    const firstOutsideSticky = focusables.find(
      (element) => !element.closest('#wz-sticky'),
    )
    expect(firstOutsideSticky?.id).toBe('wz-hero-wa')
    expect(firstOutsideSticky?.closest('main')).not.toBeNull()
  })

  it('makes the visible header the one banner, with distinct navigation names and no inline styles', () => {
    const { container } = render(<NextPage />)

    // Inside main a header element is no banner, so the role is explicit;
    // the sticky bar, hidden at load, is no landmark.
    const banners = [...container.querySelectorAll('header, [role="banner"]')]
    expect(banners.map((banner) => banner.className)).toEqual(['wz-header'])
    expect(banners[0].getAttribute('role')).toBe('banner')
    expect(screen.getByRole('banner')).toBe(banners[0])
    expect(screen.getAllByRole('navigation')).toHaveLength(2)
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeDefined()
    expect(
      screen.getByRole('navigation', { name: 'On this page' }),
    ).toBeDefined()
    expect(container.querySelector('[style]')).toBeNull()
  })

  it('names the picked trade in the opening and sticky WhatsApp messages', () => {
    render(
      <PickStateProvider>
        <HomeBoard />
        <PickRoofs />
      </PickStateProvider>,
    )
    const hero = document.getElementById('wz-hero-wa') as HTMLElement
    const sticky = within(
      document.getElementById('wz-sticky') as HTMLElement,
    ).getByText('WhatsApp us')
    const defaultHref = buildWhatsAppLink(defaultMessage())
    expect(hero.getAttribute('href')).toBe(defaultHref)
    expect(sticky.getAttribute('href')).toBe(defaultHref)

    act(() => {
      screen.getByRole('button', { name: 'pick roofs' }).click()
    })

    const roofsHref = buildWhatsAppLink(tradeMessage(getTrade('roofs')))
    expect(hero.getAttribute('href')).toBe(roofsHref)
    expect(sticky.getAttribute('href')).toBe(roofsHref)
    expect(hero.textContent).toBe('WhatsApp us a photo')
    expect(sticky.textContent).toBe('WhatsApp us')
  })
})
