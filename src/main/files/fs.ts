import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { UserError } from '../../core/errors'
import { t } from '../../core/texts/fr'

/** Write to a temp file, flush to disk, then rename: a crash never leaves a half-written file. */
export function writeFileAtomic(file: string, data: string | Buffer) {
  const tmp = `${file}.tmp`
  try {
    writeFileSync(tmp, data, { flush: true })
    renameSync(tmp, file)
  } catch (e) {
    rmSync(tmp, { force: true })
    throw toUserError(e)
  }
}

/** Turns disk errors into a clear French message; anything else is rethrown untouched. */
export function toUserError(e: unknown): unknown {
  const code = (e as NodeJS.ErrnoException | null)?.code
  if (code === 'ENOSPC') return new UserError(t.errors.diskFull)
  if (code === 'ENOENT') return new UserError(t.backup.folderMissing)
  if (code === 'EACCES' || code === 'EPERM') return new UserError(t.errors.noAccess)
  return e
}
