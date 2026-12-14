/** node:fs, the synchronous calls the main code makes, done by the Java bridge (real files on the phone). */
import { Bytes, fromBase64, native, toBase64 } from '../native'

type Encoding = string | { encoding?: string } | undefined
const isText = (e: Encoding) => (typeof e === 'string' ? e : e?.encoding) !== undefined

export const existsSync = (path: string) => native<boolean>('fs.exists', { path })

export function readFileSync(path: string): Bytes
export function readFileSync(path: string, encoding: string | { encoding: string }): string
export function readFileSync(path: string, encoding?: Encoding): string | Bytes {
  const text = isText(encoding)
  const data = native<string>('fs.read', { path, text })
  return text ? data : fromBase64(data)
}

/** Always flushed to disk before returning (Node's `flush: true`). */
export function writeFileSync(path: string, data: string | Uint8Array) {
  native('fs.write', typeof data === 'string' ? { path, text: data } : { path, b64: toBase64(data) })
}

export const renameSync = (from: string, to: string) => native('fs.rename', { from, to })
export const copyFileSync = (from: string, to: string) => native('fs.copy', { from, to })
export const rmSync = (path: string, o: { force?: boolean; recursive?: boolean } = {}) =>
  native('fs.rm', { path, force: !!o.force, recursive: !!o.recursive })
export const mkdirSync = (path: string, o: { recursive?: boolean } = {}) =>
  native('fs.mkdir', { path, recursive: !!o.recursive })
export const readdirSync = (path: string) => native<string[]>('fs.readdir', { path })

export function statSync(path: string) {
  const s = native<{ size: number; mtimeMs: number; dir: boolean }>('fs.stat', { path })
  return {
    size: s.size,
    mtimeMs: s.mtimeMs,
    mtime: new Date(s.mtimeMs),
    isDirectory: () => s.dir,
    isFile: () => !s.dir,
  }
}

export default {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  copyFileSync,
  rmSync,
  mkdirSync,
  readdirSync,
  statSync,
}
