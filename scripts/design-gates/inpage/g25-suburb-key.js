;(() => {
  const { isShown, selectorOf, clean, round, frame } = window.__probe.shared
  const TAG_ROWS = '.wz-key-list > li'
  const MORE = '.wz-key-more'
  const BUSINESS_ENTRY = '.wz-key-business'
  const BUSINESS_NAME = 'Winzelle'
  const ABOUT = '(about)'
  const BAY = '.wz-map-bay'
  const FRAME = '.wz-map-frame'
  const SPOT = '.wz-map-spot'
  const PIN = '.wz-map-pin'
  const AREAS = `${BAY} path.wz-map-outline, ${BAY} path.wz-map-patch`
  const STAND_IN = 'data-g25-stand-in'
  // Tags lean, so their centres differ by a few pixels within one row; rows are
  // a tag and a gap apart.
  const ROW_STEP_PX = 16
  const INSIDE_TOLERANCE_PX = 1
  // The print's tilt puts a note on a long leader a pixel or two aside.
  const OVER_TOLERANCE_PX = 3
  const MAP_WAIT_MS = 5000
  const MAP_POLL_MS = 100

  const all = (selector) => [...document.querySelectorAll(selector)]
  const textOf = (element, selector) =>
    clean(element.querySelector(selector)?.textContent)

  const tagButtons = () => all(`${TAG_ROWS} > button`)
  // The name is the text before the count.
  const tagName = (button) => clean(button.firstChild?.textContent)

  function entryName(element) {
    if (element.matches(BUSINESS_ENTRY)) return BUSINESS_NAME
    return tagName(element)
  }

  function describeFocus() {
    const element = document.activeElement
    if (!element || element === document.body) return 'the page body'
    if (element.matches(`${TAG_ROWS} > button`))
      return `the tag ${tagName(element)}`
    if (element.matches(MORE)) return 'the more button'
    if (element.matches(BUSINESS_ENTRY)) return 'the Winzelle entry'
    if (element.closest('.wz-map-business-links'))
      return `"${clean(element.textContent)}"`
    return selectorOf(element)
  }

  const centreY = (element) => {
    const box = element.getBoundingClientRect()
    return box.top + box.height / 2
  }

  function rowTops(elements) {
    const tops = []
    for (const top of elements.map(centreY).sort((a, b) => a - b))
      if (!tops.length || top - tops[tops.length - 1] > ROW_STEP_PX)
        tops.push(top)
    return tops
  }

  const rowOf = (tops, element) =>
    tops.findIndex((top) => Math.abs(centreY(element) - top) <= ROW_STEP_PX)

  function readButton(shownTags, tops) {
    const button = document.querySelector(MORE)
    if (!button) return null
    const shown = isShown(button)
    const row = shown ? rowOf(tops, button) : null
    return {
      shown,
      text: clean(button.textContent),
      expanded: button.getAttribute('aria-expanded'),
      row,
      alone: shown && shownTags.every((tag) => rowOf(tops, tag) !== row),
    }
  }

  function key() {
    const tags = tagButtons()
    const shownTags = tags.filter(isShown)
    const more = document.querySelector(MORE)
    const boxed = more && isShown(more) ? [...shownTags, more] : shownTags
    const tops = rowTops(boxed)
    return {
      names: tags.map(tagName),
      // The count's span also holds its unit word and "(about)".
      counts: tags.map((tag) => parseInt(textOf(tag, '.wz-key-count'), 10)),
      shown: shownTags.length,
      // Hidden tags belong at the end of the list.
      prefix: shownTags.every((tag, index) => tags[index] === tag),
      rows: tops.length,
      button: readButton(shownTags, tops),
      about: all('.wz-map-key button')
        .filter((button) => button.textContent.includes(ABOUT))
        .map(entryName),
      focus: describeFocus(),
    }
  }

  const unionOf = (boxes) => ({
    left: Math.min(...boxes.map((box) => box.left)),
    top: Math.min(...boxes.map((box) => box.top)),
    right: Math.max(...boxes.map((box) => box.right)),
    bottom: Math.max(...boxes.map((box) => box.bottom)),
  })

  // A note's photos stick out of its box, so its parts are measured with it.
  function paintedBox(element) {
    const parts = [element, ...element.querySelectorAll('*')].filter(
      (part) => part.getClientRects().length,
    )
    return unionOf(parts.map((part) => part.getBoundingClientRect()))
  }

  function insideFrame(box) {
    const map = document.querySelector(FRAME).getBoundingClientRect()
    return (
      box.left >= map.left - INSIDE_TOLERANCE_PX &&
      box.top >= map.top - INSIDE_TOLERANCE_PX &&
      box.right <= map.right + INSIDE_TOLERANCE_PX &&
      box.bottom <= map.bottom + INSIDE_TOLERANCE_PX
    )
  }

  const readSpot = (spot) => ({
    suburb: spot.dataset.suburb,
    // The name is the text before "(about)".
    name: clean(
      spot.querySelector('.wz-map-spot-name')?.firstChild?.textContent,
    ),
    about: spot.textContent.includes(ABOUT),
    photos: spot.querySelectorAll('.wz-map-photos > img').length,
    shown: isShown(spot),
    inFrame: isShown(spot) && insideFrame(paintedBox(spot)),
  })

  // Where the suburb lies on the map: its marker is moved to that point, and the
  // leader of its note ends there. An empty element put there takes the
  // print's tilt along.
  function pointOnMap(spot) {
    const foot = document.createElement('span')
    Object.assign(foot.style, {
      position: 'absolute',
      left: '0',
      top: '0',
      transform: getComputedStyle(spot).transform,
    })
    spot.parentElement.append(foot)
    const { left, top } = foot.getBoundingClientRect()
    foot.remove()
    return new DOMPoint(left, top)
  }

  const boxAt = ({ x, y }) => ({ left: x, top: y, right: x, bottom: y })

  function holds(path, point) {
    const toPath = path.getScreenCTM().inverse()
    return path.isPointInFill(point.matrixTransform(toPath))
  }

  // A fill that names a gradient paints nothing when the gradient is gone.
  function isPainted(path) {
    const { fill, fillOpacity } = getComputedStyle(path)
    const gradient = /^url\("?#([^")]+)/.exec(fill)
    if (gradient && !document.getElementById(gradient[1])) return false
    return isShown(path) && fill !== 'none' && Number(fillOpacity) > 0
  }

  function standsOver(note, point) {
    const box = note.getBoundingClientRect()
    const middle = box.left + box.width / 2
    return (
      Math.abs(middle - point.x) <= OVER_TOLERANCE_PX && box.bottom < point.y
    )
  }

  // Every shape counts, also one outside the frame: a shape left over from
  // another suburb is wrong wherever it lies.
  function readArea(note) {
    const paths = all(AREAS)
    const [path] = paths
    if (!path || !note) return { count: paths.length }
    const point = pointOnMap(note)
    return {
      count: paths.length,
      kind: path.matches('.wz-map-patch') ? 'patch' : 'outline',
      painted: isPainted(path),
      holdsPoint: holds(path, point),
      pointInFrame: insideFrame(boxAt(point)),
      underNote: standsOver(note, point),
    }
  }

  function target() {
    const spots = all(`${SPOT}[data-shown]`)
    const back = document.querySelector('.wz-map-back')
    return {
      pressed: all('.wz-map-key [aria-pressed="true"]').map(entryName),
      spots: spots.map(readSpot),
      area: readArea(spots[0]),
      notes: all('.wz-map-business').map((note) => ({
        shown: isShown(note),
        inFrame: isShown(note) && insideFrame(paintedBox(note)),
      })),
      back: Boolean(back) && isShown(back),
      focus: describeFocus(),
    }
  }

  // Dot centres from the frame's corner, so a page scroll does not count.
  function dots() {
    const map = document.querySelector(FRAME).getBoundingClientRect()
    return all(`${SPOT}[data-suburb]`).map((spot) => {
      const box = spot.getBoundingClientRect()
      return {
        suburb: spot.dataset.suburb,
        x: round(box.left + box.width / 2 - map.left),
        y: round(box.top + box.height / 2 - map.top),
      }
    })
  }

  async function waitForMap() {
    const started = performance.now()
    while (!document.querySelector(`${BAY} ${SPOT}`)) {
      if (performance.now() - started > MAP_WAIT_MS) return false
      await new Promise((resolve) => setTimeout(resolve, MAP_POLL_MS))
    }
    // The clamp runs again once the fonts are in.
    await document.fonts.ready
    await frame()
    return true
  }

  // The dots and the pin where a finger would meet them.
  async function mapPoints() {
    document
      .querySelector(FRAME)
      .scrollIntoView({ block: 'center', behavior: 'instant' })
    await frame()
    const bay = document.querySelector(BAY)
    return all(`${SPOT}[data-suburb], ${PIN}`).map((element) => {
      const box = element.getBoundingClientRect()
      const x = box.left + box.width / 2
      const y = box.top + box.height / 2
      return {
        target: element.dataset.suburb
          ? `the ${element.dataset.suburb} dot`
          : 'the home pin',
        x,
        y,
        overMap: bay.contains(document.elementFromPoint(x, y)),
      }
    })
  }

  function tabStops() {
    const bay = document.querySelector(BAY)
    return [bay, ...bay.querySelectorAll('*')]
      .filter((element) => element.tabIndex >= 0 && element.checkVisibility())
      .map(selectorOf)
  }

  function focusBeforeMap() {
    const map = document.querySelector(FRAME)
    const last = all('a[href], button, input, select, textarea, [tabindex]')
      .filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.disabled &&
          isShown(element) &&
          map.compareDocumentPosition(element) ===
            Node.DOCUMENT_POSITION_PRECEDING,
      )
      .pop()
    last?.focus()
    return Boolean(last) && document.activeElement === last
  }

  function tabLanding() {
    const element = document.activeElement
    return {
      inMap: document.querySelector(BAY).contains(element),
      onShowButton: element.matches('.wz-map-open'),
      on: describeFocus(),
    }
  }

  const focusTag = (index) => tagButtons()[index]?.focus()
  const focusMore = () => document.querySelector(MORE)?.focus()

  // The key works from the list's items, so copies of a tag stand in for
  // suburbs that have no photo yet; a loaded font is what makes it measure.
  async function clampAgain() {
    document.fonts.dispatchEvent(new Event('loadingdone'))
    await frame()
    await frame()
  }

  function standIn(name) {
    const item = document.querySelector(TAG_ROWS).cloneNode(true)
    item.setAttribute(STAND_IN, '')
    item.hidden = false
    const button = item.querySelector('button')
    button.setAttribute('aria-pressed', 'false')
    button.firstChild.textContent = `${name} `
    return item
  }

  async function addStandIns(names, position) {
    const list = document.querySelector('.wz-key-list')
    const items = names.map(standIn)
    if (position === 'first') list.prepend(...items)
    else list.append(...items)
    await clampAgain()
  }

  async function removeStandIns() {
    for (const item of all(`[${STAND_IN}]`)) item.remove()
    await clampAgain()
  }

  window.__probe.extend('g25', {
    key,
    target,
    dots,
    waitForMap,
    mapPoints,
    tabStops,
    focusBeforeMap,
    tabLanding,
    focusTag,
    focusMore,
    addStandIns,
    removeStandIns,
  })
})()
