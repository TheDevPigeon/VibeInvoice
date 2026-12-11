import { nativeImage } from 'electron'
import { readFileSync, statSync } from 'node:fs'
import { basename } from 'node:path'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'

const MAX_EDGE = 2560
const MAX_INPUT_BYTES = 50 * 1024 * 1024

/**
 * Photo ready to store: JPEG/PNG within 2560 px kept as is; larger or other formats re-encoded as JPEG.
 * Unreadable formats are refused with a message.
 */
export function prepareImage(path: string): {
  bytes: Buffer
  ext: 'jpg' | 'png'
  mimeType: string
  name: string
} {
  const name = basename(path)
  if (statSync(path).size > MAX_INPUT_BYTES) throw new UserError(t.vehicles.photoTooBig(name))
  const image = nativeImage.createFromPath(path)
  if (image.isEmpty()) throw new UserError(t.vehicles.photoUnsupported(name))
  const { width, height } = image.getSize()
  const jpg = /\.jpe?g$/i.test(name)
  const png = /\.png$/i.test(name)
  if ((jpg || png) && Math.max(width, height) <= MAX_EDGE) {
    return {
      bytes: readFileSync(path),
      ext: jpg ? 'jpg' : 'png',
      mimeType: jpg ? 'image/jpeg' : 'image/png',
      name,
    }
  }
  const scaled =
    Math.max(width, height) <= MAX_EDGE
      ? image
      : image.resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE })
  return { bytes: scaled.toJPEG(85), ext: 'jpg', mimeType: 'image/jpeg', name }
}
