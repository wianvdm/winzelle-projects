// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import step from '../steps/g20-docket.mjs'

const SLIPS = ['water', 'crack', 'paving', 'paint', 'other']
const TILES = [
  'paving',
  'walls',
  'roofs',
  'damp',
  'cracks',
  'painting',
  'kitchens',
  'plumbing',
  'pools',
  'other',
]
const PRINTS = [
  'paving-forecourt',
  'roof-verge-paint',
  'kitchenette-l',
  'waterproof-curve',
]
const PAGE = [
  '<div class="wz-act"></div>',
  '<div class="wz-cluster">',
  ...PRINTS.map((id) => `<figure class="wz-print wz-opening-${id}"></figure>`),
  '</div>',
  '<div class="wz-docket"><input id="wz-docket-suburb"></div>',
  '<h2 id="wz-what-title"></h2>',
  ...SLIPS.map((id) => `<b class="wz-symptom-slip" data-symptom="${id}"></b>`),
  ...TILES.map((id) => `<i class="wz-tile" data-kind="${id}"></i>`),
].join('')

beforeEach(() => {
  document.body.innerHTML = PAGE
  Object.assign(window, {
    __probe: {
      shared: { isShown: (element: Element) => !element.closest('[hidden]') },
    },
  })
})

function run(state = 'load') {
  const overlapPairs = vi.fn(async (pairs: unknown[]) => pairs)
  const result = step.run(
    { evaluate: async (expression) => new Function(`return ${expression}`)() },
    { state, overlapPairs },
  )
  return { result, overlapPairs }
}

const found = (selector: string) => document.querySelector(selector)!

const CHANGES = {
  missing: (element: Element) => element.remove(),
  hidden: (element: Element) => element.setAttribute('hidden', ''),
  doubled: (element: Element) => element.after(element.cloneNode(true)),
}

const alone = (selector: string, count: number, shown: number) =>
  `not one shown element: ${selector} (${count} found, ${shown} shown)`

const SINGLES = ['.wz-docket', '#wz-what-title', '.wz-act']
// A slip, tile or print gone or doubled is caught by the count before it.
const LISTED = [
  ['.wz-symptom-slip[data-symptom="water"]', '.wz-symptom-slip', 5],
  ['.wz-tile[data-kind="paving"]', '.wz-tile', 10],
  ['.wz-cluster .wz-opening-kitchenette-l', '.wz-cluster .wz-print', 4],
] as const

const CASES: [keyof typeof CHANGES, string, string][] = [
  ...SINGLES.flatMap((selector): [keyof typeof CHANGES, string, string][] => [
    ['missing', selector, alone(selector, 0, 0)],
    ['hidden', selector, alone(selector, 1, 0)],
    ['doubled', selector, alone(selector, 2, 2)],
  ]),
  ...LISTED.flatMap(
    ([selector, counted, listed]): [keyof typeof CHANGES, string, string][] => [
      ['missing', selector, `${listed - 1} elements match ${counted};`],
      ['hidden', selector, alone(selector, 1, 0)],
      ['doubled', selector, `${listed + 1} elements match ${counted};`],
    ],
  ),
]

describe("G20's docket step", () => {
  it('measures every pair on a page with one of each, shown', async () => {
    const { result, overlapPairs } = run()

    await expect(result).resolves.toHaveLength(21)
    expect(overlapPairs).toHaveBeenCalledTimes(1)
  })

  it.each(CASES)(
    'measures nothing with a %s %s',
    async (change, selector, message) => {
      CHANGES[change](found(selector))

      const { result, overlapPairs } = run()

      await expect(result).rejects.toThrow(message)
      expect(overlapPairs).not.toHaveBeenCalled()
    },
  )
})
