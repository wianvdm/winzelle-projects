// @vitest-environment jsdom
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { StrictMode } from 'react'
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
  BUSINESS,
  mapSuburbs,
  type MapSelection,
  type MapSuburb,
} from '../../content/next/map-copy.ts'
import { ContactMap } from './ContactMap.tsx'
import type { BayMap, BayMapSettings } from './loadMap.ts'

const loader = vi.hoisted(() => ({
  loads: 0,
  broken: false,
  createBayMap: vi.fn(),
}))

vi.mock('./loadMap.ts', () => ({
  // Read once per import() of ContactMap's.
  get createBayMap() {
    loader.loads += 1
    if (loader.broken) throw new Error('chunk not loaded')
    return loader.createBayMap
  },
}))

const COLUMN_QUERY = '(max-width: 1099px)'
const DIRECTIONS_URL =
  'https://www.openstreetmap.org/directions?to=-33.9616%2C25.4920'
const BAY_STATUS =
  'Press a suburb above, or its dot on the map. The map goes there and pins our photos from it. The Winzelle pin gives our address and directions.'
const SHOW_NOTE = 'The full map loads from OpenStreetMap when you press it.'
const FAILED_NOTE = 'The map did not load. Try again, or use the directions.'

/* ---- The window: its width, its scroll and the key's layout ---- */

let oneColumn = false
let mediaListeners: Array<() => void> = []
let resizeObservers: Array<() => void> = []
let keyWidth = 0
let bayTop = 200
let fonts = new EventTarget()
const scrollBy = vi.fn()

const COMPUTER_KEY_WIDTH = 740
const PHONE_KEY_WIDTH = 330
const CHARACTER_WIDTH = 8
const TAG_PADDING = 24
const TAG_GAP = 6
const ROW_HEIGHT = 38

/** Lays the key's visible items out in rows, as the stylesheet's flex box does. */
function flowTop(target: HTMLElement): number {
  const run = target.closest('.wz-key-run')
  if (!run || target.hidden) return 0
  const more = run.querySelector<HTMLElement>('.wz-key-more')!
  const items = [...run.querySelectorAll<HTMLElement>('li'), more].filter(
    (item) => !item.hidden,
  )
  let left = 0
  let row = 0
  for (const item of items) {
    const width = item.textContent.length * CHARACTER_WIDTH + TAG_PADDING
    const breaks = item === more && more.ariaExpanded === 'true'
    if (left > 0 && (breaks || left + width > keyWidth)) {
      left = 0
      row += 1
    }
    if (item === target) return row * ROW_HEIGHT
    left += width + TAG_GAP
  }
  return 0
}

function stubProperty(name: string, read: (element: HTMLElement) => number) {
  Object.defineProperty(HTMLElement.prototype, name, {
    configurable: true,
    get(this: HTMLElement) {
      return read(this)
    },
  })
}

beforeEach(() => {
  oneColumn = false
  mediaListeners = []
  resizeObservers = []
  keyWidth = 0
  bayTop = 200
  fonts = new EventTarget()
  loader.loads = 0
  loader.broken = false
  scrollBy.mockClear()
  vi.stubGlobal('scrollBy', scrollBy)
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query === COLUMN_QUERY && oneColumn
    },
    addEventListener: (_type: string, listener: () => void) =>
      mediaListeners.push(listener),
    removeEventListener: (_type: string, listener: () => void) => {
      mediaListeners = mediaListeners.filter((other) => other !== listener)
    },
  }))
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private readonly notify: () => void
      constructor(notify: () => void) {
        this.notify = notify
      }
      observe() {
        resizeObservers.push(this.notify)
      }
      disconnect() {
        resizeObservers = resizeObservers.filter(
          (other) => other !== this.notify,
        )
      }
    },
  )
  Object.defineProperty(document, 'fonts', { configurable: true, value: fonts })
  stubProperty('offsetTop', flowTop)
  stubProperty('clientWidth', (element) =>
    element.classList.contains('wz-key-run') ? keyWidth : 0,
  )
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() =>
    DOMRect.fromRect({ y: bayTop, width: 740, height: 440 }),
  )
})

afterEach(() => {
  cleanup()
  loader.createBayMap.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(document, 'fonts')
  Reflect.deleteProperty(HTMLElement.prototype, 'offsetTop')
  Reflect.deleteProperty(HTMLElement.prototype, 'clientWidth')
})

/* ---- The map chunk ---- */

interface FakeMap extends BayMap {
  settings: BayMapSettings
  calls: string[]
  failTiles(): Promise<void>
}

const maps: FakeMap[] = []

function fakeMap(container: HTMLElement, settings: BayMapSettings): FakeMap {
  const calls: string[] = []
  let rejectTiles = (_error: Error) => {}
  function drawNote(selection: MapSelection) {
    container.replaceChildren()
    if (selection !== BUSINESS) return
    container.innerHTML =
      '<div class="wz-map-business"><span class="wz-map-business-links"><a href="#directions">Get directions</a><a href="#google">Open in Google Maps</a></span></div>'
  }
  return {
    settings,
    calls,
    show(selection, move) {
      const back = settings.backButton.hidden ? 'no back' : 'back'
      calls.push(
        `show ${selection}${move?.animate === false ? ' at once' : ''} (${back})`,
      )
      drawNote(selection)
    },
    goLive() {
      calls.push('goLive')
      // As Leaflet's keyboard handler does.
      container.tabIndex = 0
      return new Promise((_resolve, reject) => {
        rejectTiles = reject
      })
    },
    remove() {
      calls.push('remove')
      container.replaceChildren()
    },
    failTiles: () => act(async () => rejectTiles(new Error('no tiles'))),
  }
}

beforeEach(() => {
  maps.length = 0
  loader.createBayMap.mockImplementation(
    (container: HTMLElement, settings: BayMapSettings) => {
      const map = fakeMap(container, settings)
      maps.push(map)
      return map
    },
  )
})

/* ---- What the tests look at ---- */

const one = (selector: string) => {
  const found = document.querySelector<HTMLElement>(selector)
  if (!found) throw new Error(`nothing matches ${selector}`)
  return found
}
const bay = () => one('.wz-map-bay')
const more = () => one('.wz-key-more')
const show = () => screen.getByRole('button', { name: 'Show the map' })
const back = () => one('.wz-map-back')
const business = () => one('.wz-key-business')
const status = () => one('.wz-map-status').textContent
const tags = () => [...document.querySelectorAll<HTMLElement>('.wz-key-tag')]
const tag = (name: string) => {
  const found = tags().find((entry) => entry.textContent.startsWith(name))
  if (!found) throw new Error(`no tag for ${name}`)
  return found
}
const shownTags = () => tags().filter((entry) => !entry.closest('[hidden]'))
const pressed = () =>
  [...document.querySelectorAll('.wz-map-key [aria-pressed="true"]')].map(
    (entry) => entry.textContent,
  )
const summary = (link: HTMLElement) => [
  link.textContent,
  link.getAttribute('href'),
  link.getAttribute('target'),
  link.getAttribute('rel'),
]

/** Lets ContactMap's import() of the mocked chunk, and what follows it, finish. */
const settle = () =>
  act(async () => {
    await import('./loadMap.ts')
    await new Promise((done) => setTimeout(done))
  })

async function renderMap(suburbs?: MapSuburb[]) {
  const view = render(<ContactMap suburbs={suburbs} />)
  await settle()
  return view
}

/** A press as a browser makes it: the button takes focus first. */
function press(button: HTMLElement) {
  button.focus()
  fireEvent.click(button)
}

async function changeWidth(toOneColumn: boolean) {
  oneColumn = toOneColumn
  act(() => mediaListeners.forEach((listener) => listener()))
  await settle()
}

function resizeKey(width: number) {
  keyWidth = width
  act(() => resizeObservers.forEach((notify) => notify()))
}

function manySuburbs(count: number): MapSuburb[] {
  return Array.from({ length: count }, (_, index) => ({
    ...mapSuburbs[0],
    name: `Suburb ${String(index + 1).padStart(2, '0')}`,
  }))
}

describe('the print before a press', () => {
  it('has its parts in order', async () => {
    await renderMap()

    const print = one('.wz-map-print')
    expect(print.className).toBe('wz-map-print wz-pin wz-pin-print')
    expect([...print.children].map((part) => part.className)).toEqual([
      'wz-map-head',
      'wz-map-frame',
      'wz-map-show',
      'wz-map-key',
      'wz-map-status',
      'wz-map-caption',
    ])
    expect(
      screen.getByRole('heading', { level: 3, name: /.*/ }).textContent,
    ).toBe('Where our photos are from')
    expect(one('.wz-map-lead').textContent).toBe(
      'The suburbs our photos are from, not everywhere we work. Press one and the map goes there. Edges are drawn for 7 of 9 suburbs; Charlo and Fairview show a soft patch.',
    )
    expect(status()).toBe(BAY_STATUS)
    expect(one('.wz-map-status').getAttribute('aria-live')).toBe('polite')
  })

  it('keeps the map out of the tab order and unnamed', async () => {
    await renderMap()

    expect(bay().getAttribute('tabindex')).toBe('-1')
    expect(bay().hasAttribute('role')).toBe(false)
    expect(bay().hasAttribute('aria-label')).toBe(false)
  })

  it('says at the button that the full map loads from OpenStreetMap', async () => {
    await renderMap()

    expect(show().getAttribute('aria-describedby')).toBe('wz-map-note')
    expect(one('#wz-map-note').textContent).toBe(SHOW_NOTE)
    expect(one('#wz-map-note').hasAttribute('data-live')).toBe(false)
    expect(back().hidden).toBe(true)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('credits OpenStreetMap and the census, and links the directions', async () => {
    await renderMap()

    const [directions, copyright] = within(one('.wz-map-caption')).getAllByRole(
      'link',
    )
    expect(summary(directions)).toEqual([
      '10 King Place: get directions',
      DIRECTIONS_URL,
      '_blank',
      'noopener',
    ])
    expect(summary(copyright)).toEqual([
      '© OpenStreetMap contributors',
      'https://www.openstreetmap.org/copyright',
      '_blank',
      'noopener',
    ])
    expect(one('.wz-map-osm-credit').textContent).toBe(
      'Map: © OpenStreetMap contributors',
    )
    expect(one('.wz-map-edge-credit').hidden).toBe(false)
    expect(one('.wz-map-edge-credit').textContent).toBe(
      'Suburb edges: Statistics South Africa, Census 2011 (copy from UCT Libraries), simplified by Winzelle.',
    )
  })

  it('leaves the census credit out when no suburb has an edge', async () => {
    await renderMap(mapSuburbs.map((suburb) => ({ ...suburb, edgeArea: null })))

    expect(one('.wz-map-edge-credit').hidden).toBe(true)
  })

  it('names every suburb with its photo count, and the business after them', async () => {
    await renderMap()

    const list = screen.getByRole('list', {
      name: 'Suburbs from our job photos',
    })
    expect(list.id).toBe('wz-key-list')
    expect(list.getAttribute('role')).toBe('list')
    expect(
      within(list)
        .getAllByRole('button')
        .map((entry) => entry.textContent),
    ).toEqual(
      mapSuburbs.map(({ name, photos }) => {
        const unit = photos.length === 1 ? 'photo' : 'photos'
        const about = name === 'Fairview' ? ' (about)' : ''
        return `${name} ${photos.length} ${unit}${about}`
      }),
    )
    expect(more().getAttribute('aria-controls')).toBe('wz-key-list')
    expect(list.contains(more())).toBe(false)
    expect(business().textContent).toBe('Winzelle, 10 King Place')
    expect(pressed()).toEqual([])
  })
})

describe('loading the map', () => {
  it('loads once, on the Bay view, and asks for no tile', async () => {
    const { rerender } = await renderMap()
    rerender(<ContactMap />)
    await settle()

    expect(loader.loads).toBe(1)
    expect(maps).toHaveLength(1)
    expect(maps[0].calls).toEqual(['show null at once (no back)'])
    expect(loader.createBayMap.mock.calls[0][0]).toBe(bay())
    expect(maps[0].settings).toMatchObject({
      phone: false,
      touchFirst: false,
      suburbs: mapSuburbs,
    })
    // Apart: a deep comparison of an element never ends.
    expect(maps[0].settings.backButton).toBe(back())
  })

  it('keeps a press made before the map is there', async () => {
    render(<ContactMap />)
    press(tag('Walmer'))
    expect(maps).toHaveLength(0)
    expect(pressed()).toEqual([tag('Walmer').textContent])

    await settle()

    expect(maps[0].calls).toEqual(['show Walmer at once (back)'])
    expect(document.activeElement).toBe(tag('Walmer'))
  })

  it('focuses the directions of a business press made before the map is there', async () => {
    render(<ContactMap />)
    press(business())
    await settle()

    expect(document.activeElement?.textContent).toBe('Get directions')
  })

  it('leaves focus alone when the visitor has moved on by then', async () => {
    const elsewhere = document.createElement('input')
    document.body.append(elsewhere)
    render(<ContactMap />)
    press(business())
    press(show())
    elsewhere.focus()
    scrollBy.mockClear()
    bayTop = 0
    await settle()

    expect(maps[0].calls).toEqual(['show business at once (back)', 'goLive'])
    expect(document.activeElement).toBe(elsewhere)
    expect(scrollBy).not.toHaveBeenCalled()
    elsewhere.remove()
  })

  it('makes one map when its effects run twice', async () => {
    render(
      <StrictMode>
        <ContactMap />
      </StrictMode>,
    )
    press(tag('Central'))
    await settle()

    expect(maps).toHaveLength(1)
    expect(maps[0].calls).toEqual(['show Central at once (back)'])
  })

  it('takes the map down on unmount, also while it loads', async () => {
    const loaded = await renderMap()
    loaded.unmount()
    expect(maps[0].calls.at(-1)).toBe('remove')
    expect(resizeObservers).toEqual([])
    expect(mediaListeners).toEqual([])

    render(<ContactMap />).unmount()
    await settle()
    expect(maps).toHaveLength(1)
  })
})

describe('pressing an entry', () => {
  it('shows the suburb, then puts the Bay back on a second press', async () => {
    await renderMap()

    press(tag('Central'))
    expect(maps[0].calls.at(-1)).toBe('show Central (back)')
    expect(pressed()).toEqual([tag('Central').textContent])
    expect(one('.wz-map-status-name').textContent).toBe('Central')
    expect(status()).toMatch(/^Central · .*the city centre\.$/)
    expect(back().hidden).toBe(false)

    press(tag('Central'))
    expect(maps[0].calls.at(-1)).toBe('show null (no back)')
    expect(pressed()).toEqual([])
    expect(status()).toBe(BAY_STATUS)
    expect(back().hidden).toBe(true)
    expect(document.activeElement).toBe(tag('Central'))
  })

  it('moves from one suburb straight to the next', async () => {
    await renderMap()
    press(tag('Central'))
    press(tag('Walmer'))

    expect(maps[0].calls.slice(1)).toEqual([
      'show Central (back)',
      'show Walmer (back)',
    ])
    expect(pressed()).toEqual([tag('Walmer').textContent])
  })

  it('jumps the map clear of the sticky bar only when it is under it', async () => {
    await renderMap()
    bayTop = 86
    press(tag('Central'))
    expect(scrollBy).not.toHaveBeenCalled()

    bayTop = 40
    press(tag('Walmer'))
    expect(scrollBy.mock.calls).toEqual([[{ top: -46, behavior: 'instant' }]])
  })

  it('shows the suburb whose dot was pressed and leaves focus where it is', async () => {
    await renderMap()
    show().focus()

    act(() => maps[0].settings.onSelect('Lorraine'))

    expect(maps[0].calls.at(-1)).toBe('show Lorraine (back)')
    expect(pressed()).toEqual([tag('Lorraine').textContent])
    expect(document.activeElement).toBe(show())
  })

  it('jumps the map clear of the sticky bar on a dot or pin press too', async () => {
    await renderMap()
    bayTop = 40

    act(() => maps[0].settings.onSelect('Lorraine'))
    expect(scrollBy.mock.calls).toEqual([[{ top: -46, behavior: 'instant' }]])

    act(() => maps[0].settings.onSelect(BUSINESS))
    expect(scrollBy).toHaveBeenCalledTimes(2)
  })

  it('focuses "Get directions" on a business press, and the entry on the next', async () => {
    await renderMap()

    press(business())
    expect(maps[0].calls.at(-1)).toBe('show business (back)')
    expect(status()).toBe(
      'Winzelle · 10 King Place, Ben Kamma, Port Elizabeth, 6025.',
    )
    expect(document.activeElement?.textContent).toBe('Get directions')

    press(business())
    expect(maps[0].calls.at(-1)).toBe('show null (no back)')
    expect(document.activeElement).toBe(business())
  })
})

describe('going back to the Bay', () => {
  it('returns focus to the entry from "Back to the whole Bay"', async () => {
    await renderMap()
    press(tag('Westering'))

    press(screen.getByRole('button', { name: 'Back to the whole Bay' }))

    expect(maps[0].calls.at(-1)).toBe('show null (no back)')
    expect(document.activeElement).toBe(tag('Westering'))
  })

  it('returns focus to the entry on Escape anywhere in the print', async () => {
    await renderMap()
    press(business())

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' })

    expect(maps[0].calls.at(-1)).toBe('show null (no back)')
    expect(document.activeElement).toBe(business())
  })

  it('ignores Escape on the Bay view, and other keys', async () => {
    await renderMap()
    fireEvent.keyDown(show(), { key: 'Escape' })
    press(tag('Central'))
    fireEvent.keyDown(tag('Central'), { key: 'Enter' })

    expect(maps[0].calls).toHaveLength(2)
  })

  it('returns focus to the more button when the entry is hidden behind it', async () => {
    keyWidth = PHONE_KEY_WIDTH
    await renderMap()
    act(() => maps[0].settings.onSelect('Westering'))
    expect(tag('Westering').closest('li')?.hidden).toBe(true)

    press(back())

    expect(document.activeElement).toBe(more())
  })
})

describe('"Show the map"', () => {
  it('names the map, puts it in the tab order and focuses it', async () => {
    await renderMap()
    bayTop = 6
    press(show())

    const region = screen.getByRole('region', {
      name: 'Map of Nelson Mandela Bay. Arrow keys move it; plus and minus zoom.',
    })
    expect(region).toBe(bay())
    expect(region.getAttribute('tabindex')).toBe('0')
    expect(document.activeElement).toBe(region)
    expect(maps[0].calls.at(-1)).toBe('goLive')
    expect(screen.queryByRole('button', { name: 'Show the map' })).toBeNull()
    expect(one('#wz-map-note').textContent).toBe(
      'The map loads from OpenStreetMap.',
    )
    expect(one('#wz-map-note').dataset.live).toBe('')
    expect(scrollBy.mock.calls).toEqual([[{ top: -80, behavior: 'instant' }]])
  })

  it('drops the arrow keys from the name on one column', async () => {
    oneColumn = true
    await renderMap()
    press(show())

    expect(bay().getAttribute('aria-label')).toBe(
      'Map of Nelson Mandela Bay. Plus and minus zoom.',
    )
  })

  it('turns the keys on before the map takes focus', async () => {
    await renderMap()
    let liveAtFocus = false
    bay().addEventListener('focus', () => {
      liveAtFocus = maps[0].calls.includes('goLive')
    })
    press(show())

    expect(liveAtFocus).toBe(true)
  })

  it('waits for a map that is still loading, however often it is pressed', async () => {
    render(<ContactMap />)
    press(show())
    press(show())
    expect(screen.queryByRole('region')).toBeNull()

    await settle()

    expect(loader.loads).toBe(1)
    expect(maps[0].calls).toEqual(['show null at once (no back)', 'goLive'])
    expect(document.activeElement).toBe(screen.getByRole('region'))
  })

  it('keeps the suburb shown', async () => {
    await renderMap()
    press(tag('Central'))
    press(show())
    press(tag('Walmer'))

    expect(maps[0].calls.slice(1)).toEqual([
      'show Central (back)',
      'goLive',
      'show Walmer (back)',
    ])
  })
})

describe('a map that does not load', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  function expectFailedNote() {
    const alert = screen.getByRole('alert')
    expect(alert.textContent).toBe(FAILED_NOTE)
    expect(alert.nextElementSibling?.id).toBe('wz-map-note')
    expect(summary(within(alert).getByRole('link'))).toEqual([
      'directions',
      DIRECTIONS_URL,
      '_blank',
      'noopener',
    ])
    expect(show().getAttribute('aria-describedby')).toBe(
      'wz-map-failed wz-map-note',
    )
    expect(one('#wz-map-note').textContent).toBe(SHOW_NOTE)
    expect(bay().getAttribute('tabindex')).toBe('-1')
    expect(screen.queryByRole('region')).toBeNull()
    expect(document.activeElement).toBe(show())
  }

  it('says so when no tile loads, hands focus back and tries again', async () => {
    await renderMap()
    press(show())
    await maps[0].failTiles()

    expectFailedNote()
    expect(console.error).toHaveBeenCalledTimes(1)

    press(show())
    expect(screen.queryByRole('alert')).toBeNull()
    expect(maps[0].calls.filter((call) => call === 'goLive')).toHaveLength(2)
    expect(document.activeElement).toBe(screen.getByRole('region'))
  })

  it('leaves focus on a control that is still there when no tile loads', async () => {
    await renderMap()
    press(show())
    tag('Central').focus()
    await maps[0].failTiles()

    expect(screen.getByRole('alert')).toBeDefined()
    expect(document.activeElement).toBe(tag('Central'))
  })

  it('says so without taking focus when the chunk fails before a press, then loads it on the press', async () => {
    loader.broken = true
    await renderMap()
    expect(document.activeElement).toBe(document.body)
    show().focus()
    expectFailedNote()
    expect(console.error).toHaveBeenCalledTimes(1)

    press(tag('Central'))
    expect(status()).toMatch(/^Central · /)
    expect(screen.getByRole('alert')).toBeDefined()

    loader.broken = false
    press(show())
    await settle()

    expect(loader.loads).toBe(2)
    expect(maps[0].calls).toEqual(['show Central at once (back)', 'goLive'])
    expect(document.activeElement).toBe(screen.getByRole('region'))
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('takes the note away when a new width loads the chunk after all', async () => {
    loader.broken = true
    await renderMap()
    expect(screen.getByRole('alert')).toBeDefined()

    loader.broken = false
    await changeWidth(true)

    expect(maps[0].calls).toEqual(['show null at once (no back)'])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(show().getAttribute('aria-describedby')).toBe('wz-map-note')
  })

  it('keeps the note of tiles that failed at a new width', async () => {
    await renderMap()
    press(show())
    await maps[0].failTiles()
    await changeWidth(true)

    expect(screen.getByRole('alert').textContent).toBe(FAILED_NOTE)
  })

  it('says so when the chunk fails again on the press, and tries again', async () => {
    loader.broken = true
    await renderMap()
    press(show())
    await settle()

    expect(loader.loads).toBe(2)
    expectFailedNote()

    loader.broken = false
    press(show())
    await settle()
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('region')).toBe(bay())
  })

  it('ignores a failure of a map that is already gone', async () => {
    await renderMap()
    press(show())
    await changeWidth(true)
    await maps[0].failTiles()

    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.getByRole('region')).toBe(bay())
  })
})

describe('crossing between one column and two', () => {
  it('makes the map again with the same suburb, without the flight', async () => {
    await renderMap()
    press(tag('Central'))
    await changeWidth(true)

    expect(maps).toHaveLength(2)
    expect(maps[0].calls.at(-1)).toBe('remove')
    expect(maps[1].settings.phone).toBe(true)
    expect(maps[1].calls).toEqual(['show Central at once (back)'])
    expect(document.activeElement).toBe(tag('Central'))
  })

  it('is live again when it was, with focus still in the map', async () => {
    await renderMap()
    press(show())
    scrollBy.mockClear()
    bayTop = 0
    const heard = vi.fn()
    bay().addEventListener('focus', heard)
    await changeWidth(true)

    expect(maps[1].calls).toEqual(['show null at once (no back)', 'goLive'])
    expect(document.activeElement).toBe(bay())
    expect(heard).toHaveBeenCalledTimes(1)
    expect(bay().getAttribute('aria-label')).toBe(
      'Map of Nelson Mandela Bay. Plus and minus zoom.',
    )
    expect(scrollBy).not.toHaveBeenCalled()
  })

  it("gives focus back to the business note's directions", async () => {
    await renderMap()
    press(business())
    const before = document.activeElement
    await changeWidth(true)

    expect(before?.isConnected).toBe(false)
    expect(document.activeElement?.textContent).toBe('Get directions')
  })
})

describe('the two rows of the key', () => {
  it('does nothing while the key has no width', async () => {
    await renderMap(manySuburbs(25))

    expect(shownTags()).toHaveLength(25)
    expect(more().hidden).toBe(true)
  })

  it('has no button when nine suburbs fit', async () => {
    keyWidth = COMPUTER_KEY_WIDTH + 200
    await renderMap()

    expect(shownTags()).toHaveLength(9)
    expect(more().hidden).toBe(true)
    expect(more().hasAttribute('aria-expanded')).toBe(false)
  })

  it.each([
    ['nine suburbs on a phone', PHONE_KEY_WIDTH, 9],
    ['25 suburbs on a phone', PHONE_KEY_WIDTH, 25],
    ['25 suburbs on a computer', COMPUTER_KEY_WIDTH, 25],
  ])('cuts %s to two rows with the button in the second', (_, width, count) => {
    keyWidth = width
    render(
      <ContactMap suburbs={count === 9 ? mapSuburbs : manySuburbs(count)} />,
    )

    expect(more().hidden).toBe(false)
    expect(more().textContent).toBe(`All ${count} suburbs`)
    expect(more().getAttribute('aria-expanded')).toBe('false')
    expect(more().offsetTop).toBe(ROW_HEIGHT)
    // One tag more would push the button to a third row.
    const next = tags()[shownTags().length].closest('li')!
    next.hidden = false
    expect(more().offsetTop).toBe(2 * ROW_HEIGHT)
  })

  it('opens to the first tag it showed and shuts back to the button', async () => {
    keyWidth = PHONE_KEY_WIDTH
    await renderMap()
    const shut = shownTags().length

    press(more())
    expect(shownTags()).toHaveLength(9)
    expect(more().textContent).toBe('Show fewer')
    expect(more().getAttribute('aria-expanded')).toBe('true')
    expect(document.activeElement).toBe(tags()[shut])

    press(more())
    expect(shownTags()).toHaveLength(shut)
    expect(more().textContent).toBe('All 9 suburbs')
    expect(more().getAttribute('aria-expanded')).toBe('false')
    expect(document.activeElement).toBe(more())
  })

  it('survives a render of its own', async () => {
    keyWidth = PHONE_KEY_WIDTH
    await renderMap()
    const shut = shownTags().length

    press(tag('Central'))

    expect(shownTags()).toHaveLength(shut)
    expect(more().textContent).toBe('All 9 suburbs')
    expect(more().hidden).toBe(false)
  })

  it('stays open at another width that still needs the button', async () => {
    keyWidth = PHONE_KEY_WIDTH
    await renderMap(manySuburbs(25))
    press(more())
    resizeKey(COMPUTER_KEY_WIDTH)

    expect(shownTags()).toHaveLength(25)
    expect(more().textContent).toBe('Show fewer')
  })

  it('hands focus to the button when a focused tag hides', async () => {
    keyWidth = COMPUTER_KEY_WIDTH + 200
    await renderMap()
    tag('Westering').focus()
    resizeKey(PHONE_KEY_WIDTH)

    expect(tag('Westering').closest('li')?.hidden).toBe(true)
    expect(document.activeElement).toBe(more())
  })

  it('hands focus to the last tag when a focused button goes', async () => {
    keyWidth = PHONE_KEY_WIDTH
    await renderMap()
    more().focus()
    resizeKey(COMPUTER_KEY_WIDTH + 200)

    expect(more().hidden).toBe(true)
    expect(document.activeElement).toBe(tag('Westering'))
  })

  it('keeps focus on a tag that stays, and outside the key', async () => {
    keyWidth = COMPUTER_KEY_WIDTH + 200
    await renderMap()
    tag('Central').focus()
    resizeKey(PHONE_KEY_WIDTH)
    expect(document.activeElement).toBe(tag('Central'))

    show().focus()
    resizeKey(COMPUTER_KEY_WIDTH + 200)
    expect(document.activeElement).toBe(show())
  })

  it('reads the tags again when a font has loaded', async () => {
    keyWidth = COMPUTER_KEY_WIDTH + 200
    await renderMap()
    const list = one('.wz-key-list')
    for (let extra = 0; extra < 16; extra += 1) {
      list.append(list.children[0].cloneNode(true))
    }
    fonts.dispatchEvent(new Event('loadingdone'))

    expect(more().textContent).toBe('All 25 suburbs')
    expect(shownTags().length).toBeLessThan(25)
    press(more())
    expect(shownTags()).toHaveLength(25)
  })
})

describe('what loads when', () => {
  const read = (path: string) =>
    readFileSync(resolve(process.cwd(), path), 'utf8')

  /** Every source file but the tests, as [path, text]. */
  function sources() {
    return readdirSync(resolve(process.cwd(), 'src'), { recursive: true })
      .map((path) => `src/${String(path).replaceAll('\\', '/')}`)
      .filter((path) => /\.tsx?$/.test(path) && !/\.test\.tsx?$/.test(path))
      .map((path) => [path, read(path)] as const)
  }

  it('imports Leaflet only through the dynamically imported loadMap.ts', () => {
    const contactMap = read('src/next/map/ContactMap.tsx')
    expect(contactMap).not.toMatch(/from 'leaflet/)
    expect(contactMap).not.toMatch(/import \{[^}]*\} from '\.\/loadMap\.ts'/)
    expect(contactMap).toContain("import type { BayMap } from './loadMap.ts'")
    expect(contactMap).toContain("await import('./loadMap.ts')")
  })

  it('keeps the drawn shapes in the map chunk', () => {
    const importers = sources()
      .filter(([, text]) => /from '[^']*\/map-data\.ts'/.test(text))
      .map(([path]) => path)
    expect(importers).toEqual(['src/next/map/loadMap.ts'])
  })

  it('ships its own Leaflet styles with no data: URLs and no CDN', () => {
    const css = read('src/next/map/map.css')
    expect(css).not.toMatch(/data:/)
    expect(css).not.toMatch(/url\(/)
    expect(read('src/next/map/loadMap.ts')).toContain("import './map.css'")
  })

  it('lets images come only from the site and the OSM tile host', () => {
    const csp = read('public/_headers')
      .split('\n')
      .find((line) => line.trim().startsWith('Content-Security-Policy:'))
    const imgSrc = csp
      ?.split(';')
      .map((directive) => directive.trim())
      .find((directive) => directive.startsWith('img-src'))
    expect(imgSrc).toBe("img-src 'self' https://tile.openstreetmap.org")
  })
})
