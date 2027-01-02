import { expect, it } from 'vitest'
import { shouldRedactServeStdout } from './overhedge-serve-pairing-redaction'

it('hides the pairing offer from every non-terminal serve stdout except recipe JSON', () => {
  expect(shouldRedactServeStdout(false, false)).toBe(true)
  expect(shouldRedactServeStdout(false, true)).toBe(false)
  expect(shouldRedactServeStdout(true, false)).toBe(false)
})
