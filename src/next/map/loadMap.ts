// The Bay map (#144). ContactMap imports this module with import() after the
// page has mounted, so Leaflet, its styles and the drawn map data stay out of
// the main bundle. Nothing here leaves the site until goLive() asks
// OpenStreetMap for tiles.
import {
  Circle,
  Control,
  DivIcon,
  DomEvent,
  GridLayer,
  LatLng,
  LatLngBounds,
  Map as LeafletMap,
  Marker,
  Polygon,
  Polyline,
  TileLayer,
  type Handler,
  type LatLngTuple,
  type Layer,
  type PanOptions,
  type PathOptions,
  type Point,
  type PointTuple,
} from 'leaflet/dist/leaflet-src.esm.js'

import { contactFacts, mapPin } from '../../content/next/contact.ts'
import {
  BUSINESS,
  mapCopy,
  type MapSelection,
  type MapSuburb,
} from '../../content/next/map-copy.ts'
import {
  mapBase,
  mapExtent,
  mapPlaces,
  suburbOutlines,
  suburbPoints,
  type FlatLine,
  type MapPlace,
  type MapPoint,
} from '../../content/next/map-data.ts'
import {
  photoImageUrls,
  photoSourceSets,
  workPhotos,
  type WorkPhoto,
} from '../../content/next/photos.ts'
import {
  matchesMedia,
  REDUCED_MOTION_QUERY,
} from '../sections/ExplorerSheet.tsx'
import './map.css'

// OpenStreetMap's standard tiles. The browser sends its normal referrer and
// caches tiles as the server says; nothing here preloads beyond the view.
export const TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'

const MIN_ZOOM = 10
const MAX_ZOOM = 17
const ZOOM_SNAP = 0.25
const FIRST_ZOOM = 12
const BAY_MAX_ZOOM = 13
/** From these zoom levels there is room for place labels of rank 2, then 3. */
const RANK_2_ZOOM = 11
const RANK_3_ZOOM = 13
const SHOWN_MAX_ZOOM = 14
const FLY_SECONDS = 0.9
const BOUNDS_PAD = 0.05
const BOUNDS_VISCOSITY = 0.8
/** The map never leaves this box, and no tile outside it is ever requested. */
const PADDED_EXTENT = new LatLngBounds(
  [mapExtent.south, mapExtent.west],
  [mapExtent.north, mapExtent.east],
).pad(BOUNDS_PAD)

const HOME: LatLngTuple = [mapPin.latitude, mapPin.longitude]
const HOME_RADIUS_METRES = 300
/** Over the place names near a dot, which would take presses on its ring. */
const SPOT_RAISE = 100
const HOME_RAISE = 1000
const SHOWN_RAISE = 1500
const PIN_SIZE: PointTuple = [28, 42]
const PIN_TIP: PointTuple = [14, 40]
const PIN_SVG =
  '<svg viewBox="0 0 28 42" width="28" height="42" aria-hidden="true" focusable="false">' +
  '<ellipse cx="18" cy="40" rx="7" ry="2.2" fill="#102e44" opacity="0.3"/>' +
  '<path d="M14 40C14 40 3 25 3 14a11 11 0 0 1 22 0c0 11-11 26-11 26z" fill="#102e44" stroke="#ffffff" stroke-width="2"/>' +
  '<circle cx="14" cy="14" r="4.2" fill="#ffffff"/></svg>'

const PATCH_MIN_METRES = 350
const PATCH_MAX_METRES = 1500
const PATCH_NEIGHBOUR_MAX_RANK = 2
const NOTE_GAP = 14
const LABEL_MARGIN = 4
const NAME_SIDES = ['right', 'left', 'above', 'below'] as const

const RIVER = '#1f5e8a'
const FADE_ID = 'wz-map-fade'
const FADE_STOPS = [
  ['0', '0.34'],
  ['0.6', '0.26'],
  ['1', '0'],
] as const
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

const LAND_STYLE: PathOptions = {
  className: 'wz-map-base wz-map-base-land',
  stroke: false,
  fill: true,
  fillColor: '#fbf8f1',
  fillOpacity: 1,
  interactive: false,
}
const RIVER_STYLE = lineStyle('river', {
  color: RIVER,
  weight: 1.5,
  opacity: 0.8,
})
const MINOR_ROAD_STYLE = lineStyle('road-minor', {
  color: '#a6bdce',
  weight: 1.4,
})
const MAIN_ROAD_STYLE = lineStyle('road-main', { color: '#38556c', weight: 2 })
const COAST_STYLE = lineStyle('coast', { color: '#102e44', weight: 1.4 })
const OUTLINE_STYLE: PathOptions = {
  className: 'wz-map-outline',
  color: RIVER,
  weight: 1.5,
  fillColor: RIVER,
  fillOpacity: 0.12,
  interactive: false,
}
const PATCH_STYLE: PathOptions = {
  className: 'wz-map-patch',
  stroke: false,
  fillColor: `url(#${FADE_ID})`,
  fillOpacity: 1,
  interactive: false,
}

/** Room kept clear round what a view must hold, in px. */
interface Room {
  topLeft: PointTuple
  bottomRight: PointTuple
}

interface Sizes {
  bay: Room
  suburb: Room
  business: Room
  photo: PointTuple
}

// The rooms on top hold the notes, which stand above their point; the Bay
// view's side rooms hold the dots' names.
const COMPUTER_SIZES: Sizes = {
  bay: { topLeft: [56, 40], bottomRight: [110, 40] },
  suburb: { topLeft: [36, 160], bottomRight: [36, 36] },
  business: { topLeft: [36, 250], bottomRight: [36, 24] },
  photo: [64, 48],
}
const PHONE_SIZES: Sizes = {
  bay: { topLeft: [24, 28], bottomRight: [40, 28] },
  suburb: { topLeft: [24, 130], bottomRight: [24, 24] },
  business: { topLeft: [24, 210], bottomRight: [24, 16] },
  photo: [52, 40],
}

interface View {
  bounds: LatLngBounds
  room: Room
  maxZoom: number
}

interface Move {
  animate: boolean
}

export interface BayMapSettings {
  phone: boolean
  /** Touch-first screens keep one finger for the page, at computer width too. */
  touchFirst: boolean
  suburbs: MapSuburb[]
  /** Base labels keep clear of it. */
  backButton: HTMLElement
  /** Computer only: a dot or the home pin was pressed and is not shown yet. */
  onSelect(selection: string): void
}

export interface BayMap {
  /** Draws the selection and flies there; `{ animate: false }` jumps. */
  show(selection: MapSelection, move?: Move): void
  /**
   * Turns drag and zoom on and lays the tiles under the overlays. Resolves
   * with the first tile; when no tile loads, puts the map back as it was and
   * rejects. A call still waiting when remove() runs stays unsettled.
   */
  goLive(): Promise<void>
  remove(): void
}

/**
 * Leaflet clears a removed or aborted tile by pointing its src at a data:
 * GIF, which the CSP's img-src refuses and logs as a violation. Removing
 * the attribute cancels the request the same way without one.
 */
export class CspSafeTileLayer extends TileLayer {
  override _removeTile(key: string): void {
    const tile = this._tiles[key]
    if (!tile) return
    tile.el.removeAttribute('src')
    GridLayer.prototype._removeTile.call(this, key)
  }

  override _abortLoading(): void {
    for (const [key, tile] of Object.entries(this._tiles)) {
      if (tile.coords.z === this._tileZoom) continue
      tile.el.onload = null
      tile.el.onerror = null
      if (tile.el.complete) continue
      tile.el.removeAttribute('src')
      tile.el.remove()
      Reflect.deleteProperty(this._tiles, key)
      this.fire('tileabort', { tile: tile.el, coords: tile.coords })
    }
  }
}

/** Keyboard pans jump instead of gliding when reduced motion is set. */
export class StillMap extends LeafletMap {
  override panBy(offset: Point | PointTuple, options?: PanOptions): this {
    return super.panBy(offset, { ...options, animate: false })
  }
}

/* ===== Geometry ===== */

type Side = (typeof NAME_SIDES)[number]
export type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>

function boxesMeet(a: Box, b: Box): boolean {
  return (
    a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  )
}

function isInside(box: Box, frame: Box): boolean {
  return (
    box.left >= frame.left + LABEL_MARGIN &&
    box.right <= frame.right - LABEL_MARGIN &&
    box.top >= frame.top + LABEL_MARGIN &&
    box.bottom <= frame.bottom - LABEL_MARGIN
  )
}

/** What a label must stay inside, and what it must not touch. */
export interface Surroundings {
  frame: Box
  taken: Box[]
}

function isClear(box: Box, { frame, taken }: Surroundings): boolean {
  return isInside(box, frame) && !taken.some((other) => boxesMeet(box, other))
}

/** The first side, in the order right, left, above, below, with a clear box. */
export function firstClearSide(
  boxAt: (side: Side) => Box,
  surroundings: Surroundings,
): Side | undefined {
  return NAME_SIDES.find((side) => isClear(boxAt(side), surroundings))
}

/**
 * How far a photo note rises to stand on its area's north edge, in px. The
 * frame's top caps it.
 */
export function noteLift(note: {
  dotY: number
  northY: number
  height: number
}): number {
  const room = note.dotY - NOTE_GAP - LABEL_MARGIN - note.height
  return Math.max(0, Math.min(note.dotY - note.northY, room))
}

function metresBetween(a: MapPoint, b: MapPoint): number {
  return new LatLng(...a).distanceTo([...b])
}

/**
 * Half the distance to the nearest larger place or other suburb, clamped;
 * then shrunk pairwise so no two patches overlap.
 */
export function patchRadii(
  suburbs: Pick<MapPlace, 'name' | 'point'>[],
  places: MapPlace[],
): Map<string, number> {
  const neighbours = places.filter(
    (place) => place.rank <= PATCH_NEIGHBOUR_MAX_RANK,
  )
  const patches = suburbs.map((suburb) => {
    const others = suburbs.filter((other) => other !== suburb)
    const distances = [...neighbours, ...others].map((other) =>
      metresBetween(suburb.point, other.point),
    )
    const radius = Math.min(...distances) / 2
    return {
      ...suburb,
      radius: Math.min(PATCH_MAX_METRES, Math.max(PATCH_MIN_METRES, radius)),
    }
  })
  const pairs = patches.flatMap((a, index) =>
    patches.slice(index + 1).map((b) => [a, b] as const),
  )
  for (const [a, b] of pairs) {
    const shrink = metresBetween(a.point, b.point) / (a.radius + b.radius)
    if (shrink >= 1) continue
    a.radius *= shrink
    b.radius *= shrink
  }
  return new Map(patches.map((patch) => [patch.name, patch.radius]))
}

function pointsOf(line: FlatLine): LatLngTuple[] {
  return Array.from({ length: line.length / 2 }, (_, index) => [
    line[index * 2],
    line[index * 2 + 1],
  ])
}

/** Which place labels a zoom level has room for: ranks 1 to this one. */
function labelLevel(zoom: number): string {
  if (zoom < RANK_2_ZOOM) return '1'
  return zoom < RANK_3_ZOOM ? '2' : '3'
}

/* ===== Pieces of the map ===== */

function lineStyle(kind: string, style: PathOptions): PathOptions {
  return {
    className: `wz-map-base wz-map-base-${kind}`,
    interactive: false,
    lineCap: 'round',
    lineJoin: 'round',
    ...style,
  }
}

/** Land, rivers, roads and coast, in drawing order. */
function baseShapes(): Layer[] {
  const { north, south, east, west } = mapExtent
  const [mainland, ...islands] = mapBase.coast.map(pointsOf)
  // The mainland's coast runs west to east; the extent's corners close it.
  const land: LatLngTuple[] = [
    ...mainland,
    [north, east],
    [north, west],
    [south, west],
  ]
  return [
    ...[land, ...islands].map((ring) => new Polygon(ring, LAND_STYLE)),
    new Polyline(mapBase.rivers.map(pointsOf), RIVER_STYLE),
    new Polyline(mapBase.minorRoads.map(pointsOf), MINOR_ROAD_STYLE),
    new Polyline(mapBase.roads.map(pointsOf), MAIN_ROAD_STYLE),
    new Polyline(mapBase.coast.map(pointsOf), COAST_STYLE),
  ]
}

function markerElement(marker: Marker): HTMLElement {
  const element = marker.getElement()
  if (!element) throw new Error('Leaflet did not create the marker element')
  return element
}

function addPlaceLabel(map: LeafletMap, place: MapPlace): Layer {
  const marker = new Marker([...place.point], {
    interactive: false,
    keyboard: false,
    icon: new DivIcon({ className: 'wz-map-place', iconSize: null }),
  }).addTo(map)
  const element = markerElement(marker)
  element.dataset.rank = String(place.rank)
  element.textContent = place.name
  return marker
}

function textSpan(className: string, text: string): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = className
  span.textContent = text
  return span
}

/** One element is the suburb's dot and, once shown, its photo note. */
interface Spot {
  name: string
  point: MapPoint
  photos: WorkPhoto[]
  marker: Marker
  element: HTMLElement
}

function pointOf(name: string): MapPoint {
  const point = suburbPoints[name]
  if (!point) throw new Error(`No map point for the suburb ${name}`)
  return point
}

/** The dots' names pick their sides in this order: the first gets first pick. */
function inBoardOrder(suburbs: MapSuburb[]): MapSuburb[] {
  const place = (suburb: MapSuburb) => workPhotos.indexOf(suburb.photos[0])
  return [...suburbs].sort((a, b) => place(a) - place(b))
}

function spotName({ name, approximate }: MapSuburb): HTMLSpanElement {
  const span = textSpan('wz-map-spot-name', name)
  if (approximate) {
    span.append(textSpan('wz-map-spot-about', mapCopy.aboutSuffix))
  }
  return span
}

function addSpot(map: LeafletMap, suburb: MapSuburb): Spot {
  const { name, photos } = suburb
  const point = pointOf(name)
  const marker = new Marker([...point], {
    keyboard: false,
    zIndexOffset: SPOT_RAISE,
    riseOnHover: true,
    icon: new DivIcon({ className: 'wz-map-spot', iconSize: null }),
  }).addTo(map)
  const element = markerElement(marker)
  const unit =
    photos.length === 1 ? mapCopy.countUnitOne : mapCopy.countUnitMany
  element.dataset.suburb = name
  // The key under the map is the way in for keyboards and screen readers.
  element.tabIndex = -1
  element.setAttribute('aria-hidden', 'true')
  element.append(
    spotName(suburb),
    textSpan('wz-map-spot-count', `${photos.length}${unit}`),
  )
  return { name, point, photos, marker, element }
}

function addHomePin(map: LeafletMap, settings: { pressable: boolean }): Marker {
  const marker = new Marker(HOME, {
    interactive: settings.pressable,
    keyboard: false,
    zIndexOffset: HOME_RAISE,
    icon: new DivIcon({
      className: 'wz-map-pin',
      html: PIN_SVG,
      iconSize: PIN_SIZE,
      iconAnchor: PIN_TIP,
    }),
  }).addTo(map)
  const element = markerElement(marker)
  element.setAttribute('role', 'img')
  element.setAttribute('aria-label', contactFacts.mapPinLabel)
  element.toggleAttribute('data-pressable', settings.pressable)
  return marker
}

function thumbnail(
  photo: WorkPhoto,
  [width, height]: PointTuple,
): HTMLImageElement {
  const image = document.createElement('img')
  image.alt = ''
  image.width = width
  image.height = height
  image.draggable = false
  image.sizes = `${width}px`
  image.srcset = photoSourceSets(photo).webp
  image.src = photoImageUrls(photo).webp
  return image
}

function noteLink(label: string, url: string): HTMLAnchorElement {
  const link = document.createElement('a')
  link.className = 'wz-voice'
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener'
  link.textContent = label
  return link
}

function addBusinessNote(map: LeafletMap): Layer {
  const marker = new Marker(HOME, {
    keyboard: false,
    zIndexOffset: SHOWN_RAISE,
    icon: new DivIcon({ className: 'wz-map-business', iconSize: null }),
  }).addTo(map)
  const element = markerElement(marker)
  const links = textSpan('wz-map-business-links', '')
  links.append(
    noteLink(mapCopy.directionsLabel, contactFacts.directionsUrl),
    noteLink(mapCopy.googleLabel, mapCopy.googleUrl),
  )
  element.setAttribute('role', 'group')
  element.setAttribute(
    'aria-label',
    `${mapCopy.businessName}, ${contactFacts.address}`,
  )
  element.append(
    textSpan('wz-map-business-name', mapCopy.businessName),
    textSpan('wz-map-business-address', contactFacts.address),
    links,
  )
  // A press on a link must not start a drag or a double-click zoom.
  DomEvent.disableClickPropagation(element)
  return marker
}

/** The soft patch's fill: river blue that fades out towards the edge. */
function addFadeGradient(container: HTMLElement): void {
  const svg = container.querySelector('.leaflet-overlay-pane svg')
  if (!svg || svg.querySelector(`#${FADE_ID}`)) return
  const gradient = document.createElementNS(SVG_NAMESPACE, 'radialGradient')
  gradient.id = FADE_ID
  for (const [offset, opacity] of FADE_STOPS) {
    const stop = document.createElementNS(SVG_NAMESPACE, 'stop')
    stop.setAttribute('offset', offset)
    stop.setAttribute('stop-color', RIVER)
    stop.setAttribute('stop-opacity', opacity)
    gradient.append(stop)
  }
  const defs = document.createElementNS(SVG_NAMESPACE, 'defs')
  defs.append(gradient)
  svg.prepend(defs)
}

/** Resolves with the first tile; rejects when every request has failed. */
function firstTile(tiles: TileLayer, map: LeafletMap): Promise<void> {
  return new Promise((resolve, reject) => {
    tiles.on('tileload', () => resolve())
    // Fires when no request is open any more, after any tileload.
    tiles.on('load', () => reject(new Error('No map tile loaded')))
    tiles.addTo(map)
  })
}

function createLeafletMap(container: HTMLElement): LeafletMap {
  const animate = !matchesMedia(REDUCED_MOTION_QUERY)
  const MapClass = animate ? LeafletMap : StillMap
  const map = new MapClass(container, {
    zoomSnap: ZOOM_SNAP,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    maxBounds: PADDED_EXTENT,
    maxBoundsViscosity: BOUNDS_VISCOSITY,
    // The print's caption carries the attribution, linked to OSM's
    // copyright page, before and after the tiles load.
    attributionControl: false,
    zoomControl: false,
    // goLive() turns these on, except the scroll wheel: it scrolls the page.
    dragging: false,
    boxZoom: false,
    touchZoom: false,
    doubleClickZoom: false,
    keyboard: false,
    scrollWheelZoom: false,
    zoomAnimation: animate,
    inertia: animate,
    fadeAnimation: false,
    markerZoomAnimation: false,
  })
  // Leaflet builds marker elements only once the map has a view.
  return map.setView(HOME, FIRST_ZOOM, { animate: false })
}

/* ===== The map ===== */

class DrawnBayMap implements BayMap {
  private readonly container: HTMLElement
  private readonly settings: BayMapSettings
  private readonly sizes: Sizes
  private readonly map: LeafletMap
  private readonly spots: Spot[]
  private readonly homePin: Marker
  private readonly radii: Map<string, number>
  private readonly resizes: ResizeObserver
  /** Names, labels and notes change size when a font they use arrives. */
  private readonly followFonts = () => this.tidy()
  private base: Layer[]
  private selection: MapSelection = null
  private view: View
  /** The suburb whose photo note is up, and its area's north edge. */
  private shown: { spot: Spot; north: number } | null = null
  /** The layer the selection added: an edge, a patch or the business note. */
  private highlight: Layer | null = null
  private isLive = false
  private isRemoved = false
  private width: number

  constructor(container: HTMLElement, settings: BayMapSettings) {
    this.container = container
    this.settings = settings
    this.sizes = settings.phone ? PHONE_SIZES : COMPUTER_SIZES
    this.width = container.clientWidth
    this.map = createLeafletMap(container)
    this.base = [
      ...baseShapes().map((shape) => shape.addTo(this.map)),
      ...mapPlaces.map((place) => addPlaceLabel(this.map, place)),
    ]
    this.homePin = addHomePin(this.map, { pressable: !settings.phone })
    this.spots = inBoardOrder(settings.suburbs).map((suburb) =>
      addSpot(this.map, suburb),
    )
    this.radii = patchRadii(this.spots, mapPlaces)
    this.listenForPresses()

    this.view = this.bayView()
    this.moveTo(this.view, { animate: false })
    this.map.on('zoomend moveend', () => this.tidy())
    this.tidy()
    this.resizes = new ResizeObserver(() => this.followSize())
    this.resizes.observe(container)
    document.fonts?.addEventListener('loadingdone', this.followFonts)
  }

  show(selection: MapSelection, move: Move = { animate: true }): void {
    this.selection = selection
    this.clearShown()
    if (selection === null) {
      this.moveTo(this.bayView(), move)
      return
    }
    if (selection === BUSINESS) {
      this.showBusiness(move)
      return
    }
    this.showSuburb(selection, move)
  }

  async goLive(): Promise<void> {
    if (this.isLive) return
    this.isLive = true
    const { tabIndex } = this.container
    const tiles = new CspSafeTileLayer(TILE_URL, {
      minZoom: MIN_ZOOM,
      maxZoom: MAX_ZOOM,
      bounds: PADDED_EXTENT,
    })
    const zoomControl = new Control.Zoom({ position: 'bottomleft' })
    zoomControl.addTo(this.map)
    for (const handler of this.liveHandlers()) handler.enable()
    try {
      await firstTile(tiles, this.map)
      if (!this.isRemoved) this.removeBase()
    } catch (error) {
      if (this.isRemoved) throw error
      this.map.removeLayer(tiles)
      zoomControl.remove()
      this.stopLive(tabIndex)
      throw error
    }
  }

  remove(): void {
    this.isRemoved = true
    this.resizes.disconnect()
    document.fonts?.removeEventListener('loadingdone', this.followFonts)
    this.map.remove()
  }

  private liveHandlers(): Handler[] {
    const { phone, touchFirst } = this.settings
    const { dragging, boxZoom, touchZoom, doubleClickZoom, keyboard } = this.map
    const everywhere = [touchZoom, doubleClickZoom, keyboard]
    // One finger keeps scrolling the page there; the key moves the map.
    if (phone || touchFirst) return everywhere
    return [dragging, boxZoom, ...everywhere]
  }

  private stopLive(tabIndex: number): void {
    for (const handler of this.liveHandlers()) handler.disable()
    // Leaflet's keyboard handler made the container a Tab stop and does not
    // undo that.
    this.container.tabIndex = tabIndex
    this.isLive = false
    this.moveTo(this.view, { animate: false })
  }

  private removeBase(): void {
    for (const layer of this.base) this.map.removeLayer(layer)
    this.base = []
  }

  private listenForPresses(): void {
    if (this.settings.phone) return
    this.homePin.on('click', () => this.press(BUSINESS))
    for (const { marker, name } of this.spots) {
      marker.on('click', () => this.press(name))
    }
  }

  private press(selection: string): void {
    if (selection !== this.selection) this.settings.onSelect(selection)
  }

  private followSize(): void {
    this.map.invalidateSize({ animate: false })
    const { clientWidth } = this.container
    if (clientWidth === this.width) return
    this.width = clientWidth
    if (!this.isLive) this.moveTo(this.view, { animate: false })
  }

  private clearShown(): void {
    if (this.highlight) this.map.removeLayer(this.highlight)
    this.highlight = null
    if (!this.shown) return
    const { element, marker } = this.shown.spot
    element.querySelector('.wz-map-photos')?.remove()
    element.removeAttribute('data-shown')
    element.style.removeProperty('--wz-note-lift')
    marker.setZIndexOffset(SPOT_RAISE)
    this.shown = null
  }

  private showBusiness(move: Move): void {
    this.highlight = addBusinessNote(this.map)
    this.tidyLabels()
    const view = {
      bounds: new LatLng(...HOME).toBounds(HOME_RADIUS_METRES * 2),
      room: this.sizes.business,
      maxZoom: SHOWN_MAX_ZOOM,
    }
    this.moveTo(view, move)
  }

  private showSuburb(name: string, move: Move): void {
    const spot = this.spots.find((candidate) => candidate.name === name)
    if (!spot) throw new Error(`Unknown map suburb: ${name}`)
    spot.element.setAttribute('data-shown', '')
    spot.marker.setZIndexOffset(SHOWN_RAISE)
    this.tidyLabels()
    this.pinPhotos(spot)
    const bounds = this.drawArea(spot)
    this.shown = { spot, north: bounds.getNorth() }
    const { suburb: room } = this.sizes
    this.moveTo({ bounds, room, maxZoom: SHOWN_MAX_ZOOM }, move)
    this.placeNote()
  }

  private pinPhotos({ element, photos }: Spot): void {
    const pinned = textSpan('wz-map-photos', '')
    pinned.append(...photos.map((photo) => thumbnail(photo, this.sizes.photo)))
    element.append(pinned)
  }

  /** The census edge, else a soft patch; returns the bounds to fly to. */
  private drawArea({ name, point }: Spot): LatLngBounds {
    const rings = suburbOutlines[name]
    if (rings) {
      const outline = new Polygon(rings.map(pointsOf), OUTLINE_STYLE)
      this.highlight = outline.addTo(this.map)
      return outline.getBounds()
    }
    const radius = this.radii.get(name) ?? PATCH_MIN_METRES
    addFadeGradient(this.container)
    const patch = new Circle([...point], { ...PATCH_STYLE, radius })
    this.highlight = patch.addTo(this.map)
    return new LatLng(...point).toBounds(radius * 2)
  }

  private bayView(): View {
    const points = this.spots.map(({ point }): LatLngTuple => [...point])
    return {
      bounds: new LatLngBounds([...points, HOME]),
      room: this.sizes.bay,
      maxZoom: BAY_MAX_ZOOM,
    }
  }

  private moveTo(view: View, { animate }: Move): void {
    this.view = view
    // A hidden container has no size to fit; followSize() moves it later.
    if (!this.container.clientWidth) return
    const fit = {
      maxZoom: view.maxZoom,
      paddingTopLeft: view.room.topLeft,
      paddingBottomRight: view.room.bottomRight,
    }
    if (!animate || matchesMedia(REDUCED_MOTION_QUERY)) {
      this.map.fitBounds(view.bounds, { ...fit, animate: false })
      return
    }
    this.map.flyToBounds(view.bounds, { ...fit, duration: FLY_SECONDS })
  }

  private tidy(): void {
    this.container.dataset.labels = labelLevel(this.map.getZoom())
    this.placeNote()
    this.tidyLabels()
  }

  private placeNote(): void {
    if (!this.shown) return
    const { spot, north } = this.shown
    const [latitude, longitude] = spot.point
    const lift = noteLift({
      dotY: this.map.latLngToContainerPoint([latitude, longitude]).y,
      northY: this.map.latLngToContainerPoint([north, longitude]).y,
      height: spot.element.offsetHeight,
    })
    spot.element.style.setProperty('--wz-note-lift', `${Math.round(lift)}px`)
  }

  /** Names the dots at the Bay view and hides base labels that would clash. */
  private tidyLabels(): void {
    const isBay = this.selection === null
    const isNamed = isBay && !this.settings.phone
    this.container.toggleAttribute('data-overview', isBay)
    this.container.toggleAttribute('data-named', isNamed)
    const surroundings = this.surroundings()
    if (isNamed) this.placeNames(surroundings)
    this.coverLabels(surroundings)
  }

  private surroundings(): Surroundings {
    const { container, homePin, spots, settings } = this
    const noteParts = '.wz-map-spot[data-shown] *, .wz-map-business *'
    const elements: Element[] = [
      ...spots.map((spot) => spot.element),
      markerElement(homePin),
      ...container.querySelectorAll(noteParts),
    ]
    const hasBackButton = settings.backButton.getClientRects().length > 0
    if (this.selection !== null && hasBackButton) {
      elements.push(settings.backButton)
    }
    return {
      frame: container.getBoundingClientRect(),
      taken: elements.map((element) => element.getBoundingClientRect()),
    }
  }

  private placeNames(surroundings: Surroundings): void {
    for (const { element } of this.spots) {
      const name = element.querySelector('.wz-map-spot-name')
      if (!name) continue
      const boxAt = (side: Side) => {
        element.dataset.side = side
        return name.getBoundingClientRect()
      }
      const side = firstClearSide(boxAt, surroundings)
      element.dataset.side = side ?? 'none'
      if (side) surroundings.taken.push(name.getBoundingClientRect())
    }
  }

  private coverLabels(surroundings: Surroundings): void {
    const labels = [...this.container.querySelectorAll('.wz-map-place')]
    // Measured first and changed after, so the page lays out only once.
    const covered = labels.filter(
      (label) =>
        label.getClientRects().length > 0 &&
        !isClear(label.getBoundingClientRect(), surroundings),
    )
    for (const label of labels) {
      label.toggleAttribute('data-covered', covered.includes(label))
    }
  }
}

export function createBayMap(
  container: HTMLElement,
  settings: BayMapSettings,
): BayMap {
  return new DrawnBayMap(container, settings)
}
