import { expect, it } from 'vitest'
import { sanitizeSidecarStderr } from './overhedge-sidecar-exit-detail'

it('masks tokens and URL credentials, paths and queries in the sidecar stderr', () => {
  expect(
    sanitizeSidecarStderr(
      [
        'dropped line',
        'open https://user:pw@relay.example.test/pair?code=abc',
        'auth Bearer aB3dE5fG7hJ9kL1mN3pQ5rS7tU9v',
        '',
        '----------------------------------------',
        'cannot open display'
      ].join('\n')
    )
  ).toBe(
    'open https://relay.example.test/<redacted> | auth Bearer <redacted> | ---------------------------------------- | cannot open display'
  )
})

it('masks a long token whole, with nothing of it left at the end of the line', () => {
  expect(sanitizeSidecarStderr(`key=${'aB3d'.repeat(400)}`)).toBe('<redacted>')
})
