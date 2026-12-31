import { describe, expect, it } from 'vitest'

import {
  BUSINESS,
  mapCopy,
  mapLead,
  mapStatus,
  mapSuburbs,
  moreSuburbsLabel,
  suburbsFrom,
  type MapSelection,
  type MapSuburb,
} from './map-copy.ts'
import {
  mapExtent,
  suburbOutlines,
  suburbPoints,
  type MapPoint,
} from './map-data.ts'
import { workPhotos } from './photos.ts'

const LEAD_BASE =
  'The suburbs our photos are from, not everywhere we work. Press one and the map goes there.'
const BAY_STATUS_END =
  ' The map goes there and pins our photos from it. The Winzelle pin gives our address and directions.'

const edged = mapSuburbs.filter((suburb) => suburb.edgeArea)
const patched = mapSuburbs.filter((suburb) => !suburb.edgeArea)

function withoutEdges(suburbs: MapSuburb[]): MapSuburb[] {
  return suburbs.map((suburb) => ({ ...suburb, edgeArea: null }))
}

function status(selection: MapSelection, suburbs = mapSuburbs): string {
  const { name, text } = mapStatus(selection, { suburbs, phone: false })
  return `${name ?? ''}${text}`
}

function expectInExtent([lat, lng]: MapPoint) {
  expect(lat).toBeGreaterThanOrEqual(mapExtent.south)
  expect(lat).toBeLessThanOrEqual(mapExtent.north)
  expect(lng).toBeGreaterThanOrEqual(mapExtent.west)
  expect(lng).toBeLessThanOrEqual(mapExtent.east)
}

describe('map suburbs', () => {
  it('lists each photo suburb once, alphabetically, with its photos in board order', () => {
    expect(mapSuburbs.map((suburb) => suburb.name)).toEqual([
      'Central',
      'Charlo',
      'Fairview',
      'Kabega',
      'Lorraine',
      'Newton Park',
      'Sunridge Park',
      'Walmer',
      'Westering',
    ])
    expect(suburbsFrom(workPhotos)).toEqual(mapSuburbs)
    const walmer = mapSuburbs.find((suburb) => suburb.name === 'Walmer')
    expect(walmer?.photos.map((photo) => photo.id)).toEqual([
      'bathroom-basin',
      'bathroom-bath',
      'ceiling-fan',
    ])
  })
})

describe('map lead', () => {
  it('counts the edges and names the patched suburbs', () => {
    expect(mapLead(mapSuburbs)).toBe(
      `${LEAD_BASE} Edges are drawn for 7 of 9 suburbs; Charlo and Fairview show a soft patch.`,
    )
  })

  it('uses the singular for one patched suburb', () => {
    expect(mapLead([...edged, patched[0]])).toBe(
      `${LEAD_BASE} Edges are drawn for 7 of 8 suburbs; Charlo shows a soft patch.`,
    )
  })

  it('counts instead of naming more than three patched suburbs', () => {
    const suburbs = [...withoutEdges(edged.slice(0, 2)), ...patched, edged[2]]
    expect(mapLead(suburbs)).toBe(
      `${LEAD_BASE} Edges are drawn for 1 of 5 suburbs; the other 4 show a soft patch.`,
    )
  })

  it('stops after the count when every suburb has an edge', () => {
    expect(mapLead(edged)).toBe(
      `${LEAD_BASE} Edges are drawn for 7 of 7 suburbs.`,
    )
  })

  it('describes the patch alone when no suburb has an edge', () => {
    expect(mapLead(withoutEdges(mapSuburbs))).toBe(
      `${LEAD_BASE} A soft patch marks the area round its name.`,
    )
  })
})

describe('map status', () => {
  it('tells a computer about the dots and a phone only about the key', () => {
    expect(
      mapStatus(null, { suburbs: mapSuburbs, phone: false }),
    ).toStrictEqual({
      name: null,
      text: `Press a suburb above, or its dot on the map.${BAY_STATUS_END}`,
    })
    expect(mapStatus(null, { suburbs: mapSuburbs, phone: true }).text).toBe(
      `Press a suburb above.${BAY_STATUS_END}`,
    )
  })

  it('gives a suburb with one month its photo and census area', () => {
    expect(
      mapStatus('Westering', { suburbs: mapSuburbs, phone: false }),
    ).toStrictEqual({
      name: 'Westering',
      text: ' · August 2025 · 1 photo: Concrete apron and ramp, Westering, August 2025. The shaded edge is the 2011 census area for Westering.',
    })
  })

  it('joins two months with "and"', () => {
    const suburbs = suburbsFrom(
      workPhotos
        .filter((photo) => photo.suburb === 'Kabega')
        .flatMap((photo) => [photo, { ...photo, month: 'May 2026' }]),
    )
    expect(status('Kabega', suburbs)).toContain(
      'Kabega · April 2026 and May 2026 · 2 photos: ',
    )
  })

  it('says which part of Walmer and Central the edge covers', () => {
    expect(status('Walmer')).toContain(
      ' The shaded edge is the 2011 census area for the core of Walmer only.',
    )
    expect(status('Central')).toContain(
      ' The shaded edge is the 2011 census area for the city centre.',
    )
  })

  it('explains the soft patch, and Fairview also its approximate point', () => {
    expect(status('Charlo')).toBe(
      'Charlo · July 2025 · 1 photo: Roof verge and ridge painted, Charlo, July 2025. There is no census edge for Charlo, so a soft patch marks the area round its name.',
    )
    expect(status('Fairview')).toBe(
      'Fairview · March 2026 · 1 photo: Channel and kerbs going in, Fairview, March 2026. There is no census edge for Fairview, so a soft patch marks the area round its name. Its point on the map is approximate.',
    )
  })

  it('gives the business its address', () => {
    expect(status(BUSINESS)).toBe(
      'Winzelle · 10 King Place, Ben Kamma, Port Elizabeth, 6025.',
    )
  })

  it('does not speak of census edges when no suburb has one', () => {
    expect(status('Charlo', withoutEdges(mapSuburbs))).toContain(
      '2025. The soft patch marks the area round its name, not an exact edge.',
    )
  })

  it('refuses a suburb it has no photos from', () => {
    expect(() => status('Summerstrand')).toThrow('Summerstrand')
  })
})

describe('map words', () => {
  it('counts the suburbs on the more button', () => {
    expect(moreSuburbsLabel(9)).toBe('All 9 suburbs')
  })

  it('names OpenStreetMap at the button that loads it, and once it has', () => {
    expect(mapCopy.showLabel).toBe('Show the map')
    expect(mapCopy.showNote).toBe(
      'The full map loads from OpenStreetMap when you press it.',
    )
    expect(mapCopy.liveNote).toBe('The map loads from OpenStreetMap.')
  })

  it('points the Google link at the business', () => {
    expect(mapCopy.googleUrl).toBe(
      'https://www.google.com/maps/search/?api=1&query=-33.9616,25.4920',
    )
  })
})

describe('map copy and map data', () => {
  it('has a point for every photo suburb', () => {
    for (const suburb of mapSuburbs) {
      expect(suburbPoints).toHaveProperty([suburb.name])
    }
  })

  it('names a census area exactly for the suburbs with an outline', () => {
    expect(edged.map((suburb) => suburb.name)).toEqual(
      Object.keys(suburbOutlines).sort((a, b) => a.localeCompare(b)),
    )
  })

  it('keeps every point and outline inside the extent', () => {
    Object.values(suburbPoints).forEach(expectInExtent)
    for (const ring of Object.values(suburbOutlines).flat()) {
      expect(ring.length % 2).toBe(0)
      for (let index = 0; index < ring.length; index += 2) {
        expectInExtent([ring[index], ring[index + 1]])
      }
    }
  })

  it('calls only Fairview approximate', () => {
    expect(
      mapSuburbs
        .filter((suburb) => suburb.approximate)
        .map((suburb) => suburb.name),
    ).toEqual(['Fairview'])
  })
})
