// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
} from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import type { SymptomId } from '../content/next/symptoms.ts'
import { PickStateProvider, usePickState } from './pick-state.tsx'

afterEach(cleanup)

function Probe() {
  const { pickedTradeId, openTradeId, workTradeId, pick, showWork, clear } =
    usePickState()
  return (
    <div>
      <output data-testid="picked">{pickedTradeId ?? 'none'}</output>
      <output data-testid="open">{openTradeId}</output>
      <output data-testid="work">{workTradeId ?? 'all'}</output>
      <button type="button" onClick={() => pick('roofs')}>
        pick roofs
      </button>
      <button type="button" onClick={() => pick('pools')}>
        pick pools
      </button>
      <button type="button" onClick={() => showWork('walls')}>
        show walls
      </button>
      <button type="button" onClick={() => showWork(null)}>
        show all
      </button>
      <button type="button" onClick={clear}>
        clear
      </button>
    </div>
  )
}

describe('PickStateProvider', () => {
  it('starts with nothing picked', () => {
    render(
      <PickStateProvider>
        <Probe />
      </PickStateProvider>,
    )
    expect(screen.getByTestId('picked').textContent).toBe('none')
  })

  it('opens Paving on load and the picked trade after a pick', () => {
    render(
      <PickStateProvider>
        <Probe />
      </PickStateProvider>,
    )
    const open = screen.getByTestId('open')
    expect(open.textContent).toBe('paving')

    fireEvent.click(screen.getByRole('button', { name: 'pick pools' }))
    expect(open.textContent).toBe('pools')

    fireEvent.click(screen.getByRole('button', { name: 'clear' }))
    expect(open.textContent).toBe('paving')
  })

  it('shares the picked trade across consumers and clears it', () => {
    render(
      <PickStateProvider>
        <Probe />
        <Probe />
      </PickStateProvider>,
    )

    const outputs = screen.getAllByTestId('picked')
    fireEvent.click(screen.getAllByRole('button', { name: 'pick roofs' })[0])
    expect(outputs[0].textContent).toBe('roofs')
    expect(outputs[1].textContent).toBe('roofs')

    fireEvent.click(screen.getAllByRole('button', { name: 'pick pools' })[1])
    expect(outputs[0].textContent).toBe('pools')

    fireEvent.click(screen.getAllByRole('button', { name: 'clear' })[0])
    expect(outputs[0].textContent).toBe('none')
    expect(outputs[1].textContent).toBe('none')
  })

  it('points the work board at each pick and at each tag, from all on load', () => {
    render(
      <PickStateProvider>
        <Probe />
      </PickStateProvider>,
    )
    const work = screen.getByTestId('work')
    expect(work.textContent).toBe('all')

    fireEvent.click(screen.getByRole('button', { name: 'pick roofs' }))
    expect(work.textContent).toBe('roofs')

    fireEvent.click(screen.getByRole('button', { name: 'show walls' }))
    expect(work.textContent).toBe('walls')
    expect(screen.getByTestId('picked').textContent).toBe('roofs')

    fireEvent.click(screen.getByRole('button', { name: 'show all' }))
    expect(work.textContent).toBe('all')

    fireEvent.click(screen.getByRole('button', { name: 'pick roofs' }))
    expect(work.textContent).toBe('roofs')
  })

  it('throws when used outside the provider', () => {
    const consoleError = console.error
    console.error = () => {}
    try {
      expect(() => render(<Probe />)).toThrow(
        'usePickState must be used inside PickStateProvider',
      )
    } finally {
      console.error = consoleError
    }
  })
})

function renderStore() {
  return renderHook(usePickState, { wrapper: PickStateProvider }).result
}

describe('Symptom slips and the suburb', () => {
  it.each([
    ['water', 'damp'],
    ['crack', 'cracks'],
    ['paving', 'paving'],
    ['paint', 'painting'],
    ['other', 'other'],
  ] as const)('the %s slip picks and opens %s', (symptomId, tradeId) => {
    const store = renderStore()

    act(() => store.current.pickSymptom(symptomId))

    expect(store.current).toMatchObject({
      symptomId,
      pickedTradeId: tradeId,
      openTradeId: tradeId,
      workTradeId: tradeId,
    })
  })

  it('drops the slip on a tile press', () => {
    const store = renderStore()
    act(() => store.current.pickSymptom('water'))

    act(() => store.current.pick('roofs'))

    expect(store.current).toMatchObject({
      symptomId: null,
      pickedTradeId: 'roofs',
      openTradeId: 'roofs',
      workTradeId: 'roofs',
    })
  })

  it('keeps the trade when the chosen slip is pressed again', () => {
    const store = renderStore()
    act(() => store.current.pickSymptom('water'))

    act(() => store.current.pickSymptom('water'))

    expect(store.current).toMatchObject({
      symptomId: null,
      pickedTradeId: 'damp',
      openTradeId: 'damp',
      workTradeId: 'damp',
    })
  })

  it('reads the current slip when two presses land in one update', () => {
    const store = renderStore()
    const pressTwice = (symptomId: SymptomId) => {
      store.current.pickSymptom(symptomId)
      store.current.pickSymptom(symptomId)
    }

    act(() => pressTwice('crack'))

    expect(store.current.symptomId).toBeNull()
    expect(store.current.pickedTradeId).toBe('cracks')
  })

  it('clears the pick, slip and work filter, shows Paving and keeps the suburb', () => {
    const store = renderStore()
    act(() => store.current.setSuburb('  Walmer '))
    act(() => store.current.pickSymptom('water'))

    act(() => store.current.clear())

    expect(store.current).toMatchObject({
      pickedTradeId: null,
      openTradeId: 'paving',
      workTradeId: null,
      symptomId: null,
      suburb: '  Walmer ',
    })
  })

  it('keeps the suburb as typed across picks, slips and tags', () => {
    const store = renderStore()
    expect(store.current.suburb).toBe('')
    act(() => store.current.setSuburb(' Ben Kamma '))

    act(() => store.current.pick('roofs'))
    act(() => store.current.pickSymptom('paint'))
    act(() => store.current.showWork(null))

    expect(store.current.suburb).toBe(' Ben Kamma ')
  })
})
