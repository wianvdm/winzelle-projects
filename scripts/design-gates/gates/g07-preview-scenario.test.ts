// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'

import scenario, { type G7Link, type G7Text } from '../g7/preview.mjs'

const ENDING = " I'll send a photo. My suburb is: "
const PAVING = `Hello Winzelle, I need help with paving.${ENDING}`
const POOL = `Hello Winzelle, I need help with a pool.${ENDING}`
const WATER = `Hello Winzelle, water is coming in at my property.${ENDING}`
const DAMP = `Hello Winzelle, I need help with damp or a leak.${ENDING}`

/** What the page sends after each step, and whether a slip is chosen. */
const RIGHT_STEPS: [string, boolean][] = [
  [PAVING, false],
  [POOL, false],
  [WATER, true],
  [`${WATER}Sunridge Park`, true],
  [`${DAMP}Sunridge Park`, false],
  [`${PAVING}Sunridge Park`, false],
]

const preview = (kind: string, message: string) =>
  `<p class="wz-message-preview" data-wz-preview="${kind}">${message}</p>`

function pageOf(size: number, message: string, slip: boolean) {
  const phone = size === 390
  return [
    phone && slip ? preview('head', message) : '',
    `<a id="wz-panel-wa" href="https://wa.me/1?text=${encodeURIComponent(message)}"></a>`,
    phone ? preview('foot', message) : '',
  ].join('')
}

const isShown = (element: Element) => !element.closest('[hidden]')

/** The step context's reading: every match, untrimmed, shown or not. */
async function texts(selector: string): Promise<G7Text[]> {
  return [...document.querySelectorAll(selector)].map((element) => ({
    selector,
    text: element.textContent!,
    shown: isShown(element),
  }))
}

async function linksNow(): Promise<G7Link[]> {
  return [...document.querySelectorAll('#wz-panel-wa')].map((element) => ({
    selector: '#wz-panel-wa',
    message: new URL(element.getAttribute('href')!).searchParams.get('text')!,
    shown: isShown(element),
  }))
}

interface Run {
  size?: number
  /** The step, by number, whose page is spoiled, and how. */
  at?: number
  spoil?: () => void
}

async function run({ size = 390, at = 0, spoil }: Run = {}) {
  let acted = 0
  const failures = await scenario.expect([], {
    size,
    press: async () => {},
    type: async () => {},
    links: async () => {
      const [message, slip] = RIGHT_STEPS[acted]!
      document.body.innerHTML = pageOf(size, message, slip)
      if (acted === at) spoil?.()
      acted += 1
      return linksNow()
    },
    texts,
  })
  return failures.map((failure) => failure.reason)
}

const found = (selector: string) =>
  document.querySelector<HTMLElement>(selector)!
const FOOT = '[data-wz-preview="foot"]'
const HEAD = '[data-wz-preview="head"]'
const LINK = '#wz-panel-wa'

const hide = (element: HTMLElement) => {
  element.hidden = true
}
const CHANGES: [string, (element: HTMLElement) => void, string][] = [
  ['missing', (element) => element.remove(), 'is missing'],
  ['hidden', hide, 'is hidden'],
  [
    'doubled',
    (element) => element.after(element.cloneNode(true)),
    'is there 2 times',
  ],
  [
    'beside a hidden second',
    (element) => {
      const second = element.cloneNode(true) as HTMLElement
      hide(second)
      element.after(second)
    },
    'is there 2 times',
  ],
]

/** The step with a slip chosen. */
const SLIP_STEP = 2
const WHEN = 'after Water coming in?'

describe('G7 scenario preview', () => {
  it.each([390, 1280])('passes a right page at %s', async (size) => {
    expect(await run({ size })).toEqual([])
  })

  it.each(
    [
      [FOOT, 'the foot preview'],
      [HEAD, 'the head preview'],
      [LINK, 'the panel link'],
    ].flatMap(([selector, name]) =>
      CHANGES.map(([change, apply, says]) => ({
        change,
        apply,
        selector: selector!,
        reason: `${WHEN}: ${name} ${says}`,
      })),
    ),
  )(
    'fails a $selector that is $change',
    async ({ apply, selector, reason }) => {
      const reasons = await run({
        at: SLIP_STEP,
        spoil: () => apply(found(selector)),
      })

      expect(reasons).toContain(reason)
    },
  )

  it.each([
    [FOOT, 2],
    [HEAD, 2],
    [FOOT, 3],
  ])(
    'fails %s reading other than the link at step %s',
    async (selector, at) => {
      // A trailing space is the whole difference at the steps with no suburb.
      const reasons = await run({
        at,
        spoil: () => {
          found(selector).textContent =
            found(selector).textContent!.trim() + '.'
        },
      })

      expect(reasons).toEqual([
        expect.stringContaining('does not read what the link sends'),
      ])
    },
  )

  it('does not trim a preview before comparing it', async () => {
    const reasons = await run({
      spoil: () => {
        found(FOOT).textContent = found(FOOT).textContent!.trim()
      },
    })

    expect(reasons).toEqual([
      'at load: a preview does not read what the link sends',
    ])
  })

  it('presses and types each step before it reads it', async () => {
    const done: string[] = []
    await scenario.expect([], {
      size: 390,
      press: async (selector) => done.push(selector),
      type: async (text) => done.push(`type ${text}`),
      links: async () => {
        done.push('read')
        return []
      },
      texts: async () => [],
    })
    const slip = '.wz-symptom-slip[data-symptom="water"]'

    expect(done).toEqual([
      'read',
      '.wz-tile[data-kind="pools"]',
      'read',
      `${slip}[aria-pressed="false"]`,
      'read',
      '#wz-docket-suburb',
      'type   Sunridge Park  ',
      'read',
      `${slip}[aria-pressed="true"]`,
      'read',
      `${slip}[aria-pressed="false"]`,
      `.wz-tray:has(${slip}[aria-pressed="true"]) .wz-tile[data-kind="paving"]`,
      'read',
    ])
  })

  it('fails a link and a preview that are both wrong', async () => {
    const reasons = await run({
      spoil: () => {
        found(FOOT).textContent = POOL
        found(LINK).setAttribute(
          'href',
          `https://wa.me/1?text=${encodeURIComponent(POOL)}`,
        )
      },
    })

    expect(reasons).toEqual([
      `at load: the panel link does not send "${PAVING}"`,
    ])
  })

  it('fails a head preview with no slip chosen', async () => {
    const reasons = await run({
      spoil: () =>
        document.body.insertAdjacentHTML('beforeend', preview('head', PAVING)),
    })

    expect(reasons).toEqual(['at load: a head preview with no slip chosen'])
  })

  it('counts a preview that is neither foot nor head', async () => {
    const reasons = await run({
      spoil: () =>
        document.body.insertAdjacentHTML(
          'beforeend',
          `<p class="wz-message-preview">${PAVING}</p>`,
        ),
    })

    expect(reasons).toEqual([
      'at load: a preview that is neither foot nor head',
    ])
  })

  it('fails a preview on a computer, even a hidden one', async () => {
    const reasons = await run({
      size: 1280,
      spoil: () => {
        document.body.insertAdjacentHTML('beforeend', preview('foot', PAVING))
        hide(found(FOOT))
      },
    })

    expect(reasons).toEqual(['at load: a preview on a computer'])
  })
})
