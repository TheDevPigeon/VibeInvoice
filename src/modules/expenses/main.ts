import { dialog, shell } from 'electron'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import type { Settings } from '../../core/settings'
import { t } from '../../core/texts/fr'
import type { Db } from '../../main/db/client'
import { storeFile, type StoredFile } from '../../main/files/attachments'
import { prepareImage } from '../../main/files/images'
import { registerIpc } from '../../main/ipc'
import { expensesInputs, type Receipt } from './contract'
import { createExpensesService } from './service'

const MAX_BYTES = 50 * 1024 * 1024
const MIME = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' } as const

export function setupExpenses(db: Db, bus: Bus, settings: () => Settings, attachmentsDir: string) {
  const svc = createExpensesService(db, bus, settings)

  /** Copies the chosen receipt into the data folder (images resized like photos, PDF as is). */
  // shortcut: a receipt picked then not saved stays in attachments/ (and its backups); add a cleanup if the folder grows.
  const chooseReceipt = async (): Promise<Receipt | null> => {
    const r = await dialog.showOpenDialog({
      properties: ['openFile'],
      filters: [{ name: t.expenses.receipt, extensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic'] }],
    })
    const path = r.filePaths[0]
    if (r.canceled || !path) return null
    const name = basename(path)
    let stored: StoredFile
    if (/\.pdf$/i.test(name)) {
      if (statSync(path).size > MAX_BYTES) throw new UserError(t.expenses.receiptTooBig(name))
      const bytes = readFileSync(path)
      if (bytes.subarray(0, 5).toString() !== '%PDF-') throw new UserError(t.expenses.receiptNotPdf(name))
      stored = storeFile(bytes, 'pdf', MIME.pdf, name, attachmentsDir)
    } else {
      const image = prepareImage(path)
      stored = storeFile(image.bytes, image.ext, image.mimeType, name, attachmentsDir)
    }
    return { file: basename(stored.relativePath), originalName: name }
  }

  /** A receipt named by the renderer must be a file this app copied (checked again here). */
  const storedReceipt = (r: Receipt): StoredFile => {
    const path = join(attachmentsDir, r.file)
    if (!existsSync(path)) throw new UserError(t.expenses.receiptMissing)
    const ext = r.file.split('.').pop() as keyof typeof MIME
    return {
      sha256: r.file.split('.')[0] ?? '',
      relativePath: `attachments/${r.file}`,
      mimeType: MIME[ext],
      sizeBytes: statSync(path).size,
      originalName: r.originalName,
    }
  }

  registerIpc(expensesInputs, {
    'expenses.year': ({ year }) => svc.year(year),
    'expenses.save': (input) => svc.record(input, input.receipt ? storedReceipt(input.receipt) : null),
    'expenses.cancel': ({ id }) => (svc.cancel(id), null),
    'expenses.chooseReceipt': chooseReceipt,
    'expenses.openReceipt': async ({ file }) => {
      const error = await shell.openPath(join(attachmentsDir, file))
      if (error) throw new UserError(error)
      return null
    },
    'expenses.categories': () => svc.categories(),
    'categories.save': ({ id, name }) => svc.saveCategory(id, name),
    'categories.archive': ({ id, archived }) => svc.archiveCategory(id, archived),
  })
  return svc
}
