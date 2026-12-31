// G12's own structure read covers 1280 only, and `structure` counts a landmark
// whether or not it is rendered. This step reads the other sizes and drops the
// landmarks assistive technology does not get.
const WIDE_SIZE = 1440
const PHONE_SIZE = 390
const LANDMARK_ELEMENTS =
  'header, nav, main, footer, [role=banner], [role=navigation], [role=main], [role=contentinfo]'

// Also evaluated in the probed page from its source text, so it must not use
// anything else from this module. visibility is read on the element alone: the
// computed value already inherits, and a child may turn itself visible again.
// The hidden attribute shows up as display none, unless a rule overrides it.
export function isRendered(element) {
  const view = element.ownerDocument.defaultView
  const { visibility } = view.getComputedStyle(element)
  if (visibility === 'hidden' || visibility === 'collapse') return false
  for (let node = element; node; node = node.parentElement)
    if (view.getComputedStyle(node).display === 'none') return false
  return true
}

// A landmark is matched by the probe's element id, which belongs to one element.
function renderedIdsExpression(ids) {
  return `(() => {
    const isRendered = ${isRendered}
    const { idOf } = window.__probe.shared
    const elements = [...document.querySelectorAll(${JSON.stringify(LANDMARK_ELEMENTS)})]
    return ${JSON.stringify(ids)}.filter((id) => {
      const element = elements.find((candidate) => idOf(candidate) === id)
      if (!element) throw new Error('no element for landmark ' + id)
      return isRendered(element)
    })
  })()`
}

export default {
  gate: 'G12',
  sizes: [WIDE_SIZE, PHONE_SIZE],
  states: ['load'],
  run: async (page) => {
    const structure = await page.call('structure')
    const ids = Object.values(structure.landmarks)
      .flat()
      .map((landmark) => landmark.id)
    const rendered = new Set(await page.evaluate(renderedIdsExpression(ids)))
    const landmarks = Object.fromEntries(
      Object.entries(structure.landmarks).map(([name, list]) => [
        name,
        list.filter((landmark) => rendered.has(landmark.id)),
      ]),
    )
    return { ...structure, landmarks }
  },
}
