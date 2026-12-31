;(() => {
  const { isShown, selectorOf, idOf, parseColour, contrast, hex, frame } =
    window.__probe.shared
  const PAPER_TOKENS = ['--color-wz-sheet', '--color-wz-print-paper']
  // The paper grain darkens a sheet by up to 6 levels; further off, something
  // else is at that spot.
  const PAPER_TOLERANCE_LEVELS = 8
  // Gradient rounding between two renders of the same light.
  const ROUNDING_LEVELS = 1
  const LIGHTER_POSITIONS = 5
  // Where the light's radial falloff is flat, as a share of the window.
  const FLAT_POINT = { x: 0.3, y: 0.2 }
  const MARK = 'data-g17'
  const BAR_MARK = 'data-g17-bar'
  const BARS = ['fixed', 'sticky']
  const BAR_SHADOWS_LIFTED = `[${BAR_MARK}] { box-shadow: none !important; }`
  const BLACK = { r: 0, g: 0, b: 0, a: 1 }
  // Commas inside a colour function do not part two shadows.
  const BETWEEN_SHADOWS = /,(?![^(]*\))/
  const PIXEL_LENGTH = /-?[\d.]+px/g
  const PICTURES = 'img, video, canvas, iframe'
  // Hidden rather than removed, so nothing on the board moves. Without
  // `filter: none` the paper grain's noise paints even while hidden.
  const BOARD_ALONE = `
    body *, body *::before, body *::after {
      visibility: hidden !important;
      filter: none !important;
      transition: none !important;
      animation: none !important;
    }
    body .wz-home, body .wz-home main, body .wz-home main > section {
      visibility: visible !important;
    }
    body .wz-home main, body .wz-home main > section {
      color: transparent !important;
      border-color: transparent !important;
      outline-color: transparent !important;
      box-shadow: none !important;
      text-shadow: none !important;
    }`
  const LAYERS = {
    board: BOARD_ALONE,
    plain: `${BOARD_ALONE}
    body .wz-home main, body .wz-home main > section {
      background: none !important;
    }`,
  }
  // The grain and other pointer-transparent paint must show up in hit tests.
  const EVERYTHING_HITTABLE =
    '*, *::before, *::after { pointer-events: auto !important; }'

  const subjects = new Map()
  let injected = null

  function restore() {
    for (const bar of document.querySelectorAll(`[${BAR_MARK}]`))
      bar.removeAttribute(BAR_MARK)
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (sheet) => sheet !== injected,
    )
    injected = null
  }

  function inject(rules) {
    restore()
    injected = new CSSStyleSheet()
    injected.replaceSync(rules)
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, injected]
  }

  async function strip(layer) {
    inject(LAYERS[layer])
    await frame()
  }

  // A fixed bar's shadow follows the window, not the paper it falls on, and no
  // hit test can see it.
  async function liftBarShadows() {
    inject(BAR_SHADOWS_LIFTED)
    for (const element of document.querySelectorAll('.wz-home *'))
      if (BARS.includes(getComputedStyle(element).position))
        element.setAttribute(BAR_MARK, '')
    await frame()
  }

  // Viewport corners of a box, rotation included.
  function cornersOf(element) {
    element.setAttribute(MARK, '')
    const selector = `[${MARK}]`
    const [measured] = window.__probe.overlap.measureRectangles([
      { a: selector, b: selector },
    ])
    element.removeAttribute(MARK)
    return measured.a.corners
  }

  function paperColours() {
    const root = getComputedStyle(document.querySelector('.wz-home'))
    return PAPER_TOKENS.map((token) => {
      const colour = parseColour(root.getPropertyValue(token).trim())
      if (!colour) throw new Error(`${token} is not set`)
      return colour
    })
  }

  const sameColour = (a, b) => a.r === b.r && a.g === b.g && a.b === b.b

  function paperOf(element, papers) {
    const colour = parseColour(getComputedStyle(element).backgroundColor)
    if (colour.a < 1) return null
    return papers.find((paper) => sameColour(paper, colour)) || null
  }

  // The centre of a pin, from its pseudo-element's box in the host's frame.
  function pinOf(host) {
    const pin = getComputedStyle(host, '::before')
    if (pin.content === 'none' || pin.display === 'none') return null
    const style = getComputedStyle(host)
    const corners = cornersOf(host)
    const [width, height] = [parseFloat(pin.width), parseFloat(pin.height)]
    const moved = new DOMMatrix(
      pin.transform === 'none' ? undefined : pin.transform,
    )
    // From the host's border box to the pin's middle along one axis.
    const offset = (side, edge, middle) =>
      parseFloat(style[`border${side}Width`]) +
      parseFloat(pin[edge]) +
      (parseFloat(pin[`margin${side}`]) || 0) +
      middle
    const x = offset('Left', 'left', width / 2 + moved.m41) / host.offsetWidth
    const y = offset('Top', 'top', height / 2 + moved.m42) / host.offsetHeight
    const at = (axis) =>
      corners[0][axis] +
      (corners[1][axis] - corners[0][axis]) * x +
      (corners[3][axis] - corners[0][axis]) * y
    return { x: at('x'), y: at('y'), radius: width / 2 }
  }

  const countMatches = (names, filter) =>
    Object.fromEntries(
      names.map((name) => [
        name,
        [...document.querySelectorAll(name)].filter(filter).length,
      ]),
    )

  async function scan(names = []) {
    await frame()
    await frame()
    const papers = paperColours()
    subjects.clear()
    for (const element of document.querySelectorAll('.wz-home *')) {
      const paper = paperOf(element, papers)
      if (paper && isShown(element))
        subjects.set(idOf(element), { element, paper })
    }
    return {
      subjects: [...subjects].map(([id, { element }]) => ({
        id,
        selector: selectorOf(element),
        named: names.find((name) => element.matches(name)),
        corners: cornersOf(element),
      })),
      pins: [...document.querySelectorAll('.wz-pin')]
        .filter(isShown)
        .map(pinOf)
        .filter(Boolean),
      // Also the named elements that are no subject or not shown, so that none
      // goes unseen.
      total: countMatches(names, Boolean),
      shown: countMatches(names, isShown),
    }
  }

  const inWindow = ({ x, y }) =>
    x >= 0 && y >= 0 && x < innerWidth && y < innerHeight

  // What lies under a point, top first. At the window's very edge a hit test can
  // return nothing, which answers no question about the point.
  function stackAt(point) {
    const stack = document.elementsFromPoint(point.x, point.y)
    return stack.length ? stack : null
  }

  // The paper is on top, apart from what it holds itself; null when undecided.
  function showsSubject(point, element) {
    const stack = stackAt(point)
    if (!stack) return null
    const depth = stack.indexOf(element)
    return (
      depth >= 0 &&
      stack.slice(0, depth).every((item) => element.contains(item))
    )
  }

  function paints(element) {
    if (element.matches(PICTURES)) return true
    // A drawing is painted by its shapes, not by the box around them.
    if (element instanceof SVGElement && element.localName !== 'svg')
      return element.localName !== 'g'
    const style = getComputedStyle(element)
    return (
      style.backgroundImage !== 'none' ||
      parseColour(style.backgroundColor).a > 0
    )
  }

  // Null when undecided.
  function showsBoard(point) {
    const home = document.querySelector('.wz-home')
    const stack = stackAt(point)
    if (!stack) return null
    return stack.every(
      (element) =>
        element.contains(home) ||
        element.matches('.wz-home main, .wz-home main > section') ||
        !paints(element),
    )
  }

  function hasTextAt(element, { x, y }) {
    const range = document.createRange()
    return [...element.childNodes].some((node) => {
      if (node.nodeType !== Node.TEXT_NODE || !node.data.trim()) return false
      range.selectNodeContents(node)
      return [...range.getClientRects()].some(
        (box) =>
          x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
      )
    })
  }

  // An outer box-shadow of this element falls on the spot; no hit test sees one.
  function shades(element, { x, y }) {
    const { boxShadow } = getComputedStyle(element)
    if (boxShadow === 'none') return false
    const box = element.getBoundingClientRect()
    return boxShadow.split(BETWEEN_SHADOWS).some((shadow) => {
      if (shadow.includes('inset')) return false
      const [right, down, blur, spread] = shadow
        .match(PIXEL_LENGTH)
        .map(parseFloat)
      const reach = blur + spread
      return (
        x >= box.left + right - reach &&
        x <= box.right + right + reach &&
        y >= box.top + down - reach &&
        y <= box.bottom + down + reach
      )
    })
  }

  // A painted box, a line of text or a cast shadow that the subject holds at
  // this spot.
  function holdsContent(point, element) {
    const stack = document.elementsFromPoint(point.x, point.y)
    const above = stack.slice(0, Math.max(0, stack.indexOf(element)))
    return (
      above.some(paints) ||
      [...above, element].some((item) => hasTextAt(item, point)) ||
      [...element.querySelectorAll('*')].some(
        (item) => isShown(item) && shades(item, point),
      )
    )
  }

  // 'board' is paper inside the edge and board outside it. A 'no' from either
  // side settles a point as 'offBoard', even when the other side is undecided.
  function standingOf(sample) {
    if (!inWindow(sample.inside) || !inWindow(sample.outside)) return 'outside'
    const answers = [
      showsSubject(sample.inside, subjects.get(sample.id).element),
      showsBoard(sample.outside),
    ]
    if (answers.includes(false)) return 'offBoard'
    return answers.includes(null) ? 'undecided' : 'board'
  }

  // The standing of every sample in this window, in the samples' order.
  function onBoard(samples) {
    inject(EVERYTHING_HITTABLE)
    try {
      return samples.map(standingOf)
    } finally {
      restore()
    }
  }

  async function decode(base64, scale = 1) {
    const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: 'image/png' }),
      { colorSpaceConversion: 'none' },
    )
    const [width, height] = [innerWidth * scale, innerHeight * scale]
    if (bitmap.width !== width || bitmap.height !== height)
      throw new Error(
        `capture is ${bitmap.width}x${bitmap.height}, not ${width}x${height}`,
      )
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const context = canvas.getContext('2d', { willReadFrequently: true })
    context.drawImage(bitmap, 0, 0)
    return context.getImageData(0, 0, bitmap.width, bitmap.height)
  }

  // The spot in CSS pixels, the image in device pixels.
  function pixelAt(image, { x, y }, scale = 1) {
    const at = (Math.floor(y * scale) * image.width + Math.floor(x * scale)) * 4
    const [r, g, b] = image.data.subarray(at, at + 3)
    return { r, g, b, a: 1 }
  }

  const lighterAt = (image, base, at) =>
    image.data[at] > base.data[at] + ROUNDING_LEVELS ||
    image.data[at + 1] > base.data[at + 1] + ROUNDING_LEVELS ||
    image.data[at + 2] > base.data[at + 2] + ROUNDING_LEVELS

  const nearPaper = (colour, paper) =>
    ['r', 'g', 'b'].every(
      (key) => Math.abs(colour[key] - paper[key]) <= PAPER_TOLERANCE_LEVELS,
    )

  // Pixels lighter than the plain light in every pair of renders.
  function lighterPixels(pairs) {
    const [{ board }] = pairs
    const found = { count: 0, positions: [] }
    for (let at = 0; at < board.data.length; at += 4) {
      if (!pairs.every((pair) => lighterAt(pair.board, pair.plain, at)))
        continue
      found.count++
      if (found.positions.length < LIGHTER_POSITIONS)
        found.positions.push({
          x: (at / 4) % board.width,
          y: Math.floor(at / 4 / board.width),
        })
    }
    return found
  }

  // Below 1 when the paper is darker than what lies outside it, so that no
  // amount of darkening can pass as contrast.
  function paperContrast(inside, outside) {
    const ratio = contrast(inside, outside)
    return contrast(inside, BLACK) < contrast(outside, BLACK)
      ? 1 / ratio
      : ratio
  }

  const lightness = (colour) => contrast(colour, BLACK)

  // The darkest pixel across the edge is the line. One that is not darker than
  // both the paper and the board beside it is no line, and reads 1.
  function lineReading(pixels, { inside, outside }) {
    const [darkest] = [...pixels].sort((a, b) => lightness(a) - lightness(b))
    const isLine = [inside, outside].every(
      (beside) => lightness(darkest) < lightness(beside),
    )
    return {
      ratio: isLine ? contrast(darkest, outside) : 1,
      colour: hex(darkest),
    }
  }

  // The lines of named edges, with the board and the paper beside each from
  // the same capture at another device scale.
  async function readLines(shot, { samples, scale }) {
    const image = await decode(shot, scale)
    const pixel = (spot) => pixelAt(image, spot, scale)
    return samples.map(({ inside, outside, across }) => {
      const beside = { inside: pixel(inside), outside: pixel(outside) }
      const reading = lineReading(across.map(pixel), beside)
      return { scale, ...reading, outside: hex(beside.outside) }
    })
  }

  // The viewport corners of subjects already scanned.
  const boxes = (ids) => ids.map((id) => cornersOf(subjects.get(id).element))

  async function decodePair(pair) {
    const [board, plain] = await Promise.all(
      [pair.board, pair.plain].map((shot) => decode(shot)),
    )
    return { board, plain }
  }

  async function read(shots, samples) {
    const page = await decode(shots.page)
    const pairs = await Promise.all(shots.pairs.map(decodePair))
    const [{ plain }] = pairs
    const points = samples.map((sample, index) => {
      const inside = pixelAt(page, sample.inside)
      const outside = pixelAt(page, sample.outside)
      const { element, paper } = subjects.get(sample.id)
      return {
        index,
        content:
          !nearPaper(inside, paper) && holdsContent(sample.inside, element),
        ratio: paperContrast(inside, outside),
        inside: hex(inside),
        outside: hex(outside),
        ...(sample.across && {
          line: lineReading(
            sample.across.map((spot) => pixelAt(page, spot)),
            { inside, outside },
          ),
        }),
      }
    })
    const flat = { x: innerWidth * FLAT_POINT.x, y: innerHeight * FLAT_POINT.y }
    return {
      points,
      lighter: lighterPixels(pairs),
      board: hex(pixelAt(plain, flat)),
    }
  }

  window.__probe.extend('g17', {
    scan,
    onBoard,
    liftBarShadows,
    strip,
    restore,
    read,
    boxes,
    readLines,
  })
})()
