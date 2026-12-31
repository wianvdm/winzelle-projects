import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  type TouchEvent,
} from 'react'

import {
  contactFacts,
  getWorkPhoto,
  ourWork,
  photoCaption,
  photoImageUrls,
  photoSourceSets,
  whatsappLabels,
  type WorkPhoto,
} from '../../content/next/index.ts'
import { usePickState } from '../pick-state.tsx'
import { buildWhatsAppLink, photoMessage, withSuburb } from '../whatsapp.ts'
import './work.css'

/** Prints inside an element with this attribute page through together. */
const PHOTO_SET_ATTRIBUTE = 'data-wz-set'
const OPENER_SELECTOR = '.wz-print-open'
const LIGHTBOX_ID = 'wz-lightbox'
const SWIPE_MIN_PX = 40

type OpenPhoto = (opener: HTMLButtonElement) => void

interface LightboxView {
  photos: WorkPhoto[]
  index: number
}

const LightboxContext = createContext<OpenPhoto | null>(null)

function useOpenPhoto(): OpenPhoto {
  const openPhoto = useContext(LightboxContext)
  if (!openPhoto) {
    throw new Error('useOpenPhoto must be used inside LightboxProvider')
  }
  return openPhoto
}

/** The opener's set: the prints beside it that are showing, in page order. */
function openersBeside(opener: HTMLButtonElement): HTMLButtonElement[] {
  const set = opener.closest(`[${PHOTO_SET_ATTRIBUTE}]`)
  if (!set) return [opener]
  return [...set.querySelectorAll<HTMLButtonElement>(OPENER_SELECTOR)].filter(
    (candidate) => !candidate.closest('[hidden]'),
  )
}

interface PaperTabProps {
  className: string
  label: string
  ariaLabel?: string
  hidden?: boolean
  onClick: () => void
  ref?: RefObject<HTMLButtonElement | null>
}

/** A punched paper tab on a navy edge. */
function PaperTab({
  className,
  label,
  ariaLabel,
  hidden,
  onClick,
  ref,
}: PaperTabProps) {
  return (
    <button
      ref={ref}
      type="button"
      className={`wz-lb-tab ${className}`}
      aria-label={ariaLabel}
      hidden={hidden}
      onClick={onClick}
    >
      <span className="wz-lb-tab-shape" aria-hidden="true" />
      <span className="wz-lb-tab-hole" aria-hidden="true" />
      <span className="wz-lb-tab-label">{label}</span>
    </button>
  )
}

/**
 * Pages on a sideways swipe with a finger or a pen. A mouse drag selects the
 * caption instead, and a second finger means a pinch.
 */
function useSwipe(onStep: (step: number) => void) {
  const start = useRef<{ x: number; y: number } | null>(null)

  const cancel = () => {
    start.current = null
  }
  const press = (event: PointerEvent) => {
    if (event.pointerType === 'mouse' || !event.isPrimary) return cancel()
    start.current = { x: event.clientX, y: event.clientY }
  }
  const release = (event: PointerEvent) => {
    const from = start.current
    cancel()
    if (!from) return
    const across = event.clientX - from.x
    const down = event.clientY - from.y
    if (Math.abs(across) < SWIPE_MIN_PX) return
    if (Math.abs(across) < Math.abs(down)) return
    onStep(across < 0 ? 1 : -1)
  }

  return {
    onPointerDown: press,
    onPointerUp: release,
    onPointerCancel: cancel,
  }
}

interface LightboxDialogProps {
  view: LightboxView | null
  dialogRef: RefObject<HTMLDialogElement | null>
  closeRef: RefObject<HTMLButtonElement | null>
  onStep: (step: number) => void
  onClosed: () => void
}

/**
 * The photo lightbox (spec S4): a native modal dialog, so Esc, the focus
 * trap and the inert page come from the browser. The dialog is the wash.
 */
function LightboxDialog({
  view,
  dialogRef,
  closeRef,
  onStep,
  onClosed,
}: LightboxDialogProps) {
  const { suburb } = usePickState()
  const washPress = useRef<{ x: number; y: number } | null>(null)
  const paging = !!view && view.photos.length > 1
  const swipe = useSwipe((step) => {
    if (paging) onStep(step)
  })

  const close = () => dialogRef.current?.close()

  const pageWithArrows = (event: KeyboardEvent<HTMLDialogElement>) => {
    if (!paging) return
    if (event.key === 'ArrowLeft') {
      event.preventDefault()
      onStep(-1)
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault()
      onStep(1)
    }
  }

  const notePress = (event: PointerEvent<HTMLDialogElement>) => {
    const onWash = event.target === event.currentTarget
    washPress.current = onWash ? { x: event.clientX, y: event.clientY } : null
  }

  // Chrome can send no click for a tap that follows a swipe, so a finger, or a
  // pen on Android, closes on touchend. Cancelling it keeps the tap's click
  // off the page under the closed dialog. After a scroll it cannot be
  // cancelled, and trying logs an error.
  const closeFromTap = (event: TouchEvent<HTMLDialogElement>) => {
    const from = washPress.current
    if (!from || event.target !== event.currentTarget) return
    if (!event.cancelable) return
    event.preventDefault()
    const lift = event.changedTouches[0]
    const moved = Math.hypot(lift.clientX - from.x, lift.clientY - from.y)
    if (moved < SWIPE_MIN_PX) close()
  }

  // A text selection dragged off the print ends on the wash and sends its
  // click to the dialog, so the press has to have started there too.
  const closeFromWash = (event: MouseEvent<HTMLDialogElement>) => {
    if (event.target !== event.currentTarget) return
    if (washPress.current) close()
  }

  const photo = view ? view.photos[view.index] : null
  const caption = photo ? photoCaption(photo) : ''
  const urls = photo ? photoImageUrls(photo) : null

  return (
    <dialog
      ref={dialogRef}
      className="wz-lightbox"
      id={LIGHTBOX_ID}
      aria-label="Photo"
      onKeyDown={pageWithArrows}
      onPointerDown={notePress}
      onTouchEnd={closeFromTap}
      onClick={closeFromWash}
      onClose={onClosed}
    >
      <div className="wz-lb-sheet">
        <div className="wz-lb-bar">
          <PaperTab
            ref={closeRef}
            className="wz-lb-close"
            label="Close"
            onClick={close}
          />
        </div>
        <div className="wz-lb-viewer">
          <div className="wz-lb-deck">
            <PaperTab
              className="wz-lb-prev"
              label="‹ Prev"
              ariaLabel="Previous photo"
              hidden={!paging}
              onClick={() => onStep(-1)}
            />
            <div
              className={`wz-pin wz-pin-print wz-lb-print${photo ? ` wz-work-${photo.id}` : ''}`}
              {...swipe}
            >
              <div className="wz-lb-photo">
                {photo && urls && (
                  <picture>
                    <source type="image/avif" srcSet={urls.avif} />
                    <img
                      src={urls.webp}
                      alt={photo.alt}
                      width={photo.width}
                      height={photo.height}
                    />
                  </picture>
                )}
              </div>
              <div className="wz-lb-caption">
                <span className="wz-voice wz-lb-caption-text">{caption}</span>
                <a
                  className="wz-whatsapp"
                  href={buildWhatsAppLink(
                    withSuburb(photoMessage(caption), suburb),
                  )}
                  target="_blank"
                  rel="noopener"
                >
                  {whatsappLabels.general}
                </a>
                <a
                  className="wz-fb-link"
                  href={contactFacts.facebookUrl}
                  target="_blank"
                  rel="noopener"
                >
                  {ourWork.lightboxFacebookLabel}
                </a>
              </div>
            </div>
            <PaperTab
              className="wz-lb-tab-right wz-lb-next"
              label="Next ›"
              ariaLabel="Next photo"
              hidden={!paging}
              onClick={() => onStep(1)}
            />
          </div>
          <p className="wz-lb-count wz-voice">
            {paging && view ? `${view.index + 1} of ${view.photos.length}` : ''}
          </p>
        </div>
      </div>
    </dialog>
  )
}

/** Holds the one lightbox every print on the page opens. */
export function LightboxProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<LightboxView | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)
  const openerRef = useRef<HTMLButtonElement | null>(null)

  const openPhoto = useCallback((opener: HTMLButtonElement) => {
    const openers = openersBeside(opener)
    openerRef.current = opener
    setView({
      photos: openers.map((each) => getWorkPhoto(each.dataset.photoId ?? '')),
      index: openers.indexOf(opener),
    })
    dialogRef.current?.showModal()
    closeRef.current?.focus({ preventScroll: true })
  }, [])

  const step = useCallback((by: number) => {
    setView((current) => {
      if (!current) return current
      const count = current.photos.length
      return { ...current, index: (current.index + by + count) % count }
    })
  }, [])

  const returnFocus = useCallback(() => {
    openerRef.current?.focus({ preventScroll: true })
  }, [])

  return (
    <LightboxContext.Provider value={openPhoto}>
      {children}
      <LightboxDialog
        view={view}
        dialogRef={dialogRef}
        closeRef={closeRef}
        onStep={step}
        onClosed={returnFocus}
      />
    </LightboxContext.Provider>
  )
}

interface PhotoPrintProps {
  photo: WorkPhoto
  className: string
  sizes: string
  loading?: 'lazy' | 'eager'
  hidden?: boolean
  /** Laid over the photo, beside its opener in the same frame. */
  overlay?: ReactNode
  /** Stands between the photo and the caption. */
  children?: ReactNode
}

/** A pinned photo print whose photo opens the lightbox. */
export function PhotoPrint({
  photo,
  className,
  sizes,
  loading,
  hidden,
  overlay,
  children,
}: PhotoPrintProps) {
  const openPhoto = useOpenPhoto()
  const urls = photoImageUrls(photo)
  const sourceSets = photoSourceSets(photo)
  const caption = photoCaption(photo)
  const opener = (
    <button
      type="button"
      className="wz-print-open"
      data-photo-id={photo.id}
      aria-label={`Open photo: ${caption}`}
      onClick={(event) => openPhoto(event.currentTarget)}
    >
      <span className="wz-photo">
        <picture>
          <source type="image/avif" srcSet={sourceSets.avif} sizes={sizes} />
          <img
            src={urls.webp}
            srcSet={sourceSets.webp}
            sizes={sizes}
            alt={photo.alt}
            width={photo.width}
            height={photo.height}
            loading={loading}
            decoding="async"
          />
        </picture>
      </span>
    </button>
  )
  return (
    <figure className={className} hidden={hidden}>
      {overlay ? (
        <div className="wz-print-frame">
          {opener}
          {overlay}
        </div>
      ) : (
        opener
      )}
      {children}
      <figcaption className="wz-voice">{caption}</figcaption>
    </figure>
  )
}
