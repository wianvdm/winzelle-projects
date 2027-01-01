import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

import {
  classifyRequest,
  finalise,
  gateOutcome,
  incompleteRules,
} from './gates.mjs'
import type { ProbeResult } from './gates.mjs'
// @ts-expect-error the script ships no type declarations
import { discover, stepContext } from './probe.mjs'
// @ts-expect-error the script ships no type declarations
import { headersFor, parseHeadersFile } from './serve.mjs'

type ProbeData = Parameters<typeof finalise>[0]

const ORIGIN = 'http://127.0.0.1:8787'
const PAGE = `${ORIGIN}/`

// The page shell: no controls, no contact links, no design content.
const SHELL_SURVEY = {
  shell: true,
  designReady: false,
  sections: {
    hero: false,
    what: false,
    work: false,
    story: false,
    contact: false,
    form: false,
  },
  controls: 0,
  whatsappLinks: 0,
  telLinks: 0,
  mailtoLinks: 0,
  forms: 0,
  photoOpeners: 0,
}

// The opening section (hero, header, nav) has landed; the rest has not.
const READY_SURVEY = {
  ...SHELL_SURVEY,
  designReady: true,
  sections: { ...SHELL_SURVEY.sections, hero: true },
}

// The contact section, which holds the map (#100), is on the page.
const CONTACT_SURVEY = {
  ...SHELL_SURVEY,
  sections: { ...SHELL_SURVEY.sections, contact: true },
}

const OSM_TILE = 'https://tile.openstreetmap.org/16/37407/39347.png'

// What the probe's map phase records when everything works.
const ACTIVE_MAP = {
  found: true,
  control: 'Show the map',
  tilesLoaded: 12,
  zoom: 15,
  drawnBase: 0,
  zoomIn: { found: true, tilesLoaded: 9, zoom: 16 },
  overlays: {
    tilesLoaded: 9,
    outline: true,
    aboveTiles: true,
    noteInFrame: true,
  },
}

// The screenshot sets probe.mjs captures on a full run.
const SCREENSHOT_SETS = [
  '1280x800',
  '1440x900',
  '390x844',
  'reflow-320',
  'reflow-390',
  'reflow-768',
  'reflow-1280',
  'reflow-1440',
  'reflow-1920',
].map((viewport) => ({ viewport, shots: [{}], widthVerified: true }))

function structure(overrides = {}) {
  return {
    h1Count: 1,
    headings: [],
    skips: [],
    beforeH1: [],
    landmarks: { banner: [], navigation: [], main: [{}], contentinfo: [] },
    lang: 'en',
    langValid: true,
    fields: [],
    ...overrides,
  }
}

function reflowRun(overrides = {}) {
  return {
    width: 390,
    innerWidth: 390,
    clientWidth: 390,
    scrollWidth: 390,
    bodyScrollWidth: 390,
    viewportOverflowX: 'visible',
    sideways: false,
    clipped: [],
    offscreenText: [],
    ...overrides,
  }
}

function probeData(overrides: Partial<ProbeData> = {}): ProbeData {
  return {
    page: PAGE,
    chrome: 'Chrome/test',
    startedAt: '2026-01-01T00:00:00.000Z',
    finishedAt: '2026-01-01T00:01:00.000Z',
    survey: SHELL_SURVEY,
    parts: {
      G1: { runs: [{ viewport: '1280', items: [], svgText: [] }] },
      G2: { runs: [{ viewport: '1280', items: [], graphics: [] }] },
      G3: { skippedNoControls: true },
      G5: { runs: [{ viewport: '1280', items: [] }] },
      G6: { runs: [reflowRun()] },
      G7: { links: [] },
      G8: { links: [], textFormats: [] },
      G9: {
        viewport: '1280x800',
        step: 50,
        maxScroll: 0,
        positions: [{ requested: 0, y: 0, visible: [] }],
      },
      G10: {
        atRest: { running: [], scrollBehaviour: {}, reducedMatches: true },
        interactions: [],
      },
      G12: { structure: structure(), forms: [] },
    },
    errors: {},
    log: { console: [], requests: [], answeredTiles: [], probeNotes: [] },
    screenshots: SCREENSHOT_SETS.map((set) => ({ ...set })),
    ...overrides,
  }
}

function gate(result: ProbeResult, id: string) {
  const found = result.gates[id]
  if (!found) throw new Error(`gate ${id} missing`)
  return found
}

const texts = (items: unknown[]) =>
  (items as { text: string }[]).map((item) => item.text)

describe('classifyRequest', () => {
  it('allows same-origin and data: requests', () => {
    expect(classifyRequest(`${ORIGIN}/assets/app.js`, ORIGIN).allowed).toBe(
      true,
    )
    expect(
      classifyRequest(`${ORIGIN}/fonts/spectral-400.woff2`, ORIGIN).allowed,
    ).toBe(true)
    expect(classifyRequest('data:text/css,x', ORIGIN).allowed).toBe(true)
  })

  it('allows the Cloudflare beacon and Web3Forms', () => {
    expect(
      classifyRequest(
        'https://static.cloudflareinsights.com/beacon.min.js',
        ORIGIN,
      ).allowed,
    ).toBe(true)
    expect(
      classifyRequest('https://api.web3forms.com/submit', ORIGIN).allowed,
    ).toBe(true)
  })

  it('blocks OpenStreetMap tiles until map activation (#100)', () => {
    const verdict = classifyRequest(OSM_TILE, ORIGIN)
    expect(verdict.allowed).toBe(false)
    expect(verdict.reason).toContain('#100')
    expect(
      classifyRequest(OSM_TILE, ORIGIN, { mapActive: false }).allowed,
    ).toBe(false)
  })

  it('allows OpenStreetMap tiles once the map is active, stubbed', () => {
    expect(classifyRequest(OSM_TILE, ORIGIN, { mapActive: true })).toEqual({
      allowed: true,
      kind: 'OpenStreetMap tiles',
      stubbed: true,
    })
  })

  it('stubs no other allow-listed host', () => {
    for (const url of [
      `${ORIGIN}/`,
      'https://api.web3forms.com/submit',
      'https://static.cloudflareinsights.com/beacon.min.js',
    ])
      expect(
        classifyRequest(url, ORIGIN, { mapActive: true }).stubbed,
        url,
      ).toBeUndefined()
  })

  it('allows only https from the one tile host after activation', () => {
    const active = { mapActive: true }
    const http = classifyRequest(
      'http://tile.openstreetmap.org/16/1/2.png',
      ORIGIN,
      active,
    )
    expect(http.allowed).toBe(false)
    expect(http.reason).toContain('https:')
    for (const url of [
      'https://a.tile.openstreetmap.org/16/1/2.png',
      'https://www.openstreetmap.org/directions',
      'https://nominatim.openstreetmap.org/search?q=x',
    ])
      expect(classifyRequest(url, ORIGIN, active).allowed, url).toBe(false)
  })

  it('leaves the other allow-list entries alone when the map is active', () => {
    const active = { mapActive: true }
    expect(
      classifyRequest('https://api.web3forms.com/submit', ORIGIN, active)
        .allowed,
    ).toBe(true)
    expect(
      classifyRequest('https://example.com/tracker.js', ORIGIN, active).allowed,
    ).toBe(false)
  })

  it('refuses http for allow-listed external hosts', () => {
    const web3forms = classifyRequest('http://api.web3forms.com/submit', ORIGIN)
    expect(web3forms.allowed).toBe(false)
    expect(web3forms.reason).toContain('https:')
    expect(
      classifyRequest(
        'http://static.cloudflareinsights.com/beacon.min.js',
        ORIGIN,
      ).allowed,
    ).toBe(false)
    expect(
      classifyRequest('ftp://api.web3forms.com/submit', ORIGIN).allowed,
    ).toBe(false)
  })

  it('refuses a non-default port for the tile host and the other external hosts', () => {
    const active = { mapActive: true }
    const tile = classifyRequest(
      'https://tile.openstreetmap.org:8443/16/1/2.png',
      ORIGIN,
      active,
    )
    expect(tile.allowed).toBe(false)
    expect(tile.reason).toBe(
      'external hosts must use the default https port (got 8443)',
    )
    expect(
      classifyRequest('https://api.web3forms.com:8080/submit', ORIGIN).allowed,
    ).toBe(false)
    expect(
      classifyRequest(
        'https://tile.openstreetmap.org:443/16/1/2.png',
        ORIGIN,
        active,
      ),
    ).toMatchObject({ allowed: true, stubbed: true })
  })

  it('blocks everything else, including hosted web fonts', () => {
    expect(
      classifyRequest('https://fonts.example.com/css2?family=Serif', ORIGIN)
        .allowed,
    ).toBe(false)
    expect(
      classifyRequest('https://example.com/tracker.js', ORIGIN).allowed,
    ).toBe(false)
    expect(classifyRequest('not a url', ORIGIN).allowed).toBe(false)
  })
})

describe('finalise on the empty page shell', () => {
  it('skips the content gates and never passes them', () => {
    const result = finalise(probeData())
    for (const id of ['G1', 'G2', 'G3', 'G4', 'G5', 'G7', 'G8', 'G9', 'G10']) {
      expect(gate(result, id).status, id).toBe('skipped')
      expect(gate(result, id).summary.length, id).toBeGreaterThan(0)
    }
  })

  it('turns skips into unknowns when the page shell did not render', () => {
    const result = finalise(
      probeData({ survey: { ...SHELL_SURVEY, shell: false } }),
    )
    for (const id of ['G1', 'G2', 'G3', 'G4', 'G5', 'G7', 'G8', 'G9', 'G10'])
      expect(gate(result, id).status, id).toBe('unknown')
    expect(gateOutcome(result).ok).toBe(false)
  })

  it('runs the structural gates', () => {
    const result = finalise(probeData())
    expect(gate(result, 'G6').status).toBe('pass')
    expect(gate(result, 'G11').status).toBe('pass')
    expect(gate(result, 'G12').status).toBe('pass')
  })

  it('keeps missing landmarks and the form as pending, not failures', () => {
    const result = finalise(probeData())
    const g12 = gate(result, 'G12')
    expect(g12.pending?.length).toBeGreaterThan(0)
    expect(g12.failures).toEqual([])
    expect(gateOutcome(result).ok).toBe(true)
  })
})

describe('finalise on a partly built page', () => {
  it('passes G12 when every landed section is complete and the rest is pending', () => {
    const data = probeData({ survey: READY_SURVEY })
    data.parts.G12 = {
      structure: structure({
        landmarks: {
          banner: [{}],
          navigation: [{}],
          main: [{}],
          contentinfo: [],
        },
      }),
      forms: [],
    }
    const g12 = gate(finalise(data), 'G12')
    expect(g12.status).toBe('pass')
    expect(texts(g12.pending ?? [])).toEqual([
      'no contentinfo landmark',
      'no form on the page',
    ])
  })

  it('fails G12 for a missing header landmark once the hero has landed', () => {
    const result = finalise(probeData({ survey: READY_SURVEY }))
    const g12 = gate(result, 'G12')
    expect(g12.status).toBe('fail')
    expect(texts(g12.failures)).toContain('no banner landmark')
    expect(texts(g12.pending ?? [])).toEqual([
      'no contentinfo landmark',
      'no form on the page',
    ])
  })

  it('requires the footer once the contact section lands', () => {
    const data = probeData({
      survey: {
        ...READY_SURVEY,
        sections: { ...READY_SURVEY.sections, story: true, contact: true },
      },
    })
    data.parts.G12 = {
      structure: structure({
        landmarks: {
          banner: [{}],
          navigation: [{}],
          main: [{}],
          contentinfo: [],
        },
      }),
      forms: [],
    }
    const g12 = gate(finalise(data), 'G12')
    expect(g12.status).toBe('fail')
    expect(texts(g12.failures)).toEqual(['no contentinfo landmark'])
    expect(texts(g12.pending ?? [])).toEqual(['no form on the page'])
  })

  // The contact card lands in #99 but the form (#wz-form) only in #101, so
  // the form rule stays pending while #wz-form is absent even with the
  // contact section on the page.
  it('passes G12 when the contact section has landed but #wz-form has not', () => {
    const data = probeData({
      survey: {
        ...READY_SURVEY,
        sections: { ...READY_SURVEY.sections, story: true, contact: true },
      },
    })
    data.parts.G12 = {
      structure: structure({
        landmarks: {
          banner: [{}],
          navigation: [{}],
          main: [{}],
          contentinfo: [{}],
        },
      }),
      forms: [],
    }
    const g12 = gate(finalise(data), 'G12')
    expect(g12.status).toBe('pass')
    expect(texts(g12.pending ?? [])).toEqual(['no form on the page'])
  })

  // #96 puts tel: links in the header and opening screen, but the email
  // address only arrives with the contact card in #99 (#wz-contact).
  it('keeps the G8 mailto rule pending while #wz-contact has not landed', () => {
    const data = probeData({ survey: READY_SURVEY })
    data.parts.G8 = {
      links: [{ type: 'tel', href: 'tel:+27287281557', status: 'pass' }],
      textFormats: [{ format: '028 728 1557', count: 1 }],
    }
    const g8 = gate(finalise(data), 'G8')
    expect(g8.status).toBe('pass')
    expect(texts(g8.pending ?? [])).toEqual(['no mailto: link'])
    expect(g8.failures).toEqual([])
  })

  it('fails G8 for a missing mailto once #wz-contact has landed', () => {
    const data = probeData({
      survey: {
        ...READY_SURVEY,
        sections: { ...READY_SURVEY.sections, story: true, contact: true },
      },
    })
    data.parts.G8 = {
      links: [{ type: 'tel', href: 'tel:+27287281557', status: 'pass' }],
      textFormats: [{ format: '028 728 1557', count: 1 }],
    }
    const g8 = gate(finalise(data), 'G8')
    expect(g8.status).toBe('fail')
    expect(texts(g8.failures)).toEqual(['no mailto: link'])
    expect(g8.pending).toEqual([])
  })

  it('fails G12 for a missing form once #wz-form has landed', () => {
    const data = probeData({
      survey: {
        ...READY_SURVEY,
        sections: {
          ...READY_SURVEY.sections,
          story: true,
          contact: true,
          form: true,
        },
      },
    })
    data.parts.G12 = {
      structure: structure({
        landmarks: {
          banner: [{}],
          navigation: [{}],
          main: [{}],
          contentinfo: [{}],
        },
      }),
      forms: [],
    }
    const g12 = gate(finalise(data), 'G12')
    expect(g12.status).toBe('fail')
    expect(texts(g12.failures)).toContain('no form on the page')
    expect(g12.pending).toEqual([])
  })
})

describe('finalise verdicts', () => {
  it('fails G12 on a missing or invalid lang', () => {
    const data = probeData()
    data.parts.G12 = {
      structure: structure({ lang: null, langValid: false }),
      forms: [],
    }
    const result = finalise(data)
    expect(gate(result, 'G12').status).toBe('fail')
    expect(gateOutcome(result).ok).toBe(false)
  })

  describe('G12 with more than one navigation landmark', () => {
    const HEADER_NAV = {
      selector: 'nav.wz-nav',
      text: 'Sections',
      label: 'Sections',
    }
    const FOOTER_NAV = {
      selector: 'footer nav',
      text: 'On this page',
      label: 'On this page',
    }

    function withNavigation(navigation: unknown[]) {
      const data = probeData()
      data.parts.G12 = {
        structure: structure({
          landmarks: {
            banner: [{}],
            navigation,
            main: [{}],
            contentinfo: [{}],
          },
        }),
        forms: [],
      }
      return gate(finalise(data), 'G12')
    }

    it('passes when each one has its own name', () => {
      const g12 = withNavigation([HEADER_NAV, FOOTER_NAV])
      expect(g12.failures).toEqual([])
    })

    it('fails an unnamed one', () => {
      const unnamed = { selector: 'footer nav', text: 'Our work', label: null }
      const g12 = withNavigation([HEADER_NAV, unnamed])
      expect(g12.status).toBe('fail')
      expect(g12.failures).toEqual([
        {
          selector: 'footer nav',
          text: 'Our work',
          reason: 'one of several navigation landmarks has no name',
        },
      ])
    })

    it('fails two that share a name', () => {
      const g12 = withNavigation([
        HEADER_NAV,
        { ...FOOTER_NAV, label: 'Sections' },
      ])
      expect(g12.status).toBe('fail')
      expect(texts(g12.failures)).toEqual([
        '2 navigation landmarks named "Sections"',
      ])
    })

    it('still fails a second banner landmark', () => {
      const data = probeData()
      data.parts.G12 = {
        structure: structure({
          landmarks: {
            banner: [{}, {}],
            navigation: [HEADER_NAV],
            main: [{}],
            contentinfo: [{}],
          },
        }),
        forms: [],
      }
      const g12 = gate(finalise(data), 'G12')
      expect(texts(g12.failures)).toEqual(['2 banner landmarks'])
    })
  })

  it('fails G12 for a missing landmark once the design content has landed', () => {
    const result = finalise(probeData({ survey: READY_SURVEY }))
    expect(gate(result, 'G12').status).toBe('fail')
  })

  it('fails G6 on sideways scroll', () => {
    const data = probeData()
    data.parts.G6 = { runs: [reflowRun({ scrollWidth: 400, sideways: true })] }
    expect(gate(finalise(data), 'G6').status).toBe('fail')
  })

  describe('G6 cascade-order check on the footer base row', () => {
    function g6At(width: number, footerBaseRowHeight: number | null) {
      const data = probeData()
      data.parts.G6 = {
        runs: [
          reflowRun({
            width,
            innerWidth: width,
            clientWidth: width,
            scrollWidth: width,
            bodyScrollWidth: width,
            footerBaseRowHeight,
          }),
        ],
      }
      return gate(finalise(data), 'G6')
    }

    it('passes a padded row at 1280, 1440 and 1920', () => {
      for (const width of [1280, 1440, 1920])
        expect(g6At(width, 44.5).status, String(width)).toBe('pass')
    })

    it('fails a row that lost its padding at 1200px and up', () => {
      for (const width of [1200, 1280, 1440]) {
        const g6 = g6At(width, 24)
        expect(g6.status, String(width)).toBe('fail')
        expect(texts(g6.failures)).toEqual([
          'footer base row 24px tall, under 40px: its padding lost to a later rule',
        ])
      }
    })

    it('fails when the row is missing at 1200px and up', () => {
      expect(texts(g6At(1280, null).failures)).toEqual([
        'footer base row not found, so the cascade-order check did not run',
      ])
    })

    it('leaves narrower widths alone, where the footer stacks', () => {
      expect(g6At(1199, 24).status).toBe('pass')
      expect(g6At(390, null).status).toBe('pass')
    })
  })

  it('fails G11 on a disallowed request', () => {
    const data = probeData()
    data.log.requests = [
      {
        phase: '1280',
        url: 'https://example.com/x.js',
        ...classifyRequest('https://example.com/x.js', ORIGIN),
      },
    ] as unknown[]
    expect(gate(finalise(data), 'G11').status).toBe('fail')
  })

  it('fails G11 on a CSP violation log entry', () => {
    const data = probeData()
    data.log.console = [
      {
        phase: '1280',
        type: 'csp',
        text: 'Refused to load the script because it violates the Content Security Policy',
      },
    ] as unknown[]
    expect(gate(finalise(data), 'G11').status).toBe('fail')
  })

  it('fails G7 on a malformed WhatsApp link once links exist', () => {
    const data = probeData()
    data.parts.G7 = {
      links: [
        {
          id: 1,
          selector: 'a',
          text: 'WhatsApp us',
          href: 'https://wa.me/123?text=',
          status: 'fail',
          problems: ['number 123'],
          message: '',
        },
      ] as unknown,
      tiles: { tiles: ['Paving'], picks: [] },
    }
    expect(gate(finalise(data), 'G7').status).toBe('fail')
  })

  it('marks a gate unknown when its probe step crashed', () => {
    const data = probeData()
    data.parts.G6 = { runs: [] }
    data.errors = { G6: ['reflow 320: boom'] }
    const result = finalise(data)
    expect(gate(result, 'G6').status).toBe('unknown')
    expect(gateOutcome(result).ok).toBe(false)
  })

  it('keeps a skipped gate skipped even when its step errored', () => {
    const data = probeData()
    data.errors = { G7: ['WhatsApp links: boom'] }
    expect(gate(finalise(data), 'G7').status).toBe('skipped')
  })

  it('fails G11 on a tile request made before map activation', () => {
    const data = probeData()
    data.log.requests = [
      { phase: '1280', url: OSM_TILE, ...classifyRequest(OSM_TILE, ORIGIN) },
    ] as unknown[]
    expect(gate(finalise(data), 'G11').status).toBe('fail')
  })

  it('passes G11 when the activated map loaded tiles and zoomed in', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { ...ACTIVE_MAP }
    data.log.requests = [
      {
        phase: '1280-map',
        url: OSM_TILE,
        ...classifyRequest(OSM_TILE, ORIGIN, { mapActive: true }),
      },
    ] as unknown[]
    data.log.answeredTiles = [OSM_TILE]
    const g11 = gate(finalise(data), 'G11')
    expect(g11.status).toBe('pass')
    expect(g11.summary).toContain(
      "map activated, 12 tiles loaded at zoom 15, then 9 at zoom 16; 1 tile requests answered by the probe's stub",
    )
  })

  it('counts only answered tiles in the G11 summary, not ones the CSP refused', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { ...ACTIVE_MAP }
    const blockedTile = 'https://tile.openstreetmap.org/16/37408/39347.png'
    // Both requests pass the allow-list, so both are logged as stubbed;
    // the CSP refused the second before it reached the probe.
    data.log.requests = [OSM_TILE, blockedTile].map((url) => ({
      phase: '1280-map',
      url,
      ...classifyRequest(url, ORIGIN, { mapActive: true }),
    })) as unknown[]
    data.log.answeredTiles = [OSM_TILE]
    const g11 = gate(finalise(data), 'G11')
    expect(g11.summary).toContain(
      "; 1 tile requests answered by the probe's stub",
    )
    expect(g11.measured).toMatchObject({ answeredTiles: [OSM_TILE] })
  })

  it('fails G11 when the activated map loaded no tile', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { ...ACTIVE_MAP, tilesLoaded: 0 }
    const g11 = gate(finalise(data), 'G11')
    expect(g11.status).toBe('fail')
    expect(texts(g11.failures)).toEqual([
      'map activated but no OpenStreetMap tile loaded',
    ])
  })

  it('fails G11 when the live map has no zoom-in control', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { ...ACTIVE_MAP, zoomIn: { found: false } }
    const g11 = gate(finalise(data), 'G11')
    expect(texts(g11.failures)).toEqual([
      'the live map has no zoom-in control, so tile removal was not exercised',
    ])
  })

  it('fails G11 when zoom-in does not settle on the next level', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = {
      ...ACTIVE_MAP,
      zoomIn: { found: true, tilesLoaded: 14, zoom: null },
    }
    const g11 = gate(finalise(data), 'G11')
    expect(g11.status).toBe('fail')
    expect(texts(g11.failures)).toEqual([
      "zoom-in did not settle on the next level's tiles (zoom 15 to mixed)",
    ])
  })

  const overlays = (found: object) => ({
    overlays: { ...ACTIVE_MAP.overlays, ...found },
  })
  const AFTER = 'after pressing Central on the live map, '
  it.each<[string, object, string]>([
    [
      'the drawn base stays',
      { drawnBase: 40 },
      'the drawn base is not gone from the live map (elements left: 40)',
    ],
    [
      'the drawn base was not read',
      { drawnBase: undefined },
      'the drawn base is not gone from the live map (elements left: not read)',
    ],
    [
      'no tile is left',
      overlays({ tilesLoaded: 0 }),
      `${AFTER}no tile is left under the overlays`,
    ],
    [
      'the outline is missing',
      overlays({ outline: false }),
      `${AFTER}Central's outline is not drawn`,
    ],
    [
      'the outline is under the tiles',
      overlays({ aboveTiles: false }),
      `${AFTER}Central's outline is not above the tile pane`,
    ],
    [
      'the photo note is outside the frame',
      overlays({ noteInFrame: false }),
      `${AFTER}Central's photo note is not pinned inside the map frame`,
    ],
  ])('fails G11 when %s', (_name, found, text) => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { ...ACTIVE_MAP, ...found }
    const g11 = gate(finalise(data), 'G11')
    expect(g11.status).toBe('fail')
    expect(texts(g11.failures)).toEqual([text])
  })

  it('does not pass G11 when the live overlays were not read', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { ...ACTIVE_MAP, overlays: undefined }
    const g11 = gate(finalise(data), 'G11')
    expect(g11.status).toBe('fail')
    expect(g11.failures).toHaveLength(4)
  })

  it('fails G11 when the contact section has no map control', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.parts.map = { found: false, tilesLoaded: 0 }
    expect(gate(finalise(data), 'G11').status).toBe('fail')
  })

  it('does not ask for a map before the contact section lands', () => {
    const data = probeData()
    data.parts.map = { found: false, tilesLoaded: 0 }
    expect(gate(finalise(data), 'G11').status).toBe('pass')
  })

  it('marks G11 unknown when the map activation step crashed', () => {
    const data = probeData({ survey: CONTACT_SURVEY })
    data.errors = { G11: ['map activation: boom'] }
    expect(gate(finalise(data), 'G11').status).toBe('unknown')
  })

  it('marks G11 unknown when the request gate errored', () => {
    const data = probeData()
    data.log.probeNotes = ['request gate: boom']
    const result = finalise(data)
    expect(gate(result, 'G11').status).toBe('unknown')
    expect(gateOutcome(result).ok).toBe(false)
  })
})

describe('gateOutcome', () => {
  it('passes with only pass, manual and skipped gates', () => {
    const result = finalise(probeData())
    const outcome = gateOutcome(result)
    expect(outcome.ok).toBe(true)
    expect(outcome.failed).toEqual([])
    expect(outcome.unknown).toEqual([])
    expect(outcome.skipped.length).toBeGreaterThan(0)
  })

  it('fails the run when a screenshot set is missing', () => {
    const data = probeData()
    data.screenshots = (data.screenshots as { viewport: string }[]).filter(
      (set) => set.viewport !== '390x844',
    )
    const outcome = gateOutcome(finalise(data))
    expect(outcome.ok).toBe(false)
    expect(outcome.screenshots).toEqual(['no screenshot set for 390x844'])
  })

  it('fails the run when a screenshot step errored', () => {
    const data = probeData()
    data.errors = { screenshots: ['390: boom'] }
    const outcome = gateOutcome(finalise(data))
    expect(outcome.ok).toBe(false)
    expect(outcome.screenshots).toEqual(['390: boom'])
  })
})

describe('G10 and the interactions a landed section must have', () => {
  const REQUIRED = [
    'nav jump',
    'tile pick',
    'filter',
    'hover a photo',
    'lightbox open',
    'lightbox next photo',
    'lightbox close',
  ]
  // As motionCheck names them, some with the target it hit.
  const PRESSES = [
    'nav jump #wz-work',
    'tile pick: Roofs',
    'filter: Paving',
    'hover a photo',
    'lightbox open',
    'lightbox next photo',
    'lightbox close (Esc)',
  ]
  const LANDED_SURVEY = {
    ...READY_SURVEY,
    sections: { ...READY_SURVEY.sections, what: true, work: true },
  }

  function judged(names: string[], survey = LANDED_SURVEY, durationMs = 0) {
    const data = probeData({ survey })
    const events = [
      { type: 'transition', property: 'color', durationMs, selector: '.tab' },
    ]
    data.parts.G10 = {
      atRest: { running: [], scrollBehaviour: {}, reducedMatches: true },
      interactions: names.map((name) => ({
        name,
        events,
        animations: [],
        scrollSteps: [0],
      })),
    }
    return gate(finalise(data), 'G10')
  }

  const without = (required: string) =>
    PRESSES.filter((name) => !name.startsWith(required))

  it('passes with every one of them', () => {
    expect(judged(PRESSES).status).toBe('pass')
  })

  it.each(REQUIRED)('is unknown and names a missing %s', (required) => {
    const g10 = judged(without(required))
    expect(g10.status).toBe('unknown')
    expect(g10.summary).toContain(`; not measured: ${required}`)
  })

  it('stays fail when one is missing', () => {
    const g10 = judged(without('filter'), LANDED_SURVEY, 200)
    expect(g10.status).toBe('fail')
    expect(g10.summary).toContain('; not measured: filter')
  })

  it('asks for nothing from a section that is not there', () => {
    expect(judged(['nav jump #wz-work'], READY_SURVEY).status).toBe('pass')
  })

  it('stays skipped on a page that is not ready', () => {
    const unready = { ...LANDED_SURVEY, designReady: false }
    expect(judged([], unready).status).toBe('skipped')
  })
})

describe('incompleteRules (--expect-complete)', () => {
  // Written out here, not imported, so an id dropped from the code fails a test.
  const EXPECTED_IDS = [
    'G1',
    'G2',
    'G3',
    'G4',
    'G5',
    'G6',
    'G7',
    'G8',
    'G9',
    'G10',
    'G11',
    'G12',
    'G16',
    'G17',
    'G18',
    'G19',
    'G20',
    'G21',
    'G22',
    'G23',
    'G24',
    'G25',
  ]

  function wholePage(): ProbeResult {
    const gates = Object.fromEntries(
      EXPECTED_IDS.map((id) => [
        id,
        {
          id,
          title: id,
          status: 'pass',
          summary: '',
          failures: [],
          manual: [],
        },
      ]),
    ) as ProbeResult['gates']
    const sections = Object.fromEntries(
      Object.keys(SHELL_SURVEY.sections).map((section) => [section, true]),
    )
    return { page: PAGE, gates, survey: { ...READY_SURVEY, sections } }
  }

  it('finds nothing on a page with every section, no skipped gate and no pending rule', () => {
    expect(incompleteRules(wholePage())).toEqual([])
  })

  it.each(EXPECTED_IDS)('reports %s when the result lacks it', (id) => {
    const result = wholePage()
    delete result.gates[id]
    expect(incompleteRules(result)).toEqual([`${id}: missing`])
  })

  it('reports several missing gates in gate order', () => {
    const result = wholePage()
    delete result.gates['G25']
    delete result.gates['G2']
    delete result.gates['G16']
    expect(incompleteRules(result)).toEqual([
      'G2: missing',
      'G16: missing',
      'G25: missing',
    ])
  })

  it('reports every gate of a run without any', () => {
    const result = wholePage()
    result.gates = {}
    expect(incompleteRules(result)).toEqual(
      EXPECTED_IDS.map((id) => `${id}: missing`),
    )
  })

  it.each([
    ['no status', undefined],
    ['a misspelled status', 'passed'],
  ])('reports an expected gate with %s', (_name, status) => {
    const result = wholePage()
    result.gates['G20'] = { ...result.gates['G20']!, status: status as never }
    expect(incompleteRules(result)).toEqual(['G20: missing'])
  })

  it('reports an expected gate whose entry is empty', () => {
    const result = wholePage()
    result.gates['G20'] = {} as never
    expect(incompleteRules(result)).toEqual(['G20: missing'])
  })

  it('accepts a discovered gate that is not expected', () => {
    const result = wholePage()
    result.gates['G99'] = { ...result.gates['G1']!, id: 'G99' }
    expect(incompleteRules(result)).toEqual([])
  })

  it('reports every skipped gate and the pending G12 structure rules', () => {
    const result = finalise(probeData())
    const incomplete = incompleteRules(result)
    expect(gateOutcome(result).ok).toBe(true)
    expect(incomplete).toContain('G1 Text contrast: skipped')
    expect(
      incomplete.some((entry) => entry.startsWith('G12 Structure: pending')),
    ).toBe(true)
  })

  it('reports a still-pending G8 mailto rule that a normal run lets pass', () => {
    const data = probeData({ survey: READY_SURVEY })
    data.parts.G8 = {
      links: [{ type: 'tel', href: 'tel:+27287281557', status: 'pass' }],
      textFormats: [{ format: '028 728 1557', count: 1 }],
    }
    const result = finalise(data)
    expect(gate(result, 'G8').status).toBe('pass')
    expect(incompleteRules(result)).toContain(
      'G8 Phone and email: pending no mailto: link',
    )
  })

  it('reports each section the survey found missing', () => {
    const result = wholePage()
    result.survey = {
      ...READY_SURVEY,
      sections: {
        ...SHELL_SURVEY.sections,
        hero: true,
        contact: true,
        form: true,
      },
    }
    expect(incompleteRules(result)).toEqual([
      'section what: missing',
      'section work: missing',
      'section story: missing',
    ])
  })

  it('reports a missing survey', () => {
    const result = wholePage()
    result.survey = null
    expect(incompleteRules(result)).toEqual([
      'survey: missing, so no section was checked',
    ])
  })

  it('reports a pending rule on an otherwise passing gate', () => {
    const result = wholePage()
    result.gates['G12']!.pending = [{ text: 'no form on the page' }]
    expect(incompleteRules(result)).toEqual([
      'G12 G12: pending no form on the page',
    ])
  })
})

describe('serve.mjs _headers matching', () => {
  const HEADERS_FILE = [
    '# Comment lines are skipped.',
    '/*',
    "  Content-Security-Policy: default-src 'self'",
    '  X-Robots-Tag: nosnippet',
    '',
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/next',
    '  X-Robots-Tag: noindex',
    '',
  ].join('\n')
  const blocks = parseHeadersFile(HEADERS_FILE)
  const headersAt = (pathname: string) =>
    Object.fromEntries(headersFor(blocks, pathname))

  it('merges every matching block like Cloudflare, joining repeated headers with a comma', () => {
    expect(headersAt('/next')).toEqual({
      'content-security-policy': "default-src 'self'",
      'x-robots-tag': 'nosnippet, noindex',
    })
  })

  it('applies only the blocks whose pattern matches the path', () => {
    expect(headersAt('/')).toEqual({
      'content-security-policy': "default-src 'self'",
      'x-robots-tag': 'nosnippet',
    })
    expect(headersAt('/assets/index-abc.js')).toEqual({
      'content-security-policy': "default-src 'self'",
      'x-robots-tag': 'nosnippet',
      'cache-control': 'public, max-age=31536000, immutable',
    })
    expect(headersAt('/next/x')).toEqual(headersAt('/'))
  })

  it('treats comment lines as comments, not path patterns', () => {
    expect(blocks.map(({ pattern }: { pattern: string }) => pattern)).toEqual([
      '/*',
      '/assets/*',
      '/next',
    ])
  })
})

describe('discovered verdict modules', () => {
  const passing = {
    id: 'G99',
    title: 'Example',
    verdict: () => ({
      status: 'pass' as const,
      summary: 'fixture measured',
      measured: { checks: 1 },
      failures: [],
      manual: [],
    }),
  }

  it('leaves a module out without parts and includes it with parts', () => {
    expect(finalise(probeData(), [passing]).gates.G99).toBeUndefined()
    const data = probeData()
    data.parts.G99 = []
    const result = finalise(data, [passing])
    expect(gate(result, 'G99')).toMatchObject({
      title: 'Example',
      status: 'pass',
      summary: 'fixture measured',
    })
  })

  it('reports a discovered skip in incompleteRules', () => {
    const skipping = {
      ...passing,
      verdict: () => ({
        status: 'skipped' as const,
        summary: 'no fixture subject',
        failures: [],
        manual: [],
      }),
    }
    const data = probeData()
    data.parts.G99 = []
    const result = finalise(data, [skipping])
    expect(incompleteRules(result)).toContain('G99 Example: skipped')
  })

  it('turns a discovered skip with a step error into unknown and fails outcome', () => {
    const skipping = {
      ...passing,
      verdict: () => ({
        status: 'skipped' as const,
        summary: 'no fixture subject',
        failures: [],
        manual: [],
      }),
    }
    const data = probeData()
    data.parts.G99 = []
    data.errors.G99 = ['fixture step: boom']
    const result = finalise(data, [skipping])
    expect(gate(result, 'G99').status).toBe('unknown')
    expect(gateOutcome(result).unknown).toContain('G99 Example')
    expect(gateOutcome(result).ok).toBe(false)
  })

  it('keeps a discovered fail with a step error failed and lists probeErrors', () => {
    const failing = {
      ...passing,
      verdict: () => ({
        status: 'fail' as const,
        summary: 'fixture failure',
        failures: [{ text: 'failure' }],
        manual: [],
      }),
    }
    const data = probeData()
    data.parts.G99 = []
    data.errors.G99 = ['state load: not ready']
    const result = gate(finalise(data, [failing]), 'G99')
    expect(result.status).toBe('fail')
    expect(result.probeErrors).toEqual(['state load: not ready'])
  })

  it('appends scenario failures to G7 with their context', () => {
    const data = probeData()
    data.parts.G7 = {
      links: [
        {
          selector: '#wz-hero-wa',
          text: 'WhatsApp us',
          href: 'https://wa.me/27828781557?text=Hello',
          status: 'pass',
          problems: [],
          message: 'Hello',
          target: '_blank',
        },
      ],
      tiles: { tiles: [], picks: [] },
      scenarios: [
        {
          name: 'fixture scenario',
          state: 'load',
          size: 1280,
          failures: [
            {
              selector: '#hero',
              text: 'wrong message',
              reason: 'fixture',
              extra: 1,
            },
          ],
        },
      ],
    }
    const g7 = gate(finalise(data), 'G7')
    expect(g7.status).toBe('fail')
    expect(g7.failures[0]).toEqual({
      selector: '#hero',
      text: 'fixture scenario (load, 1280): wrong message',
      reason: 'fixture',
      extra: 1,
    })
    expect(g7.measured).toMatchObject({
      scenarios: [
        { name: 'fixture scenario', state: 'load', size: 1280, failures: 1 },
      ],
    })
  })

  it('fails the outcome for an unreached state', () => {
    const result = finalise(
      probeData({
        states: [
          {
            state: 'load',
            size: 390,
            reached: false,
            ms: 5,
            error: 'not ready',
          },
        ],
      }),
    )
    expect(gateOutcome(result)).toMatchObject({
      ok: false,
      states: ['state load at 390: not ready'],
    })
  })
})

const FIXTURE_MODULES: Record<string, string> = {
  'states/alpha.mjs': `export default {
  name: 'alpha',
  sizes: [1280, 390],
  actions: [{ press: '.wz-print-open' }],
  ready: 'dialog[open]',
}`,
  'states/zeta.mjs': `export default { name: 'zeta', sizes: [1440], actions: [], ready: 'main' }`,
  'gates/g99-example.mjs': `export default {
  id: 'G99',
  title: 'Example',
  verdict(parts) {
    const items = (parts.G99 || []).flatMap((entry) =>
      (entry.result || []).map((item) => ({ ...item, viewport: entry.size })),
    )
    if (!items.length)
      return { status: 'skipped', summary: 'no heading found', failures: [], manual: [] }
    const failures = items.filter((item) => !item.text).map((item) => ({
      selector: item.selector,
      text: item.text,
      reason: 'heading has no text',
      viewport: item.viewport,
    }))
    return {
      status: failures.length ? 'fail' : 'pass',
      summary: items.length + ' headings measured',
      measured: { checks: items.length },
      failures,
      manual: [],
    }
  },
}`,
  'steps/g99-example.mjs': `export default {
  gate: 'G99',
  sizes: [1280],
  states: ['alpha'],
  run: async (page) => page.call('a.measure'),
}`,
  'g7/example.mjs': `export default { name: 'example', state: 'alpha', expect: () => [] }`,
  'inpage/b.js': `window.__probe.extend('b', {})`,
  'inpage/a.js': `window.__probe.extend('a', {
  measure() {
    const element = document.querySelector('main h1')
    if (!element) return []
    return [{
      selector: window.__probe.shared.selectorOf(element),
      text: window.__probe.shared.clean(element.textContent),
    }]
  },
})`,
}

async function fixtureRoot(overrides: Record<string, string> = {}) {
  const root = await mkdtemp(path.join(tmpdir(), 'design-gate-discovery-'))
  for (const [file, source] of Object.entries({
    ...FIXTURE_MODULES,
    ...overrides,
  })) {
    await mkdir(path.join(root, path.dirname(file)), { recursive: true })
    await writeFile(path.join(root, file), source)
  }
  return root
}

describe('discover', () => {
  it('returns empty lists for missing directories', async () => {
    const root = await mkdtemp(path.join(tmpdir(), 'design-gate-empty-'))
    try {
      expect(await discover(root)).toEqual({
        states: [],
        gates: [],
        steps: [],
        scenarios: [],
        inpage: [],
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('sorts each directory, reads in-page source and ignores declarations and tests', async () => {
    const root = await fixtureRoot({
      'gates/g98-first.mjs': `export default { id: 'G98', title: 'First', verdict: () => ({}) }`,
      'gates/ignored.test.ts': 'not valid javascript',
      'states/ignored.d.mts': 'not javascript',
    })
    try {
      const found = await discover(root)
      expect(found.states.map((item: { file: string }) => item.file)).toEqual([
        'alpha.mjs',
        'zeta.mjs',
      ])
      expect(found.gates.map((item: { id: string }) => item.id)).toEqual([
        'G98',
        'G99',
      ])
      expect(found.inpage.map((item: { file: string }) => item.file)).toEqual([
        'a.js',
        'b.js',
      ])
      expect(found.inpage[0].source).toContain("extend('a'")
      expect(found.steps[0]).toMatchObject({
        file: 'g99-example.mjs',
        gate: 'G99',
      })
      expect(found.scenarios[0]).toMatchObject({
        file: 'example.mjs',
        state: 'alpha',
      })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it.each([
    [
      'missing default',
      'gates/g99-example.mjs',
      'export const noDefault = true',
      'missing default export',
    ],
    [
      'missing field',
      'gates/g99-example.mjs',
      `export default { id: 'G99', verdict: () => ({}) }`,
      'missing field title',
    ],
    [
      'id mismatch',
      'gates/g99-example.mjs',
      `export default { id: 'G98', title: 'Bad', verdict: () => ({}) }`,
      'gate id must match',
    ],
    [
      'built-in id',
      'gates/g09-copy.mjs',
      `export default { id: 'G09', title: 'Bad', verdict: () => ({}) }`,
      'G1-G12',
    ],
    [
      'duplicate gate',
      'gates/g99-zcopy.mjs',
      FIXTURE_MODULES['gates/g99-example.mjs']!,
      'duplicate gate id',
    ],
    [
      'step mismatch',
      'steps/g99-example.mjs',
      `export default { gate: 'G98', sizes: [1280], states: ['alpha'], run: () => [] }`,
      'step gate must match',
    ],
    [
      'missing gate',
      'steps/g98-missing.mjs',
      `export default { gate: 'G98', sizes: [1280], states: ['alpha'], run: () => [] }`,
      'no gate module for G98',
    ],
    [
      'unknown state',
      'steps/g99-example.mjs',
      `export default { gate: 'G99', sizes: [1280], states: ['gone'], run: () => [] }`,
      'unknown state gone',
    ],
    [
      'unknown size',
      'states/alpha.mjs',
      `export default { name: 'alpha', sizes: [999], actions: [], ready: 'main' }`,
      'unknown size 999',
    ],
    [
      'no common size',
      'steps/g99-example.mjs',
      `export default { gate: 'G99', sizes: [1440], states: ['alpha'], run: () => [] }`,
      'no size in common',
    ],
    [
      'duplicate state',
      'states/copy.mjs',
      FIXTURE_MODULES['states/alpha.mjs']!,
      'duplicate state name',
    ],
    [
      'scenario state',
      'g7/example.mjs',
      `export default { name: 'bad', state: 'gone', expect: () => [] }`,
      'unknown state gone',
    ],
    [
      'scenario size',
      'g7/example.mjs',
      `export default { name: 'bad', state: 'alpha', sizes: [1440], expect: () => [] }`,
      'no size in common with its state',
    ],
  ])(
    'rejects %s with the file in the error',
    async (_name, file, source, message) => {
      const root = await fixtureRoot({ [file]: source })
      try {
        const error = await discover(root).catch(
          (reason: unknown) => reason as Error,
        )
        expect(error.message).toContain(message)
        expect(error.message).toContain(file.split('/').pop())
      } finally {
        await rm(root, { recursive: true, force: true })
      }
    },
  )

  it('runs the fixture verdict through finalise for pass, fail and skipped', async () => {
    const root = await fixtureRoot()
    try {
      const found = await discover(root)
      const module = found.gates.find(
        (item: { id: string }) => item.id === 'G99',
      )
      const entry = (result: unknown) => [
        {
          step: 'g99-example',
          state: 'alpha',
          size: 1280,
          result,
        },
      ]
      const passing = probeData()
      passing.parts.G99 = entry([{ selector: 'h1', text: 'Heading' }])
      expect(gate(finalise(passing, [module]), 'G99').status).toBe('pass')

      const failing = probeData()
      failing.parts.G99 = entry([{ selector: 'h1', text: '' }])
      expect(gate(finalise(failing, [module]), 'G99')).toMatchObject({
        status: 'fail',
        failures: [
          {
            selector: 'h1',
            text: '',
            reason: 'heading has no text',
            viewport: 1280,
          },
        ],
      })

      const skipping = probeData()
      skipping.parts.G99 = entry([])
      expect(gate(finalise(skipping, [module]), 'G99').status).toBe('skipped')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('allows a step that shares a size with at least one of its states', async () => {
    const root = await fixtureRoot({
      'steps/g99-example.mjs': `export default { gate: 'G99', sizes: [1280], states: 'all', run: () => [] }`,
    })
    try {
      const found = await discover(root)
      expect(found.steps[0].states).toBe('all')
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  it('contains the shipped states, verdicts and in-page extensions', async () => {
    const found = await discover()
    expect(found.states.map((item: { name: string }) => item.name)).toEqual(
      expect.arrayContaining(['lightbox-first', 'load', 'work-filtered']),
    )
    expect(found.gates.map((item: { id: string }) => item.id)).toEqual(
      expect.arrayContaining(['G19', 'G20']),
    )
    expect(found.inpage.map((item: { file: string }) => item.file)).toEqual(
      expect.arrayContaining(['motion.js', 'overlap.js']),
    )
  })
})

describe("the step context's texts", () => {
  it('reads every match in order, untrimmed, shown or not', async () => {
    const found: Record<string, object[]> = {
      p: [
        { id: 'a', textContent: ' one ' },
        { id: 'b', textContent: 'two ' },
      ],
    }
    vi.stubGlobal('document', {
      querySelectorAll: (selector: string) => found[selector] ?? [],
    })
    vi.stubGlobal('window', {
      __probe: {
        shared: {
          selectorOf: ({ id }: { id: string }) => `#${id}`,
          isShown: ({ id }: { id: string }) => id === 'a',
        },
      },
    })
    const page = {
      evaluate: async (expression: string) =>
        new Function(`return ${expression}`)(),
    }
    try {
      const { texts } = stepContext(page, { name: 'load' }, 390)

      expect(await texts('p')).toEqual([
        { selector: '#a', text: ' one ', shown: true },
        { selector: '#b', text: 'two ', shown: false },
      ])
      expect(await texts('.absent')).toEqual([])
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
