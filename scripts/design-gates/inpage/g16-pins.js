;(() => {
  const { isShown, selectorOf, round, frame } = window.__probe.shared
  const PIN_MIN_PX = 5
  const PIN_MAX_PX = 16
  const PIN_SQUARE_TOLERANCE_PX = 0.5
  const EDGE_TOLERANCE_PX = 3
  const ROUND_PERCENT = 50
  const LENGTH_TERM = /([+-])?\s*([\d.]+(?:e[+-]?\d+)?)(px|%)/g

  const px = (value) => parseFloat(value) || 0

  function borderBoxSize(style) {
    let width = parseFloat(style.width)
    let height = parseFloat(style.height)
    if (style.boxSizing === 'border-box') return { width, height }
    width += px(style.paddingLeft) + px(style.paddingRight)
    width += px(style.borderLeftWidth) + px(style.borderRightWidth)
    height += px(style.paddingTop) + px(style.paddingBottom)
    height += px(style.borderTopWidth) + px(style.borderBottomWidth)
    return { width, height }
  }

  function hostSize(element, style) {
    const size = borderBoxSize(style)
    // An inline host has no computed size; offsetWidth ignores transforms too.
    if (Number.isNaN(size.width) || Number.isNaN(size.height))
      return { width: element.offsetWidth, height: element.offsetHeight }
    return size
  }

  function isFullyRound(style, size) {
    const corners = [
      style.borderTopLeftRadius,
      style.borderTopRightRadius,
      style.borderBottomRightRadius,
      style.borderBottomLeftRadius,
    ]
    return corners.every((corner) =>
      corner.split(' ').every((radius) => {
        const least = radius.endsWith('%') ? ROUND_PERCENT : size / 2
        return parseFloat(radius) >= least
      }),
    )
  }

  const hasContent = (style) =>
    style.content !== 'none' && style.content !== 'normal'

  // Computed `translate` keeps percentages, which refer to the box itself.
  function resolveLength(value, basis) {
    let total = 0
    const rest = value.replace(LENGTH_TERM, (term, sign, number, unit) => {
      const length = unit === '%' ? (number / 100) * basis : Number(number)
      total += sign === '-' ? -length : length
      return ''
    })
    if (rest.replace(/calc\(|\)/g, '').trim())
      throw new Error(`translate length is not supported: ${value}`)
    return total
  }

  function translation(style, box) {
    if (style.translate === 'none') return { x: 0, y: 0 }
    const [x, y = '0px'] = style.translate.match(/calc\([^)]*\)|\S+/g)
    return { x: resolveLength(x, box.width), y: resolveLength(y, box.height) }
  }

  // Where a pseudo-element's own transforms paint the centre of its box,
  // from the box's untransformed top left corner.
  function paintedCentre(style, box) {
    const [originX, originY] = style.transformOrigin.split(' ').map(parseFloat)
    const shift = translation(style, box)
    const moved = new DOMMatrix()
      .translate(shift.x, shift.y)
      .multiply(individualMatrix(style))
      .transformPoint({
        x: box.width / 2 - originX,
        y: box.height / 2 - originY,
      })
    return { x: originX + moved.x, y: originY + moved.y }
  }

  // A pin is known by its look, not by a class, so a later one cannot opt out.
  function pinShape(hostStyle, style) {
    if (!hasContent(style) || style.display === 'none') return null
    if (style.position !== 'absolute') return null
    const { width, height } = borderBoxSize(style)
    const sized = [width, height].every(
      (side) => side >= PIN_MIN_PX && side <= PIN_MAX_PX,
    )
    if (!sized || Math.abs(width - height) > PIN_SQUARE_TOLERANCE_PX)
      return null
    if (!isFullyRound(style, width)) return null
    // Centre, measured from the host's top left border corner.
    const centre = paintedCentre(style, { width, height })
    const x =
      px(hostStyle.borderLeftWidth) +
      px(style.left) +
      px(style.marginLeft) +
      centre.x
    const y =
      px(hostStyle.borderTopWidth) +
      px(style.top) +
      px(style.marginTop) +
      centre.y
    if (Math.abs(y) > EDGE_TOLERANCE_PX) return null
    return { size: width, x, y }
  }

  function individualMatrix(style) {
    let matrix = new DOMMatrix()
    if (style.rotate !== 'none') {
      const parts = style.rotate.split(/\s+/)
      if (parts.length !== 1)
        throw new Error('rotate axis form is not supported')
      matrix = matrix.rotate(0, 0, parseFloat(parts[0]))
    }
    if (style.scale !== 'none') {
      const [x, y = x, z = 1] = style.scale.split(/\s+/).map(Number)
      matrix = matrix.scale(x, y, z)
    }
    if (style.transform === 'none') return matrix
    return matrix.multiply(new DOMMatrix(style.transform))
  }

  function accumulatedLinear(element) {
    let matrix = new DOMMatrix()
    for (let node = element; node; node = node.parentElement)
      matrix = individualMatrix(getComputedStyle(node)).multiply(matrix)
    return matrix
  }

  // The bounding rect of a transformed box shares the box's centre, whatever
  // its transform origin.
  function viewportPoint(pin) {
    const bounds = pin.element.getBoundingClientRect()
    const matrix = accumulatedLinear(pin.element)
    const x = pin.shape.x - pin.host.width / 2
    const y = pin.shape.y - pin.host.height / 2
    return {
      x: (bounds.left + bounds.right) / 2 + x * matrix.m11 + y * matrix.m21,
      y: (bounds.top + bounds.bottom) / 2 + x * matrix.m12 + y * matrix.m22,
    }
  }

  const inWindow = (point) =>
    point.x >= 0 &&
    point.x < innerWidth &&
    point.y >= 0 &&
    point.y < innerHeight

  // Whether the open note, hanging over the page, is what lies on a pin of
  // another part of the page. A pin of the note's own sheet never counts.
  function isUnderSiteNote(element, hit) {
    const note = hit.closest('.wz-site-note[data-open="true"]')
    if (!note || getComputedStyle(note).position !== 'absolute') return false
    const sheet = note.closest('#wz-panel')
    return sheet !== null && !sheet.contains(element)
  }

  // A third down keeps the pin clear of the bars stuck to either edge.
  async function cover(pin) {
    window.scrollTo({
      top: scrollY + viewportPoint(pin).y - innerHeight / 3,
      left: scrollX,
      behavior: 'instant',
    })
    await frame()
    const point = viewportPoint(pin)
    if (!inWindow(point))
      return {
        covered: true,
        hit: null,
        reason: 'it cannot be brought into the window',
      }
    const hit = document.elementFromPoint(point.x, point.y)
    if (!hit) return { covered: true, hit: null }
    if (pin.element.contains(hit)) return { covered: false, hit: null }
    return {
      covered: true,
      hit: selectorOf(hit),
      underSiteNote: isUnderSiteNote(pin.element, hit),
    }
  }

  function findPins() {
    const pins = []
    const misplaced = []
    const unpositioned = []
    for (const element of document.querySelectorAll('body *')) {
      if (!isShown(element)) continue
      const style = getComputedStyle(element)
      const isPinHost = element.classList.contains('wz-pin')
      const isStatic = style.position === 'static'
      if (isPinHost && isStatic) unpositioned.push(selectorOf(element))
      for (const pseudo of ['::before', '::after']) {
        const pseudoStyle = getComputedStyle(element, pseudo)
        const shape = pinShape(style, pseudoStyle)
        if (shape) {
          const host = hostSize(element, style)
          pins.push({ element, pseudo, shape, host, static: isStatic })
          continue
        }
        // A .wz-pin that moved or changed shape must not just leave the count.
        if (isPinHost && pseudo === '::before' && hasContent(pseudoStyle))
          misplaced.push({
            selector: selectorOf(element),
            top: pseudoStyle.top,
            width: pseudoStyle.width,
            height: pseudoStyle.height,
          })
      }
    }
    return { pins, misplaced, unpositioned }
  }

  async function measurePin(pin, modals) {
    // An open modal dialog lies over the whole page by design.
    const behindModal =
      modals.length > 0 && !modals.some((modal) => modal.contains(pin.element))
    const judged = !pin.static && !behindModal
    const covering = judged ? await cover(pin) : { covered: false, hit: null }
    return {
      selector: selectorOf(pin.element),
      pseudo: pin.pseudo,
      size: round(pin.shape.size),
      offset: round(pin.shape.x - pin.host.width / 2),
      static: pin.static,
      behindModal,
      underSiteNote: false,
      ...covering,
    }
  }

  async function measurePins() {
    const start = { left: scrollX, top: scrollY }
    const { pins, misplaced, unpositioned } = findPins()
    const modals = [...document.querySelectorAll(':modal')]
    const measured = []
    for (const pin of pins) measured.push(await measurePin(pin, modals))
    window.scrollTo({ ...start, behavior: 'instant' })
    return { pins: measured, misplaced, unpositioned }
  }

  window.__probe.extend('g16', { measurePins })
})()
