export interface G7Text {
  selector: string
  text: string
  shown: boolean
}

export interface G7Link {
  selector: string
  message: string
  shown: boolean
}

declare const scenario: {
  name: 'preview'
  state: 'load'
  sizes: number[]
  expect(
    links: G7Link[],
    context: {
      size: number
      press(selector: string): Promise<unknown>
      type(text: string): Promise<unknown>
      links(): Promise<G7Link[]>
      texts(selector: string): Promise<G7Text[]>
    },
  ): Promise<{ selector: string; text: string; reason: string }[]>
}

export default scenario
