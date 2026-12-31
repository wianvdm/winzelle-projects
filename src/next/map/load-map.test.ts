// @vitest-environment jsdom
import { fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  GridLayer,
  LatLng,
  Map as LeafletMap,
  type TileRecord,
} from 'leaflet/dist/leaflet-src.esm.js'

import { contactFacts } from '../../content/next/contact.ts'
import { BUSINESS, mapCopy, mapSuburbs } from '../../content/next/map-copy.ts'
import {
  mapPlaces,
  suburbOutlines,
  suburbPoints,
} from '../../content/next/map-data.ts'
import {
  createBayMap,
  CspSafeTileLayer,
  firstClearSide,
  noteLift,
  patchRadii,
  StillMap,
  TILE_URL,
  type BayMapSettings,
  type Box,
} from './loadMap.ts'

const resizes = vi.hoisted(() => {
  // Leaflet looks for this once, on import, to decide that it can draw SVG.
  Object.defineProperty(SVGSVGElement.prototype, 'createSVGRect', {
    value: () => ({}),
  })
  return { run: () => {}, disconnect: () => {} }
})

const FRAME = { width: 640, height: 440 }
const HANDLERS = [
  'dragging',
  'boxZoom',
  'touchZoom',
  'doubleClickZoom',
  'keyboard',
  'scrollWheelZoom',
] as const
type HandlerName = (typeof HANDLERS)[number]
type LiveHandlers = Record<HandlerName, { enabled(): boolean }>

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resizes.run = callback
      }
      observe() {}
      disconnect() {
        resizes.disconnect()
      }
    },
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  resizes.disconnect = () => {}
  document.body.replaceChildren()
})

function setSize(container: HTMLElement, { width, height } = FRAME) {
  for (const [name, value] of [
    ['clientWidth', width],
    ['clientHeight', height],
  ] as const) {
    Object.defineProperty(container, name, { value, configurable: true })
  }
}

function reduceMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
  }))
}

function setUp(overrides: Partial<BayMapSettings> = {}, size = FRAME) {
  const container = document.createElement('div')
  container.className = 'wz-map-bay'
  container.tabIndex = -1
  setSize(container, size)
  document.body.append(container)
  const setView = vi.spyOn(LeafletMap.prototype, 'setView')
  const settings: BayMapSettings = {
    phone: false,
    touchFirst: false,
    suburbs: mapSuburbs,
    backButton: document.createElement('button'),
    onSelect: vi.fn(),
    ...overrides,
  }
  const bay = createBayMap(container, settings)
  const leaflet = setView.mock.contexts.at(-1) as LeafletMap
  const enabled = () =>
    HANDLERS.filter((name) =>
      (leaflet as unknown as LiveHandlers)[name].enabled(),
    )
  const all = (selector: string) => [
    ...container.querySelectorAll<HTMLElement>(selector),
  ]
  const spot = (name: string) => all(`[data-suburb="${name}"]`)[0]
  const tiles = () => all('img.leaflet-tile')
  return { container, settings, bay, leaflet, enabled, all, spot, tiles }
}

function boxOf(left: number, top: number, width: number, height: number): Box {
  return { left, top, right: left + width, bottom: top + height }
}

describe('patchRadii', () => {
  const suburbs = Object.entries(suburbPoints).map(([name, point]) => ({
    name,
    point,
  }))

  function overlaps(
    spots: typeof suburbs,
    radii: Map<string, number>,
  ): string[] {
    return spots.flatMap((a, index) =>
      spots
        .slice(index + 1)
        .filter((b) => {
          const gap = new LatLng(...a.point).distanceTo([...b.point])
          // A hair of rounding is left once a pair is shrunk to touch.
          return radii.get(a.name)! + radii.get(b.name)! > gap + 0.001
        })
        .map((b) => `${a.name} and ${b.name}`),
    )
  }

  it('never lets two patches overlap', () => {
    expect(overlaps(suburbs, patchRadii(suburbs, mapPlaces))).toEqual([])
  })

  it('shrinks suburbs that sit closer than the smallest patch', () => {
    const crowd = [0, 1, 2, 3].map((step) => ({
      name: `Suburb ${step}`,
      point: [-33.95, 25.5 + step * 0.003] as const,
    }))
    const radii = patchRadii(crowd, [])

    expect(overlaps(crowd, radii)).toEqual([])
    expect(Math.max(...radii.values())).toBeLessThan(350)
  })

  it('keeps a radius between 350 and 1500 metres, half way to its neighbour', () => {
    const alone = { name: 'Alone', point: [-33.95, 25.5] as const }
    const place = (degreesEast: number, rank: 1 | 2 | 3) => ({
      name: 'Place',
      point: [-33.95, 25.5 + degreesEast] as const,
      rank,
    })
    const radius = (...args: Parameters<typeof place>) =>
      patchRadii([alone], [place(...args)]).get('Alone')

    expect(radius(0.2, 1)).toBe(1500)
    expect(radius(0.001, 2)).toBe(350)
    expect(radius(0.02, 2)).toBeCloseTo(
      new LatLng(-33.95, 25.5).distanceTo([-33.95, 25.52]) / 2,
    )
    // Rank 3 places are too small to count as neighbours.
    expect(radius(0.001, 3)).toBe(1500)
  })
})

describe('firstClearSide', () => {
  const frame = boxOf(0, 0, 200, 200)
  const boxes = {
    right: boxOf(110, 90, 50, 20),
    left: boxOf(40, 90, 50, 20),
    above: boxOf(75, 60, 50, 20),
    below: boxOf(75, 120, 50, 20),
  }
  const sideWith = (taken: Box[], within = frame) =>
    firstClearSide((side) => boxes[side], { frame: within, taken })

  it('takes right, left, above, below in that order', () => {
    expect(sideWith([])).toBe('right')
    expect(sideWith([boxes.right])).toBe('left')
    expect(sideWith([boxes.right, boxes.left])).toBe('above')
    expect(sideWith([boxes.right, boxes.left, boxes.above])).toBe('below')
    expect(sideWith(Object.values(boxes))).toBeUndefined()
  })

  it('keeps 4px inside the frame', () => {
    expect(sideWith([], boxOf(0, 0, 164, 200))).toBe('right')
    expect(sideWith([], boxOf(0, 0, 163, 200))).toBe('left')
  })
})

describe('noteLift', () => {
  it('stands the note on the north edge of the area', () => {
    expect(noteLift({ dotY: 300, northY: 240, height: 100 })).toBe(60)
  })

  it('stops 4px under the top of the frame', () => {
    // 300 - 14 of leader - 4 of margin - 250 of note
    expect(noteLift({ dotY: 300, northY: 100, height: 250 })).toBe(32)
  })

  it('never drops the note below its point', () => {
    expect(noteLift({ dotY: 300, northY: 240, height: 400 })).toBe(0)
    expect(noteLift({ dotY: 300, northY: 320, height: 100 })).toBe(0)
  })
})

describe('the drawn overview', () => {
  it('draws the base, the dots and the home pin at the Bay view', () => {
    const { container, all, spot } = setUp()

    for (const kind of ['land', 'river', 'road-minor', 'road-main', 'coast']) {
      expect(all(`path.wz-map-base-${kind}`).length, kind).toBeGreaterThan(0)
    }
    expect(all('.wz-map-place')).toHaveLength(mapPlaces.length)
    expect(all('.wz-map-spot')).toHaveLength(mapSuburbs.length)
    expect(spot('Newton Park').textContent).toBe('Newton Park3 photos')
    expect(spot('Fairview').textContent).toBe('Fairview (about)1 photo')
    const pin = all('.wz-map-pin')[0]
    expect(pin.getAttribute('role')).toBe('img')
    expect(pin.getAttribute('aria-label')).toBe(contactFacts.mapPinLabel)
    expect(container.hasAttribute('data-overview')).toBe(true)
    expect(container.hasAttribute('data-named')).toBe(true)
    expect(container.dataset.labels).toMatch(/^[123]$/)
  })

  it('is out of the way of the keyboard, and every way to move it is off', () => {
    const { container, all, enabled } = setUp()

    expect(container.tabIndex).toBe(-1)
    expect(enabled()).toEqual([])
    expect(all('[tabindex="0"], a, button')).toEqual([])
    for (const dot of all('.wz-map-spot')) {
      expect(dot.getAttribute('aria-hidden')).toBe('true')
      expect(dot.tabIndex).toBe(-1)
    }
  })

  it('asks nothing of any host but the site before goLive', () => {
    const fetching = vi.fn()
    vi.stubGlobal('fetch', fetching)
    const { container, bay, tiles } = setUp()
    bay.show('Central')
    bay.show(BUSINESS)
    bay.show('Fairview')

    expect(tiles()).toEqual([])
    expect(fetching).not.toHaveBeenCalled()
    const sources = [...container.querySelectorAll('img')].flatMap((image) => [
      image.getAttribute('src'),
      image.getAttribute('srcset'),
    ])
    expect(sources).toHaveLength(2)
    for (const source of sources) {
      expect(source).toMatch(/^\/content\/images\/work\//)
    }
    expect(container.innerHTML).not.toMatch(/data:/)
  })

  it('writes no style attribute through markup', () => {
    const setAttribute = vi.spyOn(Element.prototype, 'setAttribute')
    const { bay } = setUp()
    bay.show('Central')
    bay.show(BUSINESS)

    expect(
      setAttribute.mock.calls.filter(([name]) => name === 'style'),
    ).toEqual([])
  })

  it('names a dot on the first clear side, or not at all', () => {
    const { container, all, leaflet } = setUp()
    const names = all('.wz-map-spot-name')
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 1000 }),
    )
    // Each dot has its own row; its name lands left or right of x = 500.
    const lefts = { right: 510, left: 410, above: 460, below: 460 }
    const tops = { right: 0, left: 0, above: -20, below: 20 }
    names.forEach((name, row) => {
      const dot = name.parentElement!
      const y = 50 + row * 100
      vi.spyOn(dot, 'getBoundingClientRect').mockReturnValue(
        DOMRect.fromRect({ x: 493, y, width: 14, height: 14 }),
      )
      vi.spyOn(name, 'getBoundingClientRect').mockImplementation(() => {
        const side = dot.dataset.side as keyof typeof lefts
        return DOMRect.fromRect({
          x: lefts[side],
          y: y + tops[side],
          width: 80,
          height: 18,
        })
      })
    })
    const block = (width: number, x: number, y: number) =>
      vi
        .spyOn(all('.wz-map-pin')[0], 'getBoundingClientRect')
        .mockReturnValue(DOMRect.fromRect({ x, y, width, height: 60 }))
    const sides = () => names.map((name) => name.parentElement!.dataset.side)

    block(20, 520, 50)
    leaflet.fire('moveend')
    expect(sides().slice(0, 2)).toEqual(['left', 'right'])

    block(400, 300, 30)
    leaflet.fire('moveend')
    expect(sides().slice(0, 2)).toEqual(['none', 'right'])
  })

  it('covers a base label that meets a dot and leaves a clear one', () => {
    const { container, all, leaflet, spot } = setUp({ phone: true })
    const [met, clear] = all('.wz-map-place')
    const place = (element: HTMLElement, x: number) => {
      const box = DOMRect.fromRect({ x, y: 100, width: 60, height: 20 })
      vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(box)
      vi.spyOn(element, 'getClientRects').mockReturnValue([
        box,
      ] as unknown as DOMRectList)
    }
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 640, height: 440 }),
    )
    place(spot('Central'), 100)
    place(met, 140)
    place(clear, 300)

    leaflet.fire('moveend')

    expect(met.hasAttribute('data-covered')).toBe(true)
    expect(clear.hasAttribute('data-covered')).toBe(false)
    expect(container.hasAttribute('data-named')).toBe(false)
  })
})

describe('a font that loads late', () => {
  const fonts = new EventTarget()

  beforeEach(() => {
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fonts,
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(document, 'fonts')
  })

  it('places the names again, until the map is removed', () => {
    const { bay, container, spot } = setUp()
    vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ width: 1000, height: 1000 }),
    )
    const name = spot('Lorraine').querySelector('.wz-map-spot-name')!
    const measured = vi
      .spyOn(name, 'getBoundingClientRect')
      .mockReturnValue(
        DOMRect.fromRect({ x: 500, y: 500, width: 80, height: 18 }),
      )
    expect(spot('Lorraine').dataset.side).toBe('none')

    fonts.dispatchEvent(new Event('loadingdone'))
    expect(spot('Lorraine').dataset.side).toBe('right')

    bay.remove()
    measured.mockClear()
    fonts.dispatchEvent(new Event('loadingdone'))
    expect(measured).not.toHaveBeenCalled()
  })
})

describe('the order of the dots', () => {
  // Leaflet stacks markers by their place down the map plus an offset.
  // jsdom has no 3D transforms, so the place is the element's top.
  const raiseOf = ({ style }: HTMLElement) =>
    Number(style.zIndex) - parseFloat(style.top)

  it('keeps every dot above the names and under the pin', () => {
    const { bay, all, spot } = setUp()
    const [pin] = all('.wz-map-pin')
    const expectRaised = () => {
      for (const dot of all('.wz-map-spot')) {
        expect(raiseOf(dot)).toBeGreaterThan(raiseOf(all('.wz-map-place')[0]))
        expect(raiseOf(dot)).toBeLessThan(raiseOf(pin))
      }
    }
    expectRaised()

    bay.show('Central', { animate: false })
    expect(raiseOf(spot('Central'))).toBeGreaterThan(raiseOf(pin))
    bay.show(null, { animate: false })
    expectRaised()
  })
})

describe('the limits of the map', () => {
  /** What Leaflet keeps on a map and a layer; its types here leave it out. */
  const optionsOf = (owner: object) =>
    (owner as { options: Record<string, unknown> }).options

  // The drawn extent, 5% wider on each side.
  function expectPaddedExtent(bounds: unknown) {
    const { _southWest: southWest, _northEast: northEast } = bounds as Record<
      '_southWest' | '_northEast',
      { lat: number; lng: number }
    >
    expect(southWest.lat).toBeCloseTo(-34.075)
    expect(southWest.lng).toBeCloseTo(25.278)
    expect(northEast.lat).toBeCloseTo(-33.745)
    expect(northEast.lng).toBeCloseTo(25.762)
  }

  it('keeps the map to the bay and to sensible zooms', () => {
    const options = optionsOf(setUp().leaflet)

    expect(options).toMatchObject({
      minZoom: 10,
      maxZoom: 17,
      zoomSnap: 0.25,
      maxBoundsViscosity: 0.8,
    })
    expectPaddedExtent(options.maxBounds)
  })

  it('keeps tile requests to the same box and zooms', () => {
    const addTo = vi.spyOn(CspSafeTileLayer.prototype, 'addTo')
    void setUp().bay.goLive()

    const options = optionsOf(addTo.mock.contexts[0] as object)
    expect(options).toMatchObject({ minZoom: 10, maxZoom: 17 })
    expectPaddedExtent(options.bounds)
  })

  it('animates zooms and drags, and stops both for reduced motion', () => {
    const still = { fadeAnimation: false, markerZoomAnimation: false }
    const moving = setUp().leaflet
    expect(optionsOf(moving)).toMatchObject({
      ...still,
      zoomAnimation: true,
      inertia: true,
    })
    expect(moving).not.toBeInstanceOf(StillMap)

    reduceMotion()
    const reduced = setUp().leaflet
    expect(optionsOf(reduced)).toMatchObject({
      ...still,
      zoomAnimation: false,
      inertia: false,
    })
    expect(reduced).toBeInstanceOf(StillMap)
  })

  it.each([
    [10, '1'],
    [11, '2'],
    [12, '2'],
    [13, '3'],
  ])('has room at zoom %d for place labels up to rank %s', (zoom, level) => {
    const { container, leaflet } = setUp()
    leaflet.setView([...suburbPoints.Central], zoom, { animate: false })

    expect(container.dataset.labels).toBe(level)
  })
})

describe('show', () => {
  it('draws the census edge and pins the photos', () => {
    const { container, bay, all, spot } = setUp()

    bay.show('Newton Park')

    expect(all('path.wz-map-outline')).toHaveLength(1)
    expect(all('path.wz-map-patch')).toEqual([])
    expect(all('[data-shown]')).toEqual([spot('Newton Park')])
    expect(container.hasAttribute('data-overview')).toBe(false)
    const photos = all('.wz-map-photos > img') as HTMLImageElement[]
    expect(photos).toHaveLength(3)
    expect(photos.every((photo) => photo.alt === '')).toBe(true)
    expect(photos[0].width).toBe(64)
    expect(photos[0].height).toBe(48)
    expect(photos[0].sizes).toBe('64px')
  })

  it('gives thumbnails the small WebP derivative, at the phone size', () => {
    const { bay, all } = setUp({ phone: true })

    bay.show('Kabega')

    const [photo] = all('.wz-map-photos > img') as HTMLImageElement[]
    expect([photo.width, photo.height, photo.sizes]).toEqual([52, 40, '52px'])
    expect(photo.srcset).toContain('wall-facebrick-800.webp 800w')
  })

  it('draws a fading patch where there is no census edge', () => {
    const { container, bay, all } = setUp()
    expect(suburbOutlines).not.toHaveProperty('Charlo')

    bay.show('Charlo')

    const [patch] = all('path.wz-map-patch')
    const id = patch.getAttribute('fill')?.match(/^url\(#(.+)\)$/)?.[1]
    expect(container.querySelector(`radialGradient#${id}`)).not.toBeNull()
    expect(all('path.wz-map-outline')).toEqual([])
    bay.show('Fairview')
    expect(all('radialGradient')).toHaveLength(1)
    expect(all('path.wz-map-patch')).toHaveLength(1)
  })

  it('has the business note and its links in place at once', () => {
    const { bay, all } = setUp()

    bay.show(BUSINESS)

    const [note] = all('.wz-map-business')
    expect(note.getAttribute('role')).toBe('group')
    expect(note.getAttribute('aria-label')).toBe(
      `Winzelle, ${contactFacts.address}`,
    )
    expect(
      all('.wz-map-business-links > a.wz-voice').map((link) => [
        link.textContent,
        link.getAttribute('href'),
        link.getAttribute('target'),
        link.getAttribute('rel'),
      ]),
    ).toEqual([
      ['Get directions', contactFacts.directionsUrl, '_blank', 'noopener'],
      ['Open in Google Maps', mapCopy.googleUrl, '_blank', 'noopener'],
    ])
  })

  it('clears what was shown when the selection changes', () => {
    const { container, bay, all } = setUp()
    const drawn = '[data-shown], .wz-map-photos, .wz-map-business'
    const shapes = 'path.wz-map-outline, path.wz-map-patch'

    bay.show('Central')
    bay.show(BUSINESS)
    expect(all('[data-shown], .wz-map-photos')).toEqual([])
    expect(all(shapes)).toEqual([])

    bay.show(null)
    expect(all(drawn)).toEqual([])
    expect(container.hasAttribute('data-overview')).toBe(true)
  })

  it('refuses a suburb it does not know', () => {
    const { bay } = setUp()
    expect(() => bay.show('Nowhere')).toThrow('Unknown map suburb: Nowhere')
  })

  it('caps the note at the top of the frame', () => {
    const { bay, spot, leaflet } = setUp()
    bay.show('Newton Park', { animate: false })
    const lift = () =>
      spot('Newton Park').style.getPropertyValue('--wz-note-lift')
    const dotY = leaflet.latLngToContainerPoint([
      ...suburbPoints['Newton Park'],
    ]).y
    expect(parseInt(lift())).toBeGreaterThan(0)

    const height = Math.round(dotY) - 14 - 4 - 5
    Object.defineProperty(spot('Newton Park'), 'offsetHeight', {
      value: height,
    })
    leaflet.fire('moveend')

    expect(lift()).toBe('5px')
  })
})

describe('moving', () => {
  it('flies in 0.9s with room for the note, and jumps when told to', () => {
    const { bay } = setUp()
    const fly = vi.spyOn(LeafletMap.prototype, 'flyToBounds')
    const fit = vi.spyOn(LeafletMap.prototype, 'fitBounds')

    bay.show('Central')
    expect(fly.mock.calls[0][1]).toEqual({
      maxZoom: 14,
      paddingTopLeft: [36, 160],
      paddingBottomRight: [36, 36],
      duration: 0.9,
    })
    expect(fit).not.toHaveBeenCalled()

    bay.show(BUSINESS, { animate: false })
    expect(fly).toHaveBeenCalledTimes(1)
    expect(fit.mock.calls[0][1]).toMatchObject({
      maxZoom: 14,
      paddingTopLeft: [36, 250],
      paddingBottomRight: [36, 24],
      animate: false,
    })
  })

  it('reads reduced motion at each move', () => {
    const { bay } = setUp()
    const fly = vi.spyOn(LeafletMap.prototype, 'flyToBounds')
    const fit = vi.spyOn(LeafletMap.prototype, 'fitBounds')
    reduceMotion()

    bay.show('Central')
    bay.show(null)

    expect(fly).not.toHaveBeenCalled()
    expect(fit.mock.calls.map(([, options]) => options?.animate)).toEqual([
      false,
      false,
    ])
  })

  it('fits the view again when the width changes, not on the first report', () => {
    const { container, bay } = setUp()
    bay.show('Central')
    const fit = vi.spyOn(LeafletMap.prototype, 'fitBounds')

    resizes.run()
    expect(fit).not.toHaveBeenCalled()

    setSize(container, { width: 500, height: 440 })
    resizes.run()
    expect(fit).toHaveBeenCalledTimes(1)
    expect(fit.mock.calls[0][1]).toMatchObject({
      animate: false,
      paddingTopLeft: [36, 160],
    })
  })

  it('waits for a width when it is made in a hidden frame', () => {
    const fit = vi.spyOn(LeafletMap.prototype, 'fitBounds')
    const { container } = setUp({}, { width: 0, height: 0 })
    expect(fit).not.toHaveBeenCalled()

    setSize(container)
    resizes.run()

    expect(fit).toHaveBeenCalledTimes(1)
  })
})

describe('pressing the map', () => {
  it('reports a dot and the home pin, but not the one already shown', () => {
    const { bay, all, spot, settings } = setUp()
    const [pin] = all('.wz-map-pin')
    expect(pin.hasAttribute('data-pressable')).toBe(true)

    fireEvent.click(spot('Central'))
    fireEvent.click(pin)
    expect(vi.mocked(settings.onSelect).mock.calls).toEqual([
      ['Central'],
      [BUSINESS],
    ])
    // The caller decides; the press itself shows nothing.
    expect(all('[data-shown], .wz-map-business')).toEqual([])

    bay.show('Central')
    fireEvent.click(spot('Central'))
    bay.show(BUSINESS)
    fireEvent.click(pin)
    expect(settings.onSelect).toHaveBeenCalledTimes(2)
  })

  it('takes no press on a phone', () => {
    const { all, spot, settings } = setUp({ phone: true })
    const [pin] = all('.wz-map-pin')

    fireEvent.click(spot('Central'))
    fireEvent.click(pin)

    expect(pin.hasAttribute('data-pressable')).toBe(false)
    expect(settings.onSelect).not.toHaveBeenCalled()
  })
})

describe('goLive', () => {
  it('lays OSM tiles in the pane under the overlays', () => {
    const { bay, all, tiles } = setUp()
    void bay.goLive()

    expect(tiles().length).toBeGreaterThan(0)
    for (const tile of tiles()) {
      expect(tile.closest('.leaflet-tile-pane')).not.toBeNull()
      expect(tile.getAttribute('src')).toMatch(
        /^https:\/\/tile\.openstreetmap\.org\/1[0-7]\/\d+\/\d+\.png$/,
      )
    }
    expect(all('.leaflet-overlay-pane .leaflet-tile')).toEqual([])
    expect(
      all('.leaflet-bottom.leaflet-left .leaflet-control-zoom'),
    ).toHaveLength(1)
    expect(all('.leaflet-control-attribution')).toEqual([])
  })

  it('drops the drawn base for good with the first tile, not before', async () => {
    const { bay, all, tiles } = setUp()
    const live = bay.goLive()
    const [first, second] = tiles()
    fireEvent.error(first)
    await Promise.resolve()
    expect(all('path.wz-map-base').length).toBeGreaterThan(0)

    fireEvent.load(second)
    await live

    expect(all('path.wz-map-base, .wz-map-place')).toEqual([])
    expect(all('.wz-map-spot')).toHaveLength(mapSuburbs.length)
    bay.show(null, { animate: false })
    expect(all('path.wz-map-base, .wz-map-place')).toEqual([])
  })

  it('keeps what is shown, and shows more, on the tiles', async () => {
    const { bay, all, tiles } = setUp()
    bay.show('Central', { animate: false })
    const live = bay.goLive()
    fireEvent.load(tiles()[0])
    await live

    expect(all('path.wz-map-outline')).toHaveLength(1)
    expect(all('.wz-map-photos')).toHaveLength(1)

    bay.show('Charlo', { animate: false })
    expect(all('path.wz-map-outline')).toEqual([])
    expect(all('path.wz-map-patch')).toHaveLength(1)
    expect(all('radialGradient')).toHaveLength(1)
  })

  it('turns on drag and box zoom only where one finger is not needed', () => {
    const everywhere = ['touchZoom', 'doubleClickZoom', 'keyboard']
    const live = (overrides: Partial<BayMapSettings>) => {
      const { bay, enabled } = setUp(overrides)
      void bay.goLive()
      return enabled()
    }
    expect(live({})).toEqual(['dragging', 'boxZoom', ...everywhere])
    expect(live({ touchFirst: true })).toEqual(everywhere)
    expect(live({ phone: true })).toEqual(everywhere)
  })

  it('puts the map back and rejects when no tile loads, and can try again', async () => {
    const { container, bay, all, enabled, tiles } = setUp()
    bay.show('Central', { animate: false })
    const live = bay.goLive()
    const fit = vi.spyOn(LeafletMap.prototype, 'fitBounds')
    for (const tile of tiles()) fireEvent.error(tile)

    await expect(live).rejects.toThrow('No map tile loaded')

    expect(all('path.wz-map-base').length).toBeGreaterThan(0)
    expect(all('.wz-map-place')).toHaveLength(mapPlaces.length)
    expect(all('.wz-map-photos')).toHaveLength(1)
    expect(tiles()).toEqual([])
    expect(all('.leaflet-control-zoom')).toEqual([])
    expect(enabled()).toEqual([])
    expect(container.tabIndex).toBe(-1)
    expect(fit).toHaveBeenCalledTimes(1)
    expect(fit.mock.calls[0][1]).toMatchObject({
      animate: false,
      paddingTopLeft: [36, 160],
    })

    const retry = bay.goLive()
    fireEvent.load(tiles()[0])
    await expect(retry).resolves.toBeUndefined()
    expect(all('path.wz-map-base')).toEqual([])
  })

  it('puts the map back when the tile layer throws', async () => {
    const { bay, all, enabled, tiles } = setUp()
    vi.spyOn(CspSafeTileLayer.prototype, 'addTo').mockImplementation(() => {
      throw new Error('no tiles today')
    })

    await expect(bay.goLive()).rejects.toThrow('no tiles today')

    expect(tiles()).toEqual([])
    expect(all('.leaflet-control-zoom')).toEqual([])
    expect(enabled()).toEqual([])
  })

  it('ignores tiles that answer after a failure', async () => {
    const { bay, all, tiles } = setUp()
    const live = bay.goLive()
    const late = tiles()
    for (const tile of late) fireEvent.error(tile)
    await expect(live).rejects.toThrow()

    for (const tile of late) fireEvent.load(tile)

    expect(all('path.wz-map-base').length).toBeGreaterThan(0)
  })

  it('leaves a waiting call unsettled after remove, whatever the tiles do', async () => {
    const disconnect = vi.fn()
    resizes.disconnect = disconnect
    const { bay, all, tiles } = setUp()
    const settled = vi.fn()
    bay.goLive().then(settled, settled)
    const late = tiles()

    bay.remove()
    fireEvent.load(late[0])
    for (const tile of late.slice(1)) fireEvent.error(tile)
    await new Promise((resolve) => setTimeout(resolve))

    expect(settled).not.toHaveBeenCalled()
    expect(all('.leaflet-pane')).toEqual([])
    expect(disconnect).toHaveBeenCalledTimes(1)
  })

  it('survives a remove between the last failed tile and the clean-up', async () => {
    const { bay, tiles } = setUp()
    const live = bay.goLive()
    for (const tile of tiles()) fireEvent.error(tile)
    bay.remove()

    await expect(live).rejects.toThrow('No map tile loaded')
  })
})

describe('StillMap', () => {
  it('turns every pan into a jump', () => {
    const panBy = vi
      .spyOn(LeafletMap.prototype, 'panBy')
      .mockImplementation(function (this: LeafletMap) {
        return this
      })
    const container = document.createElement('div')
    document.body.append(container)
    const map = new StillMap(container)

    map.panBy([80, 0])
    map.panBy([0, 80], { duration: 1 })

    expect(panBy.mock.calls).toEqual([
      [[80, 0], { animate: false }],
      [[0, 80], { duration: 1, animate: false }],
    ])
    map.remove()
    container.remove()
  })
})

describe('CspSafeTileLayer', () => {
  function tileLayerWith(tiles: Record<string, TileRecord>, tileZoom: number) {
    const layer = new CspSafeTileLayer(TILE_URL)
    layer._tiles = tiles
    layer._tileZoom = tileZoom
    return layer
  }

  function loadingTile(z: number): TileRecord {
    const el = document.createElement('img')
    el.setAttribute('src', `https://tile.openstreetmap.org/${z}/1/2.png`)
    document.body.append(el)
    return { el, coords: { x: 1, y: 2, z } }
  }

  it('drops a removed tile without pointing it at a data: URL', () => {
    const tile = loadingTile(15)
    const layer = tileLayerWith({ '1:2:15': tile }, 15)
    const gridRemove = vi.spyOn(GridLayer.prototype, '_removeTile')

    layer._removeTile('1:2:15')

    expect(tile.el.hasAttribute('src')).toBe(false)
    expect(gridRemove).toHaveBeenCalledWith('1:2:15')
    expect(layer._tiles).toEqual({})
  })

  it('aborts tiles of an old zoom without a data: URL and keeps the current ones', () => {
    const old = loadingTile(14)
    const current = loadingTile(15)
    Object.defineProperty(old.el, 'complete', { value: false })
    const layer = tileLayerWith({ '1:2:14': old, '1:2:15': current }, 15)
    const aborted = vi.fn()
    ;(layer as unknown as { on(type: string, fn: () => void): void }).on(
      'tileabort',
      aborted,
    )

    layer._abortLoading()

    expect(old.el.hasAttribute('src')).toBe(false)
    expect(old.el.isConnected).toBe(false)
    expect(Object.keys(layer._tiles)).toEqual(['1:2:15'])
    expect(current.el.getAttribute('src')).toBe(
      'https://tile.openstreetmap.org/15/1/2.png',
    )
    expect(aborted).toHaveBeenCalledTimes(1)
  })
})
