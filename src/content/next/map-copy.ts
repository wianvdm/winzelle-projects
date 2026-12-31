// Words for the Bay map print (#144) and the suburb list behind them. The drawn
// shapes live in map-data.ts, which only the lazy map chunk loads, so what the
// words need to know about a suburb's edge and point is stated here.

import { contactFacts, mapPin } from './contact.ts'
import { photoCaption, workPhotos, type WorkPhoto } from './photos.ts'

export const BUSINESS = 'business'

/** A suburb name, BUSINESS, or null for the whole-Bay view. */
export type MapSelection = string | null

export interface MapSuburb {
  name: string
  /** Board order. */
  photos: WorkPhoto[]
  /** The point is derived, not a mapped place. */
  approximate: boolean
  /** Words for the census area the edge shows; null means a soft patch. */
  edgeArea: string | null
}

export interface MapStatus {
  /** Set in bold; the text follows it directly. */
  name: string | null
  text: string
}

const EDGE_AREAS: Partial<Record<string, string>> = {
  Central: 'the city centre',
  Kabega: 'Kabega',
  Lorraine: 'Lorraine',
  'Newton Park': 'Newton Park',
  'Sunridge Park': 'Sunridge Park',
  Walmer: 'the core of Walmer only',
  Westering: 'Westering',
}

const APPROXIMATE_SUBURBS = new Set(['Fairview'])

export function suburbsFrom(photos: WorkPhoto[]): MapSuburb[] {
  const names = [...new Set(photos.map((photo) => photo.suburb))]
  return names
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({
      name,
      photos: photos.filter((photo) => photo.suburb === name),
      approximate: APPROXIMATE_SUBURBS.has(name),
      edgeArea: EDGE_AREAS[name] ?? null,
    }))
}

export const mapSuburbs: MapSuburb[] = suburbsFrom(workPhotos)

const LEAD_BASE =
  'The suburbs our photos are from, not everywhere we work. Press one and the map goes there.'

// Past this many, the lead counts the suburbs without an edge instead of naming them, so it keeps its lines.
const PATCH_NAMES_MAX = 3

function listWords(words: string[]): string {
  if (words.length < 2) return words.join('')
  return `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
}

function patchWords(names: string[]): string {
  if (names.length > PATCH_NAMES_MAX) {
    return `; the other ${names.length} show a soft patch.`
  }
  const verb = names.length === 1 ? 'shows' : 'show'
  return `; ${listWords(names)} ${verb} a soft patch.`
}

export function mapLead(suburbs: MapSuburb[]): string {
  const patched = suburbs.filter((suburb) => !suburb.edgeArea)
  const edgeCount = suburbs.length - patched.length
  if (!edgeCount) {
    return `${LEAD_BASE} A soft patch marks the area round its name.`
  }
  const lead = `${LEAD_BASE} Edges are drawn for ${edgeCount} of ${suburbs.length} suburbs`
  if (!patched.length) return `${lead}.`
  return `${lead}${patchWords(patched.map((suburb) => suburb.name))}`
}

const BAY_STATUS_END =
  'The map goes there and pins our photos from it. The Winzelle pin gives our address and directions.'
const BAY_STATUS = `Press a suburb above, or its dot on the map. ${BAY_STATUS_END}`
// The dots take no press on a phone.
const BAY_STATUS_PHONE = `Press a suburb above. ${BAY_STATUS_END}`

function areaLine(suburb: MapSuburb, suburbs: MapSuburb[]): string {
  if (suburb.edgeArea) {
    return `The shaded edge is the 2011 census area for ${suburb.edgeArea}.`
  }
  if (suburbs.some((other) => other.edgeArea)) {
    return `There is no census edge for ${suburb.name}, so a soft patch marks the area round its name.`
  }
  return 'The soft patch marks the area round its name, not an exact edge.'
}

function suburbStatus(suburb: MapSuburb, suburbs: MapSuburb[]): string {
  const months = [...new Set(suburb.photos.map((photo) => photo.month))]
  const count = suburb.photos.length
  const unit = count === 1 ? mapCopy.countUnitOne : mapCopy.countUnitMany
  const captions = suburb.photos.map(photoCaption).join('; ')
  const approximate = suburb.approximate
    ? ' Its point on the map is approximate.'
    : ''
  return ` · ${months.join(' and ')} · ${count}${unit}: ${captions}. ${areaLine(suburb, suburbs)}${approximate}`
}

export function mapStatus(
  selection: MapSelection,
  view: { suburbs: MapSuburb[]; phone: boolean },
): MapStatus {
  if (!selection) {
    return { name: null, text: view.phone ? BAY_STATUS_PHONE : BAY_STATUS }
  }
  if (selection === BUSINESS) {
    return {
      name: mapCopy.businessName,
      text: ` · ${contactFacts.address}.`,
    }
  }
  const suburb = view.suburbs.find((candidate) => candidate.name === selection)
  if (!suburb) throw new Error(`Unknown map suburb: ${selection}`)
  return { name: suburb.name, text: suburbStatus(suburb, view.suburbs) }
}

export function moreSuburbsLabel(count: number): string {
  return `All ${count} suburbs`
}

const COORDINATE_DECIMALS = 4

export const mapCopy = {
  title: 'Where our photos are from',
  showLabel: 'Show the map',
  backLabel: 'Back to the whole Bay',
  showNote: 'The full map loads from OpenStreetMap when you press it.',
  liveNote: 'The map loads from OpenStreetMap.',
  // The directions link sits between the first and last part.
  failedBefore: 'The map did not load. Try again, or use the ',
  failedLink: 'directions',
  failedAfter: '.',
  regionLabel:
    'Map of Nelson Mandela Bay. Arrow keys move it; plus and minus zoom.',
  regionLabelPhone: 'Map of Nelson Mandela Bay. Plus and minus zoom.',
  edgeCredit:
    'Suburb edges: Statistics South Africa, Census 2011 (copy from UCT Libraries), simplified by Winzelle.',
  osmCreditLead: 'Map: ',
  keyListLabel: 'Suburbs from our job photos',
  keyFewerLabel: 'Show fewer',
  countUnitOne: ' photo',
  countUnitMany: ' photos',
  aboutSuffix: ' (about)',
  businessName: 'Winzelle',
  businessPlace: '10 King Place',
  directionsLabel: 'Get directions',
  googleLabel: 'Open in Google Maps',
  googleUrl: `https://www.google.com/maps/search/?api=1&query=${mapPin.latitude.toFixed(COORDINATE_DECIMALS)},${mapPin.longitude.toFixed(COORDINATE_DECIMALS)}`,
} as const
