// Node environment: probe.mjs does not load under the jsdom one.
// @ts-expect-error jsdom ships no type declarations
import { JSDOM } from 'jsdom'
import { beforeEach, describe, expect, it } from 'vitest'

// @ts-expect-error the script ships no type declarations
import { discover } from '../probe.mjs'
import { ALL_PARTS, CONTROL_PARTS, partsExpression } from './lightbox-parts.mjs'

// The lightbox's markup as the steps meet it. jsdom lays nothing out, so here
// an element is shown unless it or an ancestor is `hidden`.
const LIGHTBOX = `
  <dialog id="wz-lightbox" class="wz-lightbox" open>
    <div class="wz-lb-sheet">
      <div class="wz-lb-bar"><button class="wz-lb-close">Close</button></div>
      <div class="wz-lb-viewer">
        <div class="wz-lb-deck">
          <button class="wz-lb-prev">Prev</button>
          <div class="wz-pin wz-pin-print wz-lb-print">
            <div class="wz-lb-photo"><picture><img alt=""></picture></div>
            <div class="wz-lb-caption">
              <span class="wz-lb-caption-text">Caption</span>
              <a class="wz-whatsapp" href="https://wa.me/27828781557">Ask</a>
              <a class="wz-fb-link" href="https://facebook.com/x">More</a>
            </div>
          </div>
          <button class="wz-lb-next">Next</button>
        </div>
        <p class="wz-lb-count">1 of 4</p>
      </div>
    </div>
  </dialog>`

const PARTS = [
  '.wz-lb-close',
  '.wz-lb-prev',
  '.wz-lb-next',
  'a.wz-whatsapp',
  'a.wz-fb-link',
  '.wz-lb-print',
  '.wz-lb-photo img',
  '.wz-lb-count',
]
const CONTROLS = PARTS.slice(0, 5)

let document: Document
let window: { document: Document }

const find = (selector: string) => document.querySelector(selector)!
const hide = (element: Element) => element.setAttribute('hidden', '')

// Each spoils one part; a copy goes to the sheet, away from its own parent.
const SPOILS: [string, (part: string) => void][] = [
  ['missing', (part) => find(part).remove()],
  ['hidden', (part) => hide(find(part))],
  [
    'doubled',
    (part) => find('.wz-lb-sheet').append(find(part).cloneNode(true)),
  ],
  [
    'doubled by a hidden one',
    (part) => {
      const copy = find(part).cloneNode(true) as Element
      hide(copy)
      find('.wz-lb-sheet').append(copy)
    },
  ],
]
// `.wz-lb-photo img` names a parent, so its copy keeps one.
const SPOIL_PHOTO: Record<string, () => void> = {
  doubled: () =>
    find('.wz-lb-photo picture').append(document.createElement('img')),
  'doubled by a hidden one': () => {
    const image = document.createElement('img')
    hide(image)
    find('.wz-lb-photo picture').append(image)
  },
}

function spoil(part: string, how: string) {
  const own = part === '.wz-lb-photo img' ? SPOIL_PHOTO[how] : undefined
  if (own) return own()
  SPOILS.find(([name]) => name === how)![1](part)
}

const casesOf = (parts: string[]) =>
  parts.flatMap((part) => SPOILS.map(([how]) => ({ part, how })))

const evaluate = async (expression: string): Promise<unknown> =>
  new Function('window', 'document', `return ${expression}`)(window, document)

beforeEach(() => {
  window = new JSDOM(LIGHTBOX).window
  document = window.document
  Object.assign(window, {
    __probe: {
      shared: { isShown: (el: Element) => !el.closest('[hidden]') },
    },
  })
})

const problem = (parts = ALL_PARTS) => evaluate(partsExpression(parts))

describe('the parts of the lightbox', () => {
  it('finds nothing wrong with one of each, shown', async () => {
    await expect(problem()).resolves.toBeNull()
  })

  it.each(casesOf(PARTS))('sees $part $how', async ({ part, how }) => {
    spoil(part, how)
    await expect(problem()).resolves.toEqual(expect.any(String))
  })

  it.each([
    ['closed', () => find('dialog').removeAttribute('open')],
    ['gone', () => find('dialog').remove()],
    ['doubled', () => document.body.append(find('dialog').cloneNode(true))],
  ])('sees the dialog %s', async (_case, change) => {
    change()
    await expect(problem(CONTROL_PARTS)).resolves.toEqual(expect.any(String))
  })

  it('counts a WhatsApp link without the class', async () => {
    const link = document.createElement('a')
    link.href = 'https://wa.me/27828781557'
    find('dialog').append(link)
    await expect(problem()).resolves.toMatch('2 of ')
  })
})

// A page the steps can act on: the expressions run on the document above.
function fakePage(spoilAfterActs?: () => void) {
  let clicks = 0
  return {
    mouseAway: async () => {},
    evaluate,
    press: async () => {},
    send: async () => {},
    pressId: async (selector: string) => selector,
    pressPoint: async () => ({ x: 10, y: 10 }),
    click: async () => {
      // The fifth act opens the lightbox again.
      if (++clicks === 4) spoilAfterActs?.()
    },
    call: async (name: string) => {
      if (name === 'targets') return CONTROLS.map((part) => ({ id: part }))
      if (name === 'isActive') return true
      return { rest: true, moving: [] }
    },
  }
}

async function runStep(gate: string, page = fakePage()) {
  const { steps } = await discover()
  const step = steps.find(
    (found: { file: string }) => found.file === `${gate}-lightbox-first.mjs`,
  )
  return step.run(page, {
    size: 390,
    viewport: { width: 390, height: 844 },
    reach: async () => {},
  })
}

const REFUSALS = [
  ...['g04', 'g05'].flatMap((gate) =>
    casesOf(CONTROLS).map((spoiled) => ({ gate, ...spoiled })),
  ),
  ...['g06', 'g10'].flatMap((gate) =>
    casesOf(PARTS).map((spoiled) => ({ gate, ...spoiled })),
  ),
]

describe('the lightbox steps', () => {
  it.each(REFUSALS)('$gate throws on $part $how', async (refusal) => {
    spoil(refusal.part, refusal.how)
    await expect(runStep(refusal.gate)).rejects.toThrow(/in the lightbox/)
  })

  it.each(['shown', 'hidden'])(
    'G5 throws on a sixth control, %s',
    async (shown) => {
      const sixth = document.createElement('button')
      if (shown === 'hidden') hide(sixth)
      find('.wz-lb-bar').append(sixth)
      await expect(runStep('g05')).rejects.toThrow('6 controls, not 5')
    },
  )

  it('G4 throws when the ring is another element’s', async () => {
    const page = fakePage()
    page.call = async (name: string) =>
      name === 'isActive' ? true : { id: 'another', rest: true, moving: [] }
    await expect(runStep('g04', page)).rejects.toThrow('not the one of')
  })

  it('G10 throws when the reopened lightbox lost a part', async () => {
    // Every act reports that it worked, so only the parts can stop the run.
    let asked = 0
    const page = fakePage(() => find('.wz-lb-close').remove())
    page.evaluate = async (expression: string) => {
      if (expression.includes('dialogs.length')) return evaluate(expression)
      if (expression.includes('elementFromPoint')) return 'wz-lightbox'
      return asked++ % 2 === 1
    }
    page.call = async () => ({ rest: true, moving: [] })
    await expect(runStep('g10', page)).rejects.toThrow('after the reopening')
  })
})

describe("G7's lightbox scenario", () => {
  const message = (caption: string) =>
    `Hello Winzelle, I saw your photo “${caption}”. I'd like to ask about a job like this. I'll send a photo. My suburb is: `
  const CAPTIONS = [
    'Concrete apron and ramp, Westering, August 2025',
    'Roof verge and ridge painted, Charlo, July 2025',
  ]

  // What `whatsappLinks` reads, with the selector cut to five parts.
  function linksOf(photo: number) {
    const links = document.querySelectorAll('a[href*="wa.me"]')
    return [...links]
      .map((element) => {
        const parts = []
        for (
          let node: Element | null = element;
          node;
          node = node.parentElement
        ) {
          if (node.id) return { element, parts: [`#${node.id}`, ...parts] }
          parts.unshift(
            [node.localName, ...[...node.classList].slice(0, 2)].join('.'),
          )
          if (parts.length >= 5) break
        }
        return { element, parts }
      })
      .map(({ element, parts }) => ({
        selector: parts.join(' > '),
        message: message(CAPTIONS[photo]!),
        shown: !element.closest('[hidden]'),
      }))
  }

  async function run() {
    const { scenarios } = await discover()
    const scenario = scenarios.find(
      (found: { name: string }) => found.name === 'lightbox',
    )
    let photo = 0
    return scenario.expect(linksOf(photo), {
      press: async (selector: string) => {
        if (selector.endsWith('.wz-lb-next')) photo = 1
        else if (!document.querySelector(selector))
          throw new Error(`no shown element matches ${selector}`)
      },
      links: async () => linksOf(photo),
    })
  }

  const link = () => find('a.wz-whatsapp').cloneNode(true) as Element
  const hiddenLink = () => {
    const copy = link()
    hide(copy)
    return copy
  }
  const named = (copy: Element) => {
    copy.id = 'second'
    return copy
  }
  const wrapped = () => {
    let outer: Element = link()
    for (let depth = 0; depth < 6; depth++) {
      const wrapper = document.createElement('span')
      wrapper.append(outer)
      outer = wrapper
    }
    return outer
  }

  // Either a failure or a run stopped by the guard press.
  const outcome = () =>
    run().then(
      (failures: unknown[]) => failures.length,
      () => 'stopped',
    )

  it('passes one link in the caption', async () => {
    await expect(run()).resolves.toEqual([])
  })

  it.each([
    ['is missing', () => find('a.wz-whatsapp').remove()],
    ['is hidden', () => hide(find('a.wz-whatsapp'))],
  ])('fails when the link %s', async (_case, change) => {
    change()
    await expect(run()).resolves.toHaveLength(1)
  })

  const PLACES = [
    'dialog',
    '.wz-lb-sheet',
    '.wz-lb-bar',
    '.wz-lb-caption',
    '.wz-lb-print',
    '.wz-lb-caption-text',
  ]
  const EXTRA: [string, () => Element][] = [
    ['a shown', link],
    ['a hidden', hiddenLink],
    ['an id-carrying', () => named(link())],
    ['a deeply wrapped', wrapped],
  ]
  const EXTRAS = PLACES.flatMap((place) =>
    EXTRA.map(([kind, make]) => ({ place, kind, make })),
  )

  it.each(EXTRAS)(
    'does not pass $kind second link in $place',
    async ({ place, make }) => {
      find(place).append(make())
      await expect(outcome()).resolves.not.toBe(0)
    },
  )

  it('stops on a doubled caption whose link has an id', async () => {
    const copy = find('.wz-lb-caption').cloneNode(true) as Element
    copy.querySelector('a.wz-whatsapp')!.id = 'second'
    find('.wz-lb-print').append(copy)
    await expect(run()).rejects.toThrow('no shown element matches')
  })

  it('does not pass a second dialog with its link', async () => {
    document.body.append(find('dialog').cloneNode(true))
    await expect(outcome()).resolves.not.toBe(0)
  })
})
