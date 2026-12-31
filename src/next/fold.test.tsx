// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest'

import { Fold, FoldBody } from './Fold.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function Note({ startsOpen = false }: { startsOpen?: boolean }) {
  const [open, setOpen] = useState(startsOpen)
  return (
    <Fold
      headingLevel={4}
      title="Site notes"
      summary="What we saw"
      bodyId="note-body"
      open={open}
      onToggle={() => setOpen(!open)}
    >
      <FoldBody id="note-body" open={open}>
        <p>Inside</p>
      </FoldBody>
    </Fold>
  )
}

const strip = () => screen.getByRole('button')
const body = () => document.getElementById('note-body')!
const reveals = () => body().classList.contains('wz-fold-revealing')

function reduceMotion() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query === '(prefers-reduced-motion: reduce)',
  }))
}

describe('Fold', () => {
  it('starts folded: a button in the given heading that says Open', () => {
    render(<Note />)

    expect(strip().parentElement?.tagName).toBe('H4')
    expect(strip().getAttribute('aria-expanded')).toBe('false')
    expect(strip().getAttribute('aria-controls')).toBe('note-body')
    expect(strip().querySelector('.wz-fold-word')?.textContent).toBe('Open')
    expect(strip().querySelector('.wz-fold-summary')?.textContent).toBe(
      'What we saw',
    )
    expect(body().hidden).toBe(true)
  })

  it('opens and folds the body, naming the next action', () => {
    render(<Note />)

    fireEvent.click(strip())
    expect(strip().getAttribute('aria-expanded')).toBe('true')
    expect(strip().querySelector('.wz-fold-word')?.textContent).toBe('Fold up')
    expect(body().hidden).toBe(false)

    fireEvent.click(strip())
    expect(strip().getAttribute('aria-expanded')).toBe('false')
    expect(body().hidden).toBe(true)
    expect(reveals()).toBe(false)
  })

  it('reveals on a change to open, until the animation ends', () => {
    render(<Note />)

    fireEvent.click(strip())
    expect(reveals()).toBe(true)
    // jsdom has no AnimationEvent, so React listens for the prefixed name.
    fireEvent(body(), new Event('webkitAnimationEnd', { bubbles: true }))
    expect(reveals()).toBe(false)
  })

  it('does not reveal a body that mounts open', () => {
    render(<Note startsOpen />)

    expect(body().hidden).toBe(false)
    expect(reveals()).toBe(false)
  })

  it('opens at once under reduced motion', () => {
    reduceMotion()
    render(<Note />)

    fireEvent.click(strip())
    expect(body().hidden).toBe(false)
    expect(reveals()).toBe(false)
  })

  // jsdom has neither getAnimations nor a document timeline.
  function mockAnimations() {
    const reveal = { animationName: 'wz-fold-reveal', startTime: null }
    const other = { animationName: 'another', startTime: null }
    const getAnimations = vi.fn(() => [other, reveal])
    Object.defineProperty(HTMLElement.prototype, 'getAnimations', {
      value: getAnimations,
      configurable: true,
    })
    Object.defineProperty(document, 'timeline', {
      value: { currentTime: 1234 },
      configurable: true,
    })
    onTestFinished(() => {
      Reflect.deleteProperty(HTMLElement.prototype, 'getAnimations')
      Reflect.deleteProperty(document, 'timeline')
    })
    return { getAnimations, reveal, other }
  }

  it('times the reveal from the press, not from its first paint', () => {
    const { getAnimations, reveal, other } = mockAnimations()
    render(<Note />)
    expect(getAnimations).not.toHaveBeenCalled()

    fireEvent.click(strip())
    expect(reveal.startTime).toBe(1234)
    expect(other.startTime).toBeNull()

    getAnimations.mockClear()
    fireEvent.click(strip())
    expect(getAnimations).not.toHaveBeenCalled()
  })

  it('leaves a body that mounts open alone', () => {
    const { getAnimations } = mockAnimations()
    render(<Note startsOpen />)

    expect(getAnimations).not.toHaveBeenCalled()
  })

  it.each([1, 7])(
    'refuses a strip that is not in an h2 to h6 (level %i)',
    (level) => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      expect(() =>
        render(
          <Fold
            headingLevel={level}
            title="Site notes"
            summary="What we saw"
            bodyId="note-body"
            open={false}
            onToggle={() => {}}
          />,
        ),
      ).toThrow('headingLevel must be 2 to 6')
      vi.restoreAllMocks()
    },
  )
})
