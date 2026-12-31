export const CONTROL_PARTS: string[]
export const ALL_PARTS: string[]

export function partsExpression(parts: string[]): string

export function requireParts(
  page: { evaluate: (expression: string) => Promise<unknown> },
  required: { parts: string[]; when: string },
): Promise<void>
