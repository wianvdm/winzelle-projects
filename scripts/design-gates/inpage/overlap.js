;(() => {
  const { isShown, round } = window.__probe.shared
  const MATRIX_TOLERANCE = 1e-9

  function individualMatrix(style) {
    let matrix = new DOMMatrix()
    if (style.rotate && style.rotate !== 'none') {
      const parts = style.rotate.split(/\s+/)
      if (parts.length !== 1)
        throw new Error('rotate axis form is not supported')
      matrix = matrix.rotate(0, 0, parseFloat(parts[0]))
    }
    if (style.scale && style.scale !== 'none') {
      const parts = style.scale.split(/\s+/).map(Number)
      matrix = matrix.scale(parts[0], parts[1] ?? parts[0], parts[2] ?? 1)
    }
    const transform =
      style.transform === 'none'
        ? new DOMMatrix()
        : new DOMMatrix(style.transform)
    return matrix.multiply(transform)
  }

  function accumulatedLinear(element) {
    let matrix = new DOMMatrix()
    for (let node = element; node; node = node.parentElement)
      matrix = individualMatrix(styleOf(node)).multiply(matrix)
    return matrix
  }

  const styleOf = (element) => getComputedStyle(element)
  const cssNumber = (value) => parseFloat(value) || 0

  const near = (value, expected) =>
    Math.abs(value - expected) <= MATRIX_TOLERANCE

  function identityLinear(matrix) {
    return (
      near(matrix.m11, 1) &&
      near(matrix.m12, 0) &&
      near(matrix.m21, 0) &&
      near(matrix.m22, 1)
    )
  }

  function borderBox(style, bounds, matrix) {
    const px = (value) => /^-?[\d.]+px$/.test(value.trim())
    if (!px(style.width) || !px(style.height)) {
      if (identityLinear(matrix))
        return { width: bounds.width, height: bounds.height }
      throw new Error(
        'non-px computed width or height under a transform has no untransformed border box',
      )
    }
    let width = cssNumber(style.width)
    let height = cssNumber(style.height)
    if (style.boxSizing !== 'border-box') {
      width += cssNumber(style.paddingLeft) + cssNumber(style.paddingRight)
      width +=
        cssNumber(style.borderLeftWidth) + cssNumber(style.borderRightWidth)
      height += cssNumber(style.paddingTop) + cssNumber(style.paddingBottom)
      height +=
        cssNumber(style.borderTopWidth) + cssNumber(style.borderBottomWidth)
    }
    return { width, height }
  }

  function rectangle(selector) {
    const matches = [...document.querySelectorAll(selector)]
    if (!matches.length) return { selector, missing: true }
    const element = matches.find(isShown)
    if (!element) return { selector, hidden: true }
    const style = styleOf(element)
    const bounds = element.getBoundingClientRect()
    const matrix = accumulatedLinear(element)
    let box
    try {
      box = borderBox(style, bounds, matrix)
    } catch (error) {
      throw new Error(`${selector}: ${error.message}`)
    }
    const { width, height } = box
    const centre = {
      x: (bounds.left + bounds.right) / 2,
      y: (bounds.top + bounds.bottom) / 2,
    }
    const point = (x, y) => ({
      x: round(centre.x + x * matrix.m11 + y * matrix.m21, 3),
      y: round(centre.y + x * matrix.m12 + y * matrix.m22, 3),
    })
    // A transformed box's bounding rect has the same centre as the box for
    // every transform-origin, so using that centre already accounts for origin.
    return {
      selector,
      width: round(width, 3),
      height: round(height, 3),
      corners: [
        point(-width / 2, -height / 2),
        point(width / 2, -height / 2),
        point(width / 2, height / 2),
        point(-width / 2, height / 2),
      ],
    }
  }

  function measureRectangles(pairs) {
    return pairs.map((pair) => ({ a: rectangle(pair.a), b: rectangle(pair.b) }))
  }

  window.__probe.extend('overlap', { measureRectangles })
})()
