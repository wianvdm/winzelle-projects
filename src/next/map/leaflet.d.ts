// Types for the part of Leaflet 1.9 that src/next/map/loadMap.ts uses.
// @types/leaflet is not a dependency, so this covers only those calls,
// including the underscore members the CSP-safe tile layer overrides.
declare module 'leaflet/dist/leaflet-src.esm.js' {
  export type LatLngTuple = [number, number]
  export type PointTuple = [number, number]

  export class LatLng {
    constructor(latitude: number, longitude: number)
    /** Metres over the earth's surface. */
    distanceTo(other: LatLngTuple): number
    /** A box with sides of this many metres round the point. */
    toBounds(sizeInMetres: number): LatLngBounds
  }

  export class LatLngBounds {
    constructor(corner: LatLngTuple, oppositeCorner: LatLngTuple)
    constructor(points: LatLngTuple[])
    pad(bufferRatio: number): LatLngBounds
    getNorth(): number
  }

  export class Point {
    x: number
    y: number
  }

  export interface MapOptions {
    attributionControl?: boolean
    zoomControl?: boolean
    scrollWheelZoom?: boolean
    dragging?: boolean
    boxZoom?: boolean
    touchZoom?: boolean
    doubleClickZoom?: boolean
    keyboard?: boolean
    zoomSnap?: number
    minZoom?: number
    maxZoom?: number
    maxBounds?: LatLngBounds
    maxBoundsViscosity?: number
    zoomAnimation?: boolean
    fadeAnimation?: boolean
    markerZoomAnimation?: boolean
    inertia?: boolean
  }

  export interface PanOptions {
    animate?: boolean
    duration?: number
  }

  export interface FitOptions extends PanOptions {
    maxZoom?: number
    paddingTopLeft?: PointTuple
    paddingBottomRight?: PointTuple
  }

  export class Handler {
    enable(): this
    disable(): this
  }

  export class Evented {
    on(types: string, listener: () => void): this
    fire(type: string, data?: object): this
  }

  export class Map extends Evented {
    constructor(element: HTMLElement, options?: MapOptions)
    dragging: Handler
    boxZoom: Handler
    touchZoom: Handler
    doubleClickZoom: Handler
    keyboard: Handler
    setView(center: LatLngTuple, zoom: number, options?: PanOptions): this
    fitBounds(bounds: LatLngBounds, options?: FitOptions): this
    flyToBounds(bounds: LatLngBounds, options?: FitOptions): this
    invalidateSize(options: { animate: boolean }): this
    panBy(offset: Point | PointTuple, options?: PanOptions): this
    getZoom(): number
    latLngToContainerPoint(latlng: LatLngTuple): Point
    removeLayer(layer: Layer): this
    remove(): this
  }

  export class Layer extends Evented {
    addTo(map: Map): this
  }

  export interface TileLayerOptions {
    minZoom?: number
    maxZoom?: number
    bounds?: LatLngBounds
  }

  export interface TileRecord {
    el: HTMLImageElement
    coords: { x: number; y: number; z: number }
  }

  export class GridLayer extends Layer {
    _tiles: Record<string, TileRecord>
    _tileZoom: number
    _removeTile(key: string): void
  }

  export class TileLayer extends GridLayer {
    constructor(urlTemplate: string, options?: TileLayerOptions)
    _abortLoading(): void
  }

  export interface PathOptions {
    className?: string
    stroke?: boolean
    color?: string
    weight?: number
    opacity?: number
    lineCap?: 'round'
    lineJoin?: 'round'
    fill?: boolean
    fillColor?: string
    fillOpacity?: number
    interactive?: boolean
  }

  export class Polyline extends Layer {
    /** One line, or several drawn as one path. */
    constructor(latlngs: LatLngTuple[] | LatLngTuple[][], options?: PathOptions)
    getBounds(): LatLngBounds
  }

  export class Polygon extends Polyline {}

  export class Circle extends Layer {
    /** The radius is in metres. */
    constructor(latlng: LatLngTuple, options: PathOptions & { radius: number })
  }

  export interface DivIconOptions {
    className?: string
    html?: string
    /** null leaves the size to CSS. */
    iconSize?: PointTuple | null
    iconAnchor?: PointTuple
  }

  export class DivIcon {
    constructor(options?: DivIconOptions)
  }

  export interface MarkerOptions {
    icon?: DivIcon
    keyboard?: boolean
    interactive?: boolean
    riseOnHover?: boolean
    zIndexOffset?: number
  }

  export class Marker extends Layer {
    constructor(latlng: LatLngTuple, options?: MarkerOptions)
    getElement(): HTMLElement | undefined
    setZIndexOffset(offset: number): this
  }

  export const Control: {
    Zoom: new (options?: {
      position?: 'topleft' | 'topright' | 'bottomleft' | 'bottomright'
    }) => { addTo(map: Map): unknown; remove(): unknown }
  }

  export const DomEvent: {
    disableClickPropagation(element: HTMLElement): void
  }
}
