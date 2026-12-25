import { hash, verify, Algorithm } from '@node-rs/argon2'
import { randomBytes, createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { SignJWT, jwtVerify } from 'jose'
import type { Account } from '@krikbuzz/shared'
export const secret = () => randomBytes(32).toString('base64url')
export const digest = (s: string) => createHash('sha256').update(s).digest('hex')
export const passwordHash = (s: string) =>
  hash(s, { algorithm: Algorithm.Argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 })
export const checkPassword = (encoded: string, value: string) => verify(encoded, value)
export function signingKey() {
  const path = process.env.SIGNING_KEY_FILE || '.session-key'
  if (!process.env.JWT_SECRET) {
    try {
      writeFileSync(path, secret(), { flag: 'wx', mode: 0o600 })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  const key = Buffer.from(process.env.JWT_SECRET || readFileSync(path, 'utf8').trim())
  if (key.byteLength < 32) throw Error('A signing key of at least 32 random bytes is required')
  return key
}
const alg = 'HS256',
  issuer = 'krikbuzz-api',
  audience = 'krikbuzz-web'
export function signAccess(key: Uint8Array, user: Account, sid: string, ttl = 900) {
  return new SignJWT({ sid, role: user.role })
    .setProtectedHeader({ alg, typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
    .sign(key)
}
export async function readAccess(key: Uint8Array, authorization?: string) {
  if (!authorization?.startsWith('Bearer ')) return null
  try {
    const { payload } = await jwtVerify(authorization.slice(7), key, {
      algorithms: [alg],
      issuer,
      audience,
      requiredClaims: ['sub', 'exp', 'sid', 'iat'],
    })
    return payload.sub && typeof payload.sid === 'string'
      ? { id: payload.sub, sid: payload.sid }
      : null
  } catch {
    return null
  }
}
