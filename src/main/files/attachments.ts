import { createHash } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from './fs'

export type StoredFile = {
  sha256: string
  relativePath: string
  mimeType: string
  sizeBytes: number
  originalName: string
}
export const ATTACHMENT_NAME = /^[a-f0-9]{64}\.(jpg|png|pdf)$/

/** Copies bytes into the data folder under their SHA-256: same content = same file, never rewritten. */
export function storeFile(
  bytes: Buffer,
  ext: string,
  mimeType: string,
  originalName: string,
  dir: string,
): StoredFile {
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const name = `${sha256}.${ext}`
  mkdirSync(dir, { recursive: true })
  if (!existsSync(join(dir, name))) writeFileAtomic(join(dir, name), bytes)
  return { sha256, relativePath: `attachments/${name}`, mimeType, sizeBytes: bytes.length, originalName }
}

/** URL the UI uses to display an attachment (served by the cea-file protocol, read-only). */
export const attachmentUrl = (relativePath: string) =>
  `cea-file://attachments/${relativePath.split('/').pop()}`
