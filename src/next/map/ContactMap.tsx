import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent,
} from 'react'
import { flushSync } from 'react-dom'

import { contactFacts } from '../../content/next/index.ts'
import {
  BUSINESS,
  mapCopy,
  mapLead,
  mapStatus,
  mapSuburbs,
  moreSuburbsLabel,
  type MapSelection,
  type MapSuburb,
} from '../../content/next/map-copy.ts'
import { watchMedia } from '../drawings/primitives.tsx'
import { matchesMedia, ONE_COLUMN_QUERY } from '../sections/ExplorerSheet.tsx'
import type { BayMap } from './loadMap.ts'

const NOTE_ID = 'wz-map-note'
const FAILED_NOTE_ID = 'wz-map-failed'
const KEY_LIST_ID = 'wz-key-list'
const TOUCH_FIRST_QUERY = '(pointer: coarse)'
/** Room the sticky bar takes: the map never starts above this. */
const BAR_CLEARANCE_PX = 86
/** The key shows this many rows of tags until its button is pressed. */
const KEY_ROWS = 2
// Tags of one row can differ by a rounded pixel.
const ROW_TOLERANCE_PX = 1

function subscribeToColumns(notify: () => void) {
  return watchMedia(ONE_COLUMN_QUERY, notify)
}

function useOneColumn(): boolean {
  return useSyncExternalStore(
    subscribeToColumns,
    () => matchesMedia(ONE_COLUMN_QUERY),
    // A server render has no window to measure; the computer layout stands.
    () => false,
  )
}

/* ---- The suburb key ---- */

interface KeyFit {
  toggle(): void
  stop(): void
}

/** The top of each row in layout px, which the print's tilt never skews. */
function rowTops(tags: HTMLElement[]): number[] {
  const tops: number[] = []
  for (const { offsetTop } of tags) {
    const lastTop = tops[tops.length - 1] ?? -Infinity
    if (offsetTop > lastTop + ROW_TOLERANCE_PX) tops.push(offsetTop)
  }
  return tops
}

/** Shows the tags up to the one at `last` and hides the rest. */
function showTagsUpTo(tags: HTMLElement[], last: number) {
  tags.forEach((tag, index) => {
    tag.hidden = index > last
  })
}

/**
 * Hides tags from the end of the row at `rowTop` until `more` fits in it,
 * and returns the index of the last tag still shown.
 */
function makeRoomFor(more: HTMLElement, tags: HTMLElement[], rowTop: number) {
  const rowEnd = rowTop + ROW_TOLERANCE_PX
  let last = tags.filter((tag) => tag.offsetTop <= rowEnd).length - 1
  showTagsUpTo(tags, last)
  while (last > 0 && more.offsetTop > rowEnd) {
    last -= 1
    showTagsUpTo(tags, last)
  }
  return last
}

/**
 * Keeps the key to two rows, with a button at the end of the second one that
 * shows the rest. It works on the rendered tags, because how many fit depends
 * on the width and the fonts. React leaves alone what this writes: `hidden` on
 * the tags, and the button's text and state.
 */
function fitKey(list: HTMLElement, more: HTMLButtonElement): KeyFit {
  const run = list.parentElement!
  let open = false
  let lastShown: number | null = null
  let fittedWidth = 0

  const readTags = () => [...list.children] as HTMLElement[]
  const focusTag = (tag: HTMLElement) =>
    tag.querySelector('button')?.focus({ preventScroll: true })

  function showRows(tags: HTMLElement[], shutAt: number) {
    showTagsUpTo(tags, open ? tags.length : shutAt)
    more.setAttribute('aria-expanded', String(open))
    more.textContent = open
      ? mapCopy.keyFewerLabel
      : moreSuburbsLabel(tags.length)
  }

  function measure(tags: HTMLElement[]) {
    // Every tag shows while the rows are counted. A key that fits has no
    // button, so no open or shut state either.
    more.hidden = true
    more.removeAttribute('aria-expanded')
    showTagsUpTo(tags, tags.length)
    lastShown = null
    const tops = rowTops(tags)
    if (tops.length <= KEY_ROWS) {
      open = false
      return
    }
    // Placed with the label it has when shut, so opening never moves the cut.
    more.hidden = false
    more.textContent = moreSuburbsLabel(tags.length)
    lastShown = makeRoomFor(more, tags, tops[KEY_ROWS - 1])
    showRows(tags, lastShown)
  }

  /** Focus never falls to the page when the element that had it is hidden. */
  function keepFocus(focused: HTMLElement, tags: HTMLElement[]) {
    if (!focused.closest('[hidden]')) {
      focused.focus({ preventScroll: true })
      return
    }
    if (more.hidden) focusTag(tags[tags.length - 1])
    else more.focus({ preventScroll: true })
  }

  function fit() {
    if (!run.clientWidth) return
    fittedWidth = run.clientWidth
    const active = document.activeElement
    const focused = run.contains(active) ? (active as HTMLElement) : null
    const tags = readTags()
    measure(tags)
    if (focused) keepFocus(focused, tags)
  }

  function toggle() {
    if (lastShown === null) return
    open = !open
    const tags = readTags()
    showRows(tags, lastShown)
    if (open) tags[lastShown + 1].querySelector('button')?.focus()
    else more.focus()
  }

  fit()
  const observer =
    typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => {
          if (run.clientWidth !== fittedWidth) fit()
        })
      : null
  observer?.observe(run)
  // The tags change width when a font they use finishes loading.
  document.fonts?.addEventListener('loadingdone', fit)

  return {
    toggle,
    stop() {
      observer?.disconnect()
      document.fonts?.removeEventListener('loadingdone', fit)
    },
  }
}

interface SuburbKeyProps {
  suburbs: MapSuburb[]
  selection: MapSelection
  onPressSuburb: (name: string) => void
  onPressBusiness: () => void
}

/** The keyboard way into the map: every suburb, then the business. */
function SuburbKey({
  suburbs,
  selection,
  onPressSuburb,
  onPressBusiness,
}: SuburbKeyProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const moreRef = useRef<HTMLButtonElement>(null)
  const fitRef = useRef<KeyFit>(null)

  useLayoutEffect(() => {
    const fit = fitKey(listRef.current!, moreRef.current!)
    fitRef.current = fit
    return () => fit.stop()
  }, [suburbs])

  return (
    <div className="wz-map-key">
      <div className="wz-key-run">
        {/* An explicit role: some screen readers drop the list from a list
            laid out as contents. */}
        <ul
          className="wz-key-list"
          id={KEY_LIST_ID}
          ref={listRef}
          role="list"
          aria-label={mapCopy.keyListLabel}
        >
          {suburbs.map(({ name, photos, approximate }) => (
            <li key={name}>
              <button
                type="button"
                className="wz-key-tag"
                aria-pressed={selection === name}
                onClick={() => onPressSuburb(name)}
              >
                {`${name} `}
                <span className="wz-key-count">
                  {photos.length}
                  <span className="wz-key-unit">
                    {photos.length === 1
                      ? mapCopy.countUnitOne
                      : mapCopy.countUnitMany}
                  </span>
                  {approximate && mapCopy.aboutSuffix}
                </span>
              </button>
            </li>
          ))}
        </ul>
        {/* fitKey shows and words this button. */}
        <button
          type="button"
          className="wz-key-more"
          ref={moreRef}
          aria-controls={KEY_LIST_ID}
          hidden
          onClick={() => fitRef.current?.toggle()}
        />
      </div>
      <p className="wz-key-home">
        <button
          type="button"
          className="wz-key-business"
          aria-pressed={selection === BUSINESS}
          onClick={onPressBusiness}
        >
          <span>
            <span className="wz-key-business-name">{mapCopy.businessName}</span>
            {`, ${mapCopy.businessPlace}`}
          </span>
        </button>
      </p>
    </div>
  )
}

/* ---- The print ---- */

/** 'starting': "Show the map" was pressed before the map was there. */
type MapPhase = 'resting' | 'starting' | 'live' | 'failed'

function findIn(root: HTMLElement | null, selector: string) {
  return root?.querySelector<HTMLElement>(selector) ?? null
}

function findDirections(bay: HTMLElement | null) {
  return findIn(bay, '.wz-map-business-links a')
}

/** An instant jump: the flight is the press's one move. */
function keepMapClearOfBar(bay: HTMLElement) {
  const overlap = BAR_CLEARANCE_PX - bay.getBoundingClientRect().top
  if (overlap > 0) window.scrollBy({ top: -overlap, behavior: 'instant' })
}

interface ContactMapProps {
  suburbs?: MapSuburb[]
}

/**
 * The map print (spec S6, #144): a drawn overview of the Bay with the suburbs
 * the photos come from. Nothing reaches OpenStreetMap until the visitor
 * presses "Show the map"; the tiles then go under the same overlays.
 */
export function ContactMap({ suburbs = mapSuburbs }: ContactMapProps) {
  const phone = useOneColumn()
  const [selection, setSelection] = useState<MapSelection>(null)
  const [phase, setPhase] = useState<MapPhase>('resting')
  const [attempt, setAttempt] = useState(0)
  const printRef = useRef<HTMLElement>(null)
  const bayRef = useRef<HTMLDivElement>(null)
  const showRef = useRef<HTMLButtonElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  const mapRef = useRef<BayMap | null>(null)
  // What the map's late callbacks read: they outlive the render that made them.
  const latestRef = useRef<{ selection: MapSelection; phase: MapPhase }>({
    selection: null,
    phase: 'resting',
  })
  const loadFailedRef = useRef(false)
  /** Where focus goes once the map is there (again). */
  const owedFocusRef = useRef<'map' | 'note' | null>(null)

  // At once, so what the map measures and what takes focus is on the page.
  function changePhase(next: MapPhase) {
    latestRef.current.phase = next
    flushSync(() => setPhase(next))
  }

  function select(next: MapSelection) {
    latestRef.current.selection = next
    owedFocusRef.current = null
    flushSync(() => setSelection(next))
    mapRef.current?.show(next)
  }

  /** A press on the key or the map: what it shows has to be in sight. */
  function showInSight(next: MapSelection) {
    select(next)
    keepMapClearOfBar(bayRef.current!)
  }

  /** False once the visitor has moved on, to the form for example. */
  function focusIsFree() {
    const active = document.activeElement
    return active === document.body || !!printRef.current?.contains(active)
  }

  function fail(error: unknown) {
    console.error(error)
    changePhase('failed')
    const active = document.activeElement
    if (active !== document.body && active !== bayRef.current) return
    showRef.current?.focus({ preventScroll: true })
  }

  async function layTiles(map: BayMap) {
    try {
      await map.goLive()
    } catch (error) {
      if (mapRef.current === map) fail(error)
    }
  }

  function openMap(map: BayMap) {
    const takesFocus = focusIsFree()
    // Before the focus: Leaflet's arrow keys start at a focus event it hears.
    void layTiles(map)
    changePhase('live')
    if (!takesFocus || !bayRef.current) return
    bayRef.current.focus({ preventScroll: true })
    keepMapClearOfBar(bayRef.current)
  }

  function payOwedFocus() {
    const owed = owedFocusRef.current
    owedFocusRef.current = null
    if (!owed || !focusIsFree()) return
    const target =
      owed === 'note' ? findDirections(bayRef.current) : bayRef.current
    target?.focus({ preventScroll: true })
  }

  /** Puts a new map where the visitor was: after loading, or at a new width. */
  function resume(map: BayMap) {
    map.show(latestRef.current.selection, { animate: false })
    if (latestRef.current.phase === 'live') void layTiles(map)
    payOwedFocus()
    if (latestRef.current.phase === 'starting') openMap(map)
  }

  function failLoading(error: unknown) {
    loadFailedRef.current = true
    const { phase: current } = latestRef.current
    if (current === 'starting' || current === 'live') {
      fail(error)
      return
    }
    // Nobody asked for the full map yet, so the note comes without the focus.
    console.error(error)
    changePhase('failed')
  }

  /** A new width loaded the chunk that had failed: the note is out of date. */
  function clearFailedNote() {
    if (latestRef.current.phase === 'failed') changePhase('resting')
  }

  function rememberFocus(bay: HTMLElement) {
    const active = document.activeElement
    if (!(active instanceof HTMLElement) || !bay.contains(active)) return
    owedFocusRef.current = active.closest('.wz-map-business') ? 'note' : 'map'
    // So that the next map hears the focus come back.
    active.blur()
  }

  useEffect(() => {
    const bay = bayRef.current!
    let cancelled = false
    let map: BayMap | null = null
    const failedBefore = loadFailedRef.current
    loadFailedRef.current = false

    async function start() {
      try {
        const { createBayMap } = await import('./loadMap.ts')
        if (cancelled) return
        map = createBayMap(bay, {
          phone,
          touchFirst: matchesMedia(TOUCH_FIRST_QUERY),
          suburbs,
          backButton: backRef.current!,
          onSelect: showInSight,
        })
        mapRef.current = map
        if (failedBefore) clearFailedNote()
        resume(map)
      } catch (error) {
        if (!cancelled) failLoading(error)
      }
    }

    void start()
    return () => {
      cancelled = true
      if (!map) return
      rememberFocus(bay)
      mapRef.current = null
      map.remove()
    }
  }, [phone, suburbs, attempt])

  function showMap() {
    if (mapRef.current) {
      openMap(mapRef.current)
      return
    }
    changePhase('starting')
    if (loadFailedRef.current) setAttempt((count) => count + 1)
  }

  function pressSuburb(name: string) {
    showInSight(selection === name ? null : name)
  }

  function pressBusiness() {
    const opening = selection !== BUSINESS
    showInSight(opening ? BUSINESS : null)
    if (!opening) return
    owedFocusRef.current = 'note'
    if (mapRef.current) payOwedFocus()
  }

  function backToBay() {
    const entry = findIn(printRef.current, '.wz-map-key [aria-pressed="true"]')
    select(null)
    const target = entry?.closest('[hidden]')
      ? findIn(printRef.current, '.wz-key-more')
      : entry
    target?.focus()
  }

  function leaveOnEscape(event: KeyboardEvent) {
    if (event.key === 'Escape' && selection) backToBay()
  }

  const live = phase === 'live'
  const failed = phase === 'failed'
  const status = mapStatus(selection, { suburbs, phone })
  const regionProps = live
    ? {
        role: 'region',
        'aria-label': phone ? mapCopy.regionLabelPhone : mapCopy.regionLabel,
      }
    : {}

  return (
    <figure
      className="wz-map-print wz-pin wz-pin-print"
      ref={printRef}
      onKeyDown={leaveOnEscape}
    >
      <div className="wz-map-head">
        <h3 className="wz-map-title">{mapCopy.title}</h3>
        <p className="wz-map-lead">{mapLead(suburbs)}</p>
      </div>
      <div className="wz-map-frame">
        <div
          className="wz-map-bay"
          ref={bayRef}
          tabIndex={live ? 0 : -1}
          {...regionProps}
        />
      </div>
      <div className="wz-map-show">
        {!live && (
          <button
            type="button"
            className="wz-map-open"
            ref={showRef}
            onClick={showMap}
            aria-describedby={failed ? `${FAILED_NOTE_ID} ${NOTE_ID}` : NOTE_ID}
          >
            {mapCopy.showLabel}
          </button>
        )}
        <button
          type="button"
          className="wz-map-back"
          ref={backRef}
          hidden={selection === null}
          onClick={backToBay}
        >
          {mapCopy.backLabel}
        </button>
        {failed && (
          <p className="wz-map-failed" id={FAILED_NOTE_ID} role="alert">
            {mapCopy.failedBefore}
            <a href={contactFacts.directionsUrl} target="_blank" rel="noopener">
              {mapCopy.failedLink}
            </a>
            {mapCopy.failedAfter}
          </p>
        )}
        <p
          className="wz-map-hint"
          id={NOTE_ID}
          data-live={live ? '' : undefined}
        >
          {live ? mapCopy.liveNote : mapCopy.showNote}
        </p>
      </div>
      <SuburbKey
        suburbs={suburbs}
        selection={selection}
        onPressSuburb={pressSuburb}
        onPressBusiness={pressBusiness}
      />
      <p className="wz-map-status" aria-live="polite">
        {status.name && (
          <span className="wz-map-status-name">{status.name}</span>
        )}
        {status.text}
      </p>
      <figcaption className="wz-map-caption">
        <a
          className="wz-voice"
          href={contactFacts.directionsUrl}
          target="_blank"
          rel="noopener"
        >
          {contactFacts.mapTag}
        </a>
        <span className="wz-map-osm-credit">
          {mapCopy.osmCreditLead}
          <a
            className="wz-voice"
            href={contactFacts.mapAttributionUrl}
            target="_blank"
            rel="noopener"
          >
            {contactFacts.mapAttribution}
          </a>
        </span>
        <span
          className="wz-map-edge-credit"
          hidden={!suburbs.some((suburb) => suburb.edgeArea)}
        >
          {mapCopy.edgeCredit}
        </span>
      </figcaption>
    </figure>
  )
}
