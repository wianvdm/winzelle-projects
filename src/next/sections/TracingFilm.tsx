import {
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type SyntheticEvent,
} from 'react'
import { flushSync } from 'react-dom'

import { tracingFilm, type FilmEndCopy } from '../../content/next/film.ts'
import type {
  DrawingPartProps,
  DrawingView,
  TradeDrawingComponent,
} from '../drawings/index.ts'
import { matchesMedia, REDUCED_MOTION_QUERY } from './ExplorerSheet.tsx'
import './film.css'

// The drawing's viewBox, in the units every film position is in.
const VIEW_WIDTH = 600
const VIEW_HEIGHT = 360
/** How much film shows at the drawing's right edge while it is parked. */
const PARKED_SLIVER = 18
const PARKED_X = VIEW_WIDTH - PARKED_SLIVER
const COVERED_X = 0
/** The clips run past the frame, so they never cut its edge. */
const CLIP_BLEED = 10

const SNAP_MS = 220
/** Within a pixel of its end the snap lands: its last frames would not show. */
const LANDED_PX = 1
const DRAG_THRESHOLD_PX = 4
/** A release past this share of the travel carries on to the other end. */
const FLIP_SHARE = 0.15
const EDGE_HIT_PX = 44
const TAB_GAP_PX = 8

// Constant, like wz-paper-noise: the page has one film. film.css names the
// open clip.
const FILM_CLIP_ID = 'wz-film-clip'
const OPEN_CLIP_ID = 'wz-film-open'

const restingX = (covered: boolean) => (covered ? COVERED_X : PARKED_X)

interface FilmMotion {
  position: () => number
  /** Of the pointer's pixels, at the drawing's size now. */
  unitsPerPixel: () => number
  place: (x: number) => void
  stop: () => void
  /**
   * Snaps to `target`. `startedAt` is the press's own timestamp: a busy page
   * hands the event over late, and the snap must not add that to its 220ms.
   */
  slideTo: (target: number, startedAt: number) => void
}

/**
 * The film's moving parts, written through refs: a frame of a drag or a snap
 * never renders React, and a render never moves the film.
 */
function useFilmPosition() {
  const railRef = useRef<HTMLDivElement>(null)
  const leafRef = useRef<HTMLButtonElement>(null)
  const tabRef = useRef<HTMLButtonElement>(null)
  const clipRef = useRef<SVGRectElement>(null)
  const openRef = useRef<SVGRectElement>(null)
  const edgeRef = useRef<SVGGElement>(null)
  const edgeHitRef = useRef<SVGRectElement>(null)
  const positionRef = useRef(PARKED_X)
  const frameRef = useRef(0)

  const placeInDrawing = (x: number) => {
    clipRef.current?.setAttribute('x', String(x))
    openRef.current?.setAttribute('width', String(VIEW_WIDTH + x))
    edgeRef.current?.setAttribute('transform', `translate(${x} 0)`)
  }

  // CSSOM and attributes, never a style attribute: the CSP forbids those.
  const placeOnRail = (x: number) => {
    const rail = railRef.current
    const leaf = leafRef.current
    const tab = tabRef.current
    // No layout (a hidden page, jsdom): the observer places it once there is.
    if (!rail?.clientWidth || !leaf || !tab) return
    const coveredLeft = leaf.offsetLeft + leaf.offsetWidth + TAB_GAP_PX
    const parkedLeft = Math.max(coveredLeft, rail.clientWidth - tab.offsetWidth)
    const left = coveredLeft + (x / PARKED_X) * (parkedLeft - coveredLeft)
    tab.style.transform = `translateX(${left}px)`
    tab.dataset.placed = ''
    const hitWidth = Math.max(
      PARKED_SLIVER,
      (EDGE_HIT_PX * VIEW_WIDTH) / rail.clientWidth,
    )
    edgeHitRef.current?.setAttribute('x', String(PARKED_SLIVER - hitWidth))
    edgeHitRef.current?.setAttribute('width', String(hitWidth))
  }

  const place = (x: number) => {
    positionRef.current = x
    // The rail first: it reads the layout, which the drawing's writes make
    // stale, and a stale layout costs a full pass on every frame.
    placeOnRail(x)
    placeInDrawing(x)
  }

  const unitsPerPixel = () => VIEW_WIDTH / (railRef.current?.clientWidth ?? 0)

  const stop = () => cancelAnimationFrame(frameRef.current)

  const slideTo = (target: number, startedAt: number) => {
    stop()
    if (matchesMedia(REDUCED_MOTION_QUERY)) {
      place(target)
      return
    }
    const from = positionRef.current
    const landed = LANDED_PX * unitsPerPixel()
    let previousTime = startedAt
    let shownAt = startedAt
    const step = (time: number) => {
      // What a frame draws is seen when the next one starts, so each frame
      // draws the film where it must be by then; the film never steps back
      // when a short frame follows a long one.
      shownAt = Math.max(shownAt, 2 * time - previousTime)
      previousTime = time
      const progress = Math.min(1, (shownAt - startedAt) / SNAP_MS)
      const remaining = (from - target) * (1 - progress) ** 3
      if (Math.abs(remaining) < landed) {
        place(target)
        return
      }
      place(target + remaining)
      frameRef.current = requestAnimationFrame(step)
    }
    frameRef.current = requestAnimationFrame(step)
  }

  useLayoutEffect(() => {
    const placeAgain = () => place(positionRef.current)
    placeAgain()
    const rail = railRef.current
    const leaf = leafRef.current
    // jsdom has no ResizeObserver.
    if (typeof ResizeObserver !== 'function' || !rail || !leaf) return stop
    const observer = new ResizeObserver(placeAgain)
    observer.observe(rail)
    // Its hint and the webfonts change its width, and with it the tab's place.
    observer.observe(leaf)
    return () => {
      stop()
      observer.disconnect()
    }
    // Everything above works on refs alone, so the first render's copy holds.
  }, [])

  const motion: FilmMotion = {
    position: () => positionRef.current,
    unitsPerPixel,
    place,
    stop,
    slideTo,
  }
  return {
    railRef,
    leafRef,
    tabRef,
    clipRef,
    openRef,
    edgeRef,
    edgeHitRef,
    motion,
  }
}

interface Drag {
  handle: Element
  pointerId: number
  startX: number
  from: number
  unitsPerPixel: number
  moved: boolean
}

interface FilmHandleProps {
  onPointerDown: (event: PointerEvent<Element>) => void
  onPointerMove: (event: PointerEvent<Element>) => void
  onPointerUp: (event: PointerEvent<Element>) => void
  onPointerCancel: (event: PointerEvent<Element>) => void
  onLostPointerCapture: (event: PointerEvent<Element>) => void
  onClick: (event: MouseEvent) => void
}

/** Press or drag, the same on the tab and on the film's edge. */
function useFilmHandle(
  film: FilmMotion,
  covered: boolean,
  show: (view: DrawingView, press: SyntheticEvent) => void,
): FilmHandleProps {
  const dragRef = useRef<Drag | null>(null)
  const swallowClickRef = useRef(false)

  const flip = (press: SyntheticEvent) =>
    show(covered ? 'problem' : 'fixed', press)

  // A drag whose handle has left the page is over: the edge goes once the film
  // covers, and the browser tells the document of that lost capture, not it.
  const activeDrag = () =>
    dragRef.current?.handle.isConnected ? dragRef.current : null

  // The tab and the edge share one film, so one pointer at a time drags it: a
  // second one would take over and leave the first handle dragging.
  const isOtherPointer = (pointerId: number) => {
    const drag = activeDrag()
    return drag !== null && drag.pointerId !== pointerId
  }

  /** Ends the pointer's drag; null when it had none. */
  const endDrag = (event: PointerEvent<Element>): Drag | null => {
    const drag = activeDrag()
    if (drag?.pointerId !== event.pointerId) return null
    dragRef.current = null
    event.currentTarget.removeAttribute('data-dragging')
    return drag
  }

  // Also after a press that did not move: it may have caught a snap halfway.
  const settle = (event: PointerEvent<Element>) =>
    film.slideTo(restingX(covered), event.timeStamp)

  const abandon = (event: PointerEvent<Element>) => {
    if (endDrag(event)) settle(event)
  }

  return {
    onPointerDown: (event) => {
      if (event.button !== 0 || isOtherPointer(event.pointerId)) return
      swallowClickRef.current = false
      film.stop()
      dragRef.current = {
        handle: event.currentTarget,
        pointerId: event.pointerId,
        startX: event.clientX,
        from: film.position(),
        unitsPerPixel: film.unitsPerPixel(),
        moved: false,
      }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove: (event) => {
      const drag = activeDrag()
      if (drag?.pointerId !== event.pointerId) return
      const distance = event.clientX - drag.startX
      if (!drag.moved && Math.abs(distance) < DRAG_THRESHOLD_PX) return
      drag.moved = true
      event.currentTarget.setAttribute('data-dragging', '')
      const x = drag.from + distance * drag.unitsPerPixel
      film.place(Math.min(PARKED_X, Math.max(COVERED_X, x)))
    },
    onPointerUp: (event) => {
      const drag = endDrag(event)
      if (!drag) return
      swallowClickRef.current = drag.moved
      const travel = Math.abs(film.position() - restingX(covered)) / PARKED_X
      if (drag.moved && travel > FLIP_SHARE) flip(event)
      else settle(event)
    },
    // The browser took the pointer, to pan the page: no release, no flip.
    onPointerCancel: abandon,
    // Without this a release that never arrives would keep the drag, and every
    // other pointer out, for good. A normal release has ended it by now.
    onLostPointerCapture: abandon,
    onClick: (event) => {
      // A pointer's click follows its release, so one during a drag is another
      // pointer's.
      if (event.detail > 0 && activeDrag()) return
      const endsDrag = swallowClickRef.current
      swallowClickRef.current = false
      // Enter, Space and assistive technology click with detail 0. Such a
      // press is never the tail of a drag, even one that got no click.
      if (endsDrag && event.detail > 0) return
      flip(event)
    },
  }
}

/** One end of the rail's accessible name, saying whether its view shows. */
function endLabel({ name, action }: FilmEndCopy, shown: boolean): string {
  return shown ? `${name}, ${tracingFilm.shownNow}` : `${name}: ${action}`
}

function EndText({ copy, shown }: { copy: FilmEndCopy; shown: boolean }) {
  return (
    <span className="wz-film-text">
      <span className="wz-film-name">{copy.name}</span>
      <span className="wz-film-hint" aria-hidden="true">
        {shown ? tracingFilm.shownNow : copy.hint}
      </span>
    </span>
  )
}

/** The two layers of artwork: the problem, and over it the fixed film. */
function FilmLayers({
  artwork,
  covered,
  handle,
  clipRef,
  openRef,
  edgeRef,
  edgeHitRef,
}: {
  artwork: ReactNode
  /** While the film covers, only its tab takes the pointer. */
  covered: boolean
  handle: FilmHandleProps
  clipRef: Ref<SVGRectElement>
  openRef: Ref<SVGRectElement>
  edgeRef: Ref<SVGGElement>
  edgeHitRef: Ref<SVGRectElement>
}) {
  return (
    <>
      <defs>
        <clipPath id={FILM_CLIP_ID}>
          <rect
            ref={clipRef}
            x={PARKED_X}
            y={-CLIP_BLEED}
            width={VIEW_WIDTH + 2 * CLIP_BLEED}
            height={VIEW_HEIGHT + 2 * CLIP_BLEED}
          />
        </clipPath>
        <clipPath id={OPEN_CLIP_ID}>
          <rect
            ref={openRef}
            x={-VIEW_WIDTH}
            y={-CLIP_BLEED}
            width={VIEW_WIDTH + PARKED_X}
            height={VIEW_HEIGHT + 2 * CLIP_BLEED}
          />
        </clipPath>
      </defs>
      <g data-state="problem">{artwork}</g>
      <g clipPath={`url(#${FILM_CLIP_ID})`}>
        <rect
          className="wz-film-paper"
          width={VIEW_WIDTH}
          height={VIEW_HEIGHT}
        />
        <g data-state="fixed">{artwork}</g>
      </g>
      <g
        ref={edgeRef}
        className="wz-film-edge-group"
        transform={`translate(${PARKED_X} 0)`}
        aria-hidden="true"
      >
        <line className="wz-film-edge" y2={VIEW_HEIGHT} />
        {!covered && (
          <rect
            ref={edgeHitRef}
            className="wz-film-edge-hit"
            width={PARKED_SLIVER}
            height={VIEW_HEIGHT}
            {...handle}
          />
        )}
      </g>
    </>
  )
}

/**
 * The explorer's drawing under its tracing film (spec S3): the problem below,
 * the fixed drawing on a film the visitor pulls across by its tab or edge,
 * presses, or moves with the arrow keys. It opens on the problem; the sheet
 * mounts a new one for every trade.
 */
export function TracingFilm({
  TradeDrawing,
  ...parts
}: { TradeDrawing: TradeDrawingComponent } & Omit<DrawingPartProps, 'film'>) {
  // Null until the visitor first moves the film: nothing to announce yet.
  const [shownView, setShownView] = useState<DrawingView | null>(null)
  const { railRef, leafRef, tabRef, motion, ...layerRefs } = useFilmPosition()
  const covered = shownView === 'fixed'

  const show = (view: DrawingView, press: SyntheticEvent) => {
    // The tab's place depends on the left end, whose hint changes with the
    // view, so the new view must be in the page before the film moves.
    flushSync(() => setShownView(view))
    motion.slideTo(restingX(view === 'fixed'), press.timeStamp)
  }
  const handle = useFilmHandle(motion, covered, show)

  const uncover = (event: MouseEvent) => {
    if (covered) show('problem', event)
  }
  const slideOnArrow = (event: KeyboardEvent) => {
    // With a modifier the arrows are the browser's: Alt+Left goes back.
    if (event.altKey || event.ctrlKey || event.metaKey) return
    const covers = event.key === 'ArrowLeft' && !covered
    const uncovers = event.key === 'ArrowRight' && covered
    if (!covers && !uncovers) return
    event.preventDefault()
    show(covers ? 'fixed' : 'problem', event)
  }

  const rail = (
    <>
      <div className="wz-film-rail" ref={railRef}>
        <button
          type="button"
          ref={leafRef}
          className="wz-film-leaf"
          aria-pressed={!covered}
          aria-label={endLabel(tracingFilm.problem, !covered)}
          onClick={uncover}
          onKeyDown={slideOnArrow}
        >
          <EndText copy={tracingFilm.problem} shown={!covered} />
        </button>
        <button
          type="button"
          ref={tabRef}
          className="wz-film-tab"
          aria-pressed={covered}
          aria-label={endLabel(tracingFilm.fixed, covered)}
          onKeyDown={slideOnArrow}
          {...handle}
        >
          <span className="wz-film-grip" aria-hidden="true" />
          <EndText copy={tracingFilm.fixed} shown={covered} />
        </button>
      </div>
      <p className="wz-film-status" role="status">
        {shownView && tracingFilm[shownView].spoken}
      </p>
    </>
  )

  return (
    <TradeDrawing
      view={covered ? 'fixed' : 'problem'}
      {...parts}
      film={{
        rail,
        layers: (artwork) => (
          <FilmLayers
            artwork={artwork}
            covered={covered}
            handle={handle}
            {...layerRefs}
          />
        ),
      }}
    />
  )
}
