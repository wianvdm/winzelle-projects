;(() => {
  const { fixedContext, idOf, isShown, round, selectorOf } =
    window.__probe.shared
  const NOTE = '.wz-site-note'
  const STRIP = `${NOTE} .wz-fold-button`
  const BODY = '#wz-site-body'
  const SHEET = '.wz-explorer'
  const WHATSAPP = '#wz-panel-wa'
  const KEY_BUTTON = '.wz-key-btn'
  const PART = '.wz-note-part'
  const HEADINGS = 'h1, h2, h3, h4, h5, h6, [role=heading]'

  const one = (selector) => document.querySelector(selector)
  // What a press compares with: the boxes before it, and the open note.
  let boxesBefore = null
  let openNote = null

  // In document coordinates, so that a scroll moves nothing.
  function boxOf(element) {
    if (!element?.getClientRects().length) return null
    const rect = element.getBoundingClientRect()
    return {
      left: rect.left + scrollX,
      top: rect.top + scrollY,
      right: rect.right + scrollX,
      bottom: rect.bottom + scrollY,
    }
  }

  function noteState() {
    const expanded = one(STRIP)?.getAttribute('aria-expanded')
    const shown = isShown(one(BODY))
    if (expanded === 'true' && shown) return 'open'
    if (expanded === 'false' && !shown) return 'folded'
    return `half open (aria-expanded ${expanded}, body ${shown ? 'shown' : 'hidden'})`
  }

  function focusKind(element) {
    if (!element || element === document.body) return 'page'
    if (element === document.documentElement) return 'page'
    if (element.matches(STRIP)) return 'strip'
    if (element.matches(PART)) return 'part'
    if (one(NOTE).contains(element)) return 'note'
    return element.matches(KEY_BUTTON) ? 'key' : 'other'
  }

  const heldIn = (selector) =>
    [...document.querySelectorAll(`${selector}[aria-pressed="true"]`)].map(
      (button) => button.dataset.part,
    )

  function read() {
    const focused = document.activeElement
    return {
      note: noteState(),
      focus: focusKind(focused),
      focusSelector: focused ? selectorOf(focused) : null,
      focusId: focused ? idOf(focused) : null,
      held: { keys: heldIn(KEY_BUTTON), parts: heldIn(PART) },
    }
  }

  // Runs `measure` with every sticky element where the page's flow puts it: a
  // stuck one keeps its place in the window, which says nothing about whether
  // the note pushed it. No frame is drawn in between.
  function inFlow(measure) {
    const sticky = [...document.querySelectorAll('*')].filter(
      (element) => getComputedStyle(element).position === 'sticky',
    )
    const inline = sticky.map((element) => element.getAttribute('style'))
    try {
      for (const element of sticky) {
        element.style.setProperty('position', 'relative', 'important')
        element.style.setProperty('inset', 'auto', 'important')
      }
      return measure()
    } finally {
      sticky.forEach((element, index) => restoreStyle(element, inline[index]))
    }
  }

  // Through the CSSOM, because the page's policy refuses a written attribute.
  function restoreStyle(element, style) {
    if (style === null) element.removeAttribute('style')
    else element.style.cssText = style
  }

  // A fixed element keeps its place in the window, not on the page.
  function outsideBoxes() {
    const note = one(NOTE)
    const noteBox = boxOf(note)
    const placeOf = (element, box) => {
      if (element.contains(note)) return 'around'
      return box.top >= noteBox.bottom - 1 ? 'after' : 'before'
    }
    const boxes = new Map()
    for (const element of [
      document.body,
      ...document.body.querySelectorAll('*'),
    ]) {
      if (note.contains(element) || !element.getClientRects().length) continue
      const fixed = fixedContext(element) !== null
      const rect = element.getBoundingClientRect()
      const box = {
        left: rect.left + (fixed ? 0 : scrollX),
        top: rect.top + (fixed ? 0 : scrollY),
        width: rect.width,
        height: rect.height,
      }
      boxes.set(element, {
        box,
        place: fixed ? 'fixed' : placeOf(element, box),
      })
    }
    return boxes
  }

  function rememberBoxes() {
    boxesBefore = inFlow(outsideBoxes)
    return { ...read(), box: boxOf(one(NOTE)) }
  }

  // Boxes of one place that changed alike are one group, still ones included,
  // so the counts show what was compared.
  function compareBoxes() {
    const after = inFlow(outsideBoxes)
    const groups = new Map()
    const vanished = []
    for (const [element, { box, place }] of boxesBefore) {
      const now = after.get(element)?.box
      if (!now) {
        vanished.push(selectorOf(element))
        continue
      }
      const change = {}
      for (const key of Object.keys(box))
        change[key] = round(now[key] - box[key], 2)
      const name = `${place} ${Object.values(change).join(' ')}`
      const group = groups.get(name)
      if (group) group.count++
      else
        groups.set(name, {
          place,
          count: 1,
          selector: selectorOf(element),
          ...change,
        })
    }
    const appeared = [...after.keys()]
      .filter((element) => !boxesBefore.has(element))
      .map(selectorOf)
    return { groups: [...groups.values()], appeared, vanished }
  }

  // The strip hangs at a slight angle, which lengthens its bounding box, so
  // its edges are taken along its middle.
  function stripBox() {
    const strip = one(STRIP)
    const box = boxOf(strip)
    if (!box) return null
    const middle = (box.top + box.bottom) / 2
    const half = strip.offsetHeight / 2
    return { ...box, top: middle - half, bottom: middle + half }
  }

  function headings() {
    const levelOf = (heading) =>
      heading.getAttribute('role') === 'heading'
        ? `h${heading.getAttribute('aria-level') || 2}`
        : heading.localName
    const strip = one(STRIP).closest(HEADINGS)
    return {
      strip: strip && levelOf(strip),
      body: [...one(BODY).querySelectorAll(HEADINGS)]
        .filter(isShown)
        .map(levelOf),
      skips: window.__probe.structure().skips,
    }
  }

  function openLayout() {
    openNote = boxOf(one(NOTE))
    return {
      noteAfter: openNote,
      strip: stripBox(),
      sheet: boxOf(one(SHEET)),
      whatsapp: isShown(one(WHATSAPP)) ? boxOf(one(WHATSAPP)) : null,
      headings: headings(),
    }
  }

  const bodyCentre = () => {
    const { top, bottom } = boxOf(one(BODY))
    return (top + bottom) / 2
  }

  // A receiver of null is a point outside the window, where nothing is tested.
  function hits(points) {
    const { left, top, width, height } = one(BODY).getBoundingClientRect()
    return points.map(({ name, across, down }) => {
      const hit = document.elementFromPoint(
        left + width * across,
        top + height * down,
      )
      if (one(NOTE).contains(hit)) return { point: name, onNote: true }
      const receiver = hit ? selectorOf(hit) : null
      return { point: name, onNote: false, receiver }
    })
  }

  // The note may have folded on this stop, so its open box is the remembered
  // one.
  function tabStop() {
    const stop = read()
    const box = boxOf(document.activeElement)
    const outside = !['page', 'strip', 'part', 'note'].includes(stop.focus)
    const meets =
      !!box &&
      box.left < openNote.right &&
      box.right > openNote.left &&
      box.top < openNote.bottom &&
      box.bottom > openNote.top
    return { ...stop, underNote: outside && meets }
  }

  window.__probe.extend('g24', {
    exists: () => !!one(NOTE),
    chosenTrade: () => one('.wz-tile[aria-pressed="true"]')?.dataset.kind,
    read,
    rememberBoxes,
    compareBoxes,
    openLayout,
    bodyCentre,
    hits,
    tabStop,
  })
})()
