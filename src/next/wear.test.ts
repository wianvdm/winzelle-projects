import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const COMMENT = /\/\*[\s\S]*?\*\//g
const INNERMOST_BLOCK = /\{([^{}]*)\}/g
const IMAGE_DECLARATION =
  /^(?:background-image|--wz-wear-(?:hole|patch|chip|dent|sliver))$/
const GRADIENT = /^(?:radial|linear)-gradient\((?![\s\S]*url\()/
const WEAR_TOKEN = /^var\(--wz-wear-(?:hole|patch|chip|dent|sliver)\)$/
const SAME_ORIGIN_URL = /^url\((["'])\/(?!\/)[^"']*\1\)$/
const URL_PATH = /url\(["']([^"']*)["']\)/g
const NAVY_CHANNELS = '16, 38, 58'
const NAVY_HEX = '#10263a'

const css = readFileSync(resolve('src/next/wear.css'), 'utf8').replace(
  COMMENT,
  '',
)

function declarationsOf(block: string): [string, string][] {
  return block
    .split(';')
    .filter((declaration) => declaration.includes(':'))
    .map((declaration) => {
      const colon = declaration.indexOf(':')
      return [
        declaration.slice(0, colon).trim(),
        declaration.slice(colon + 1).trim(),
      ]
    })
}

/** Splits a background list at the commas that are not inside brackets. */
function layersOf(value: string): string[] {
  const layers = ['']
  let depth = 0
  for (const character of value) {
    if (character === '(') depth += 1
    if (character === ')') depth -= 1
    if (character === ',' && depth === 0) layers.push('')
    else layers[layers.length - 1] += character
  }
  return layers.map((layer) => layer.trim())
}

const blocks = [...css.matchAll(INNERMOST_BLOCK)].map(
  ([, body]) => new Map(declarationsOf(body)),
)

const imageLayers = blocks.flatMap((block) =>
  [...block]
    .filter(([property]) => IMAGE_DECLARATION.test(property))
    .flatMap(([, value]) => layersOf(value)),
)

const svgFiles = [...css.matchAll(URL_PATH)].map(([, path]) =>
  resolve('public', `.${path}`),
)

describe('wear marks', () => {
  it('paints only gradients, wear tokens and same-origin files', () => {
    expect(imageLayers.length).toBeGreaterThan(0)
    expect(
      imageLayers.filter(
        (layer) =>
          ![GRADIENT, WEAR_TOKEN, SAME_ORIGIN_URL].some((allowed) =>
            allowed.test(layer),
          ),
      ),
    ).toEqual([])
    expect(css).not.toMatch(/data:|http|\/\//)
  })

  it('points at SVG files that load nothing else and run nothing', () => {
    expect(svgFiles).toHaveLength(3)
    for (const file of svgFiles) {
      expect(existsSync(file), file).toBe(true)
      const svg = readFileSync(file, 'utf8')
      expect(svg, file).toMatch(/^<svg xmlns=/)
      expect(svg, file).not.toMatch(/<script|href|@import|data:|url\((?!#)/i)
    }
  })

  it('gives every layer a position and a size', () => {
    const marked = blocks.filter((block) => block.has('background-image'))
    expect(marked.length).toBeGreaterThan(0)
    for (const block of marked) {
      const count = (property: string) =>
        layersOf(block.get(property) ?? '').length
      const images = count('background-image')
      expect(count('background-position')).toBe(images)
      expect([1, images]).toContain(count('background-size'))
    }
  })

  it('only darkens: every colour is the board navy', () => {
    const channels = [...css.matchAll(/rgba\((\d+, \d+, \d+),/g)].map(
      ([, colour]) => colour,
    )
    const hexColours = svgFiles.flatMap(
      (file) => readFileSync(file, 'utf8').match(/#[0-9a-f]{6}\b/gi) ?? [],
    )
    expect(new Set(channels)).toEqual(new Set([NAVY_CHANNELS]))
    expect(new Set(hexColours)).toEqual(new Set([NAVY_HEX]))
  })
})
