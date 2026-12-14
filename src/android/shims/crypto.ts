/** node:crypto: SHA-256 only (attachment names, sync fingerprints, migrations), computed by Java. */
import { native, toBase64 } from '../native'

export function createHash(algorithm: 'sha256') {
  const parts: Uint8Array[] = []
  const hash = {
    update(data: string | Uint8Array) {
      parts.push(typeof data === 'string' ? new TextEncoder().encode(data) : data)
      return hash
    },
    digest() {
      const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
      let at = 0
      for (const p of parts) {
        all.set(p, at)
        at += p.length
      }
      return native<string>('hash.sha256', { algorithm, b64: toBase64(all) })
    },
  }
  return hash
}

export default { createHash }
