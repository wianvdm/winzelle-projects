export interface G7Link {
  selector: string
  message: string
  shown: boolean
}

declare const scenario: {
  name: 'docket'
  state: 'load'
  expect(
    links: G7Link[],
    context: {
      press(selector: string): Promise<unknown>
      type(text: string): Promise<unknown>
      links(): Promise<G7Link[]>
    },
  ): Promise<{ selector: string; text: string; reason: string }[]>
}

export default scenario
