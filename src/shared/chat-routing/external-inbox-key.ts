// Overhedge: an external inbox principal's key. The CLI makes it and writes it to the owner's key
// file; the host keeps only its hash. See OVERHEDGE.md, "External inbox".
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'

export function newPrincipalKey(): string {
  return `oxk_${randomBytes(32).toString('base64url')}`
}

export function principalKeyHash(key: string): string {
  return createHash('sha256').update(`overhedge-external-inbox-key\n${key}`).digest('hex')
}

/** Constant-time: a wrong key tells nothing about the right one. */
export function principalKeyMatches(key: string, storedHash: string): boolean {
  const given = Buffer.from(principalKeyHash(key), 'hex')
  const stored = Buffer.from(storedHash, 'hex')
  return given.length === stored.length && timingSafeEqual(given, stored)
}
