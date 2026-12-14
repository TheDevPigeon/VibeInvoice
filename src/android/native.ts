/**
 * The Java side (android/app/.../Bridge.java) answers synchronously: the desktop main code it serves is synchronous
 * (better-sqlite3, node:fs). Each call sends JSON and gets back `{ value }` or `{ error, code, sqlite }`.
 * Long operations (pickers, PDF) answer later through `__ceaResolve`.
 */
type Answer = { value?: unknown; error?: string; code?: string; sqlite?: boolean }
type Native = {
  call(method: string, json: string): string
  callAsync(method: string, json: string, id: number): void
}

declare global {
  interface Window {
    CeaNative: Native
    __ceaResolve: (id: number, json: string) => void
  }
}

/** A native failure with Node's error shape (`code`), so files/fs.ts turns it into the same French messages. */
export class NativeError extends Error {
  code?: string
  constructor(answer: Answer) {
    super(answer.error)
    this.code = answer.code
  }
}
/** SQLite failures: backup.ts tells a damaged file apart with `instanceof Database.SqliteError`. */
export class SqliteError extends NativeError {}

const unwrap = (json: string): unknown => {
  const answer = JSON.parse(json) as Answer
  if (answer.error === undefined) return answer.value
  throw answer.sqlite ? new SqliteError(answer) : new NativeError(answer)
}

export const native = <T>(method: string, args: object = {}): T =>
  unwrap(window.CeaNative.call(method, JSON.stringify(args))) as T

let nextId = 0
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: unknown) => void }>()
window.__ceaResolve = (id, json) => {
  const p = pending.get(id)
  pending.delete(id)
  try {
    p?.resolve(unwrap(json))
  } catch (e) {
    p?.reject(e)
  }
}

export const nativeAsync = <T>(method: string, args: object = {}): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const id = ++nextId
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject })
    window.CeaNative.callAsync(method, JSON.stringify(args), id)
  })

/** Node's Buffer, as much as the main code uses: bytes whose toString() decodes UTF-8 or encodes base64. */
export class Bytes extends Uint8Array {
  override toString(encoding?: string): string {
    return encoding === 'base64' ? toBase64(this) : new TextDecoder().decode(this)
  }
}

export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}

export function fromBase64(b64: string): Bytes {
  const s = atob(b64)
  const bytes = new Bytes(s.length)
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i)
  return bytes
}

/** Bytes cross the bridge as `{ $b64 }`. */
export type Wire = { $b64: string }
export const isWire = (v: unknown): v is Wire => typeof v === 'object' && v !== null && '$b64' in v
