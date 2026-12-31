// @vitest-environment jsdom
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

interface Group {
  place: string
  selector: string
  top: number
}
interface Page {
  rememberBoxes(): unknown
  compareBoxes(): { groups: Group[] }
}

// jsdom lays nothing out, so each element says where the flow puts it, and a
// stuck one where the window holds it instead.
const FIXTURE = `
  <style>.rail { position: sticky; bottom: 10px }</style>
  <p id="above" data-flow="100">above</p>
  <div class="wz-site-note" data-flow="200"><button></button></div>
  <div id="rail" class="rail" data-flow="300">
    <span id="tag" data-flow="310">tag</span>
  </div>
  <div id="bar" style="position: sticky; top: 0px" data-flow="50"></div>
  <div id="dialog" style="position: fixed" data-flow="20"></div>`
const GROWTH = 200
const HEIGHT = 40

let page: Page
let broken: Element | null = null

const at = (id: string) => document.getElementById(id)!
const place = (id: string, flow: number) =>
  at(id).setAttribute('data-flow', String(flow))
const stick = (id: string, stuck: number) =>
  at(id).setAttribute('data-stuck', String(stuck))

function topOf(element: Element): number {
  const { position } = getComputedStyle(element)
  const stuck = element.getAttribute('data-stuck')
  if (position === 'sticky' && stuck !== null) return Number(stuck)
  return Number(element.getAttribute('data-flow') ?? 0)
}

// The declarations, and whether there is an attribute at all. Its spelling is
// the CSSOM's to choose.
const styles = () =>
  [...document.querySelectorAll<HTMLElement>('*')].map((element) =>
    element.hasAttribute('style') ? element.style.cssText : null,
  )

const groupOf = (selector: string, groups: Group[]) =>
  groups.find((group) => group.selector === selector)

beforeAll(async () => {
  const shared = {
    fixedContext: (element: Element) =>
      element.closest('[style*="fixed"]') ?? null,
    selectorOf: (element: Element) => element.id || element.localName,
    idOf: () => 1,
    isShown: () => true,
    round: (value: number) => value,
  }
  const extend = (_name: string, extension: Page) => (page = extension)
  Object.assign(window, { __probe: { shared, extend } })
  vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([
    {},
  ] as unknown as DOMRectList)
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      if (this === broken) throw new Error('no layout')
      const top = topOf(this)
      const size = { left: 0, top, width: 100, height: HEIGHT }
      return { ...size, right: size.width, bottom: top + HEIGHT } as DOMRect
    },
  )
  // @ts-expect-error the page script has no types; it runs for its effect
  await import('../inpage/g24-site-note.js')
})

beforeEach(() => {
  broken = null
  document.body.innerHTML = FIXTURE
})

// Each sticky box is alone in its group, so its selector names it.
function pushDown() {
  place('rail', 300 + GROWTH)
  place('tag', 310 + GROWTH + 1)
}

describe("G24's boxes outside the note", () => {
  it.each([
    ['stuck before the press', () => stick('rail', 700)],
    ['at rest before the press', () => {}],
  ])('takes a sticky box %s where the flow puts it', (_case, arrange) => {
    arrange()
    page.rememberBoxes()
    pushDown()
    const { groups } = page.compareBoxes()
    expect(groupOf('rail', groups)).toMatchObject({
      place: 'after',
      top: GROWTH,
    })
    expect(groupOf('tag', groups)).toMatchObject({
      place: 'after',
      top: GROWTH + 1,
    })
  })

  it('takes a box that stuck after the press where the flow puts it', () => {
    page.rememberBoxes()
    pushDown()
    stick('rail', 700)
    expect(groupOf('rail', page.compareBoxes().groups)?.top).toBe(GROWTH)
  })

  it('leaves a sticky box before the note unmoved, however it is stuck', () => {
    stick('bar', 0)
    page.rememberBoxes()
    stick('bar', 90)
    pushDown()
    const { groups } = page.compareBoxes()
    expect(groups.filter((group) => group.place === 'before')).toEqual([
      expect.objectContaining({ top: 0 }),
    ])
  })

  it('keeps a fixed box fixed', () => {
    page.rememberBoxes()
    const { groups } = page.compareBoxes()
    expect(groups.find((group) => group.place === 'fixed')?.selector).toBe(
      'dialog',
    )
  })

  it('puts the inline styles back', () => {
    const before = styles()
    page.rememberBoxes()
    page.compareBoxes()
    expect(styles()).toEqual(before)
  })

  it('puts the inline styles back when a read throws', () => {
    const before = styles()
    broken = at('tag')
    expect(() => page.rememberBoxes()).toThrow('no layout')
    expect(styles()).toEqual(before)
  })
})
