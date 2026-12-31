;(() => {
  const {
    isShown,
    selectorOf,
    parseColour,
    opacityChain,
    fixedContext,
    frame,
  } = window.__probe.shared
  const SECTIONS = '.wz-home > main > section'
  const PICTURES = 'img, video, canvas, iframe'
  // A pixel that changed by less did so by rounding, not by a mark.
  const MARK_LEVELS = 2
  const MEASURED = 'data-g18'
  const PIN_MIN_PX = 5
  const PIN_MAX_PX = 16
  const PIN_EDGE_PX = 3
  const PIN_SQUARE_PX = 0.5
  const ROUND_PERCENT = 50
  const PICTURE_URL = /url\("[^"]*"\)/g
  // Hidden rather than removed, so nothing on the board moves. Without
  // `filter: none` the paper grain's noise paints even while hidden. The board's
  // light goes too: it is fixed to the window and dithered.
  const BOARD_ALONE = `
    body *, body *::before, body *::after {
      visibility: hidden !important;
      filter: none !important;
      transition: none !important;
      animation: none !important;
    }
    body .wz-home, body ${SECTIONS} {
      visibility: visible !important;
    }
    body .wz-home {
      background-image: none !important;
    }
    body ${SECTIONS} {
      color: transparent !important;
      border-color: transparent !important;
      outline-color: transparent !important;
      box-shadow: none !important;
      text-shadow: none !important;
    }`
  const LAYERS = {
    marked: BOARD_ALONE,
    bare: `${BOARD_ALONE}
    body ${SECTIONS} {
      background: none !important;
    }`,
  }

  let injected = null
  let focused = null

  function putBack() {
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (sheet) => sheet !== injected,
    )
    injected = null
  }

  async function strip(layer) {
    // A hidden element loses the focus.
    focused ??= document.activeElement
    putBack()
    injected = new CSSStyleSheet()
    injected.replaceSync(LAYERS[layer])
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, injected]
    await frame()
  }

  async function restore(top) {
    putBack()
    focused?.focus({ preventScroll: true })
    focused = null
    window.scrollTo({ top, left: 0, behavior: 'instant' })
    await frame()
  }

  // ---------- what lies on the board ----------

  // The box of an element, rotation included, in page coordinates.
  function rectangleOf(element) {
    element.setAttribute(MEASURED, '')
    const selector = `[${MEASURED}]`
    const [{ a }] = window.__probe.overlap.measureRectangles([
      { a: selector, b: selector },
    ])
    element.removeAttribute(MEASURED)
    const corners = a.corners.map(({ x, y }) => ({
      x: x + scrollX,
      y: y + scrollY,
    }))
    return { width: a.width, height: a.height, corners }
  }

  // How far a sticky element, or one inside it, moves while the page scrolls.
  function travelOf(element) {
    const mover = fixedContext(element)
    if (!mover) return null
    const own = mover.getBoundingClientRect()
    const block = mover.parentElement.getBoundingClientRect()
    return { up: own.top - block.top, down: block.bottom - own.bottom }
  }

  function placeOf(element) {
    const inDialog = element.closest(':modal') !== null
    return {
      selector: selectorOf(element),
      inDialog,
      travel: inDialog ? null : travelOf(element),
    }
  }

  const isBoard = (element) =>
    element.matches(SECTIONS) || element.querySelector(SECTIONS) !== null

  // A bar fixed to the window slides over every mark of the page in turn, so no
  // place on the board could keep clear of it.
  function isBar(element) {
    const mover = fixedContext(element)
    return (
      mover !== null &&
      getComputedStyle(mover).position === 'fixed' &&
      !element.closest(':modal')
    )
  }

  // 'opaque' covers the board, 'seeThrough' only tints it; null paints nothing.
  function coverOf(element) {
    const style = getComputedStyle(element)
    const { a: alpha } = parseColour(style.backgroundColor)
    const isPicture = element.matches(PICTURES)
    if (!isPicture && !alpha && style.backgroundImage === 'none') return null
    const isSolid = isPicture || alpha === 1
    return isSolid && opacityChain(element) === 1 ? 'opaque' : 'seeThrough'
  }

  const coverage = (elements, cover) =>
    elements
      .filter((element) => coverOf(element) === cover)
      .map((element) => ({
        ...placeOf(element),
        corners: rectangleOf(element).corners,
      }))

  // ---------- pins ----------

  const px = (value) => parseFloat(value) || 0

  function isRound(style, size) {
    return [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ].every((radius) =>
      radius.endsWith('%')
        ? parseFloat(radius) >= ROUND_PERCENT
        : parseFloat(radius) >= size / 2,
    )
  }

  // A pin by its look, as G16 knows it, so that a later one cannot opt out.
  function hasPinLook(style) {
    if (['none', 'normal'].includes(style.content)) return false
    if (style.display === 'none' || style.position !== 'absolute') return false
    const [width, height] = [parseFloat(style.width), parseFloat(style.height)]
    return (
      width >= PIN_MIN_PX &&
      width <= PIN_MAX_PX &&
      Math.abs(width - height) <= PIN_SQUARE_PX &&
      isRound(style, width)
    )
  }

  function requireUnmoved(element, style) {
    const moves = ['transform', 'translate', 'rotate', 'scale']
    if (moves.some((property) => style[property] !== 'none'))
      throw new Error(
        `${selectorOf(element)}: a pin with a transform of its own is not supported`,
      )
  }

  function pinOf(element, pseudo) {
    const style = getComputedStyle(element, pseudo)
    if (!hasPinLook(style)) return null
    requireUnmoved(element, style)
    const host = getComputedStyle(element)
    const size = parseFloat(style.width)
    const x =
      px(host.borderLeftWidth) +
      px(style.left) +
      px(style.marginLeft) +
      size / 2
    const y =
      px(host.borderTopWidth) + px(style.top) + px(style.marginTop) + size / 2
    if (Math.abs(y) > PIN_EDGE_PX) return null
    const { width, height, corners } = rectangleOf(element)
    const [origin, across, , down] = corners
    const at = (axis) =>
      origin[axis] +
      ((across[axis] - origin[axis]) * x) / width +
      ((down[axis] - origin[axis]) * y) / height
    return {
      ...placeOf(element),
      corners: [{ x: at('x'), y: at('y') }],
      radius: size / 2,
    }
  }

  // ---------- the page before anything is hidden ----------

  // Null for a picture that does not load, which the verdict names.
  async function naturalSize(url) {
    const image = new Image()
    image.src = url.slice('url("'.length, -'")'.length)
    const loaded = await image.decode().then(
      () => true,
      () => false,
    )
    if (!loaded) return null
    return { width: image.naturalWidth, height: image.naturalHeight }
  }

  async function sectionOf(element) {
    const style = getComputedStyle(element)
    const bounds = element.getBoundingClientRect()
    const urls = style.backgroundImage.match(PICTURE_URL) ?? []
    const sizes = await Promise.all(
      urls.map(async (url) => [url, await naturalSize(url)]),
    )
    return {
      id: element.id,
      selector: selectorOf(element),
      shown: isShown(element),
      box: {
        left: bounds.left + scrollX,
        top: bounds.top + scrollY,
        width: bounds.width,
        height: bounds.height,
      },
      background: {
        image: style.backgroundImage,
        size: style.backgroundSize,
        x: style.backgroundPositionX,
        y: style.backgroundPositionY,
      },
      natural: Object.fromEntries(sizes),
    }
  }

  function countOf(id) {
    const found = [...document.querySelectorAll(`[id="${id}"]`)]
    return { total: found.length, shown: found.filter(isShown).length }
  }

  async function scene(ids) {
    await frame()
    await frame()
    const { clientWidth, scrollHeight } = document.documentElement
    const things = [...document.querySelectorAll('body *')].filter(
      (element) => isShown(element) && !isBar(element),
    )
    const onBoard = things.filter((element) => !isBoard(element))
    return {
      page: { width: clientWidth, height: scrollHeight },
      window: { top: scrollY, height: innerHeight },
      named: Object.fromEntries(ids.map((id) => [id, countOf(id)])),
      sections: await Promise.all(
        [...document.querySelectorAll(SECTIONS)].map(sectionOf),
      ),
      papers: coverage(onBoard, 'opaque'),
      seeThrough: coverage(onBoard, 'seeThrough'),
      pins: things
        .flatMap((element) =>
          ['::before', '::after'].map((pseudo) => pinOf(element, pseudo)),
        )
        .filter(Boolean),
    }
  }

  // ---------- pixels ----------

  async function decode(base64, { width, height }) {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: 'image/png' }),
      { colorSpaceConversion: 'none' },
    )
    if (bitmap.width !== width || bitmap.height !== height)
      throw new Error(
        `capture is ${bitmap.width}x${bitmap.height}, not ${width}x${height}`,
      )
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, width, height).data
  }

  function countDiffering(a, b) {
    const [left, right] = [a, b].map((data) => new Uint32Array(data.buffer))
    let count = 0
    for (let at = 0; at < left.length; at++) if (left[at] !== right[at]) count++
    return count
  }

  const isMark = (marked, bare, at) =>
    Math.abs(marked[at] - bare[at]) >= MARK_LEVELS ||
    Math.abs(marked[at + 1] - bare[at + 1]) >= MARK_LEVELS ||
    Math.abs(marked[at + 2] - bare[at + 2]) >= MARK_LEVELS

  // Changed pixels as rows [y, from, to), in page coordinates.
  function changedRuns(marked, bare, { top, width }) {
    const runs = []
    let run = null
    for (let index = 0; index < marked.length / 4; index++) {
      const x = index % width
      if (!x) run = null
      if (!isMark(marked, bare, index * 4)) {
        run = null
        continue
      }
      if (!run) {
        run = [top + Math.floor(index / width), x, x]
        runs.push(run)
      }
      run[2] = x + 1
    }
    return runs
  }

  async function read(shots, tile) {
    const [marked, bare, again] = await Promise.all(
      [shots.marked, shots.bare, shots.again].map((shot) => decode(shot, tile)),
    )
    const differing = countDiffering(marked, again)
    return {
      differing,
      runs: differing ? [] : changedRuns(marked, bare, tile),
    }
  }

  window.__probe.extend('g18', { scene, strip, restore, read })
})()
