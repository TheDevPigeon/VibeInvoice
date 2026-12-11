import { Notification, shell } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Bus } from '../../core/bus'
import { UserError } from '../../core/errors'
import type { Job } from '../../core/scheduler'
import { t } from '../../core/texts/fr'
import type { Db } from '../../main/db/client'
import { printToPdf } from '../../main/files/pdf'
import { registerIpc } from '../../main/ipc'
import { formatCents } from '../../shared/money'
import { customerLabel } from '../customers/contract'
import { invoicingInputs } from './contract'
import { documentHtml } from './pdf'
import { createInvoicingService, type InvoicingDeps } from './service'

type Files = {
  attachmentsDir: string
  tmpDir: string
  /** The PDF folder of this computer; asks for one if none is chosen yet. Null if the person cancels. */
  pdfDir: () => Promise<string | null>
}

export function setupInvoicing(db: Db, bus: Bus, deps: InvoicingDeps, files: Files) {
  const svc = createInvoicingService(db, bus, deps)

  const writePdf = async (id: string) => {
    const doc = svc.get(id)
    const logo = doc.billingSnapshot?.company.logo
    const logoUrl = logo
      ? `data:image/${logo.endsWith('.png') ? 'png' : 'jpeg'};base64,${readFileSync(join(files.attachmentsDir, logo)).toString('base64')}`
      : null
    const html = documentHtml(doc, logoUrl)
    const dir = await files.pdfDir()
    if (!dir) return null
    const name = `${t.documents.kinds[doc.kind]} ${doc.number ?? ''}.pdf`.replace(/[\\/:*?"<>|]/g, '-')
    const file = join(dir, name)
    await printToPdf(html, file, files.tmpDir)
    return { doc, file }
  }

  registerIpc(invoicingInputs, {
    'documents.list': (f) => svc.list(f),
    'documents.get': ({ id }) => svc.get(id),
    'documents.save': (input) => svc.save(input),
    'documents.finalize': ({ id }) => svc.finalize(id),
    'documents.archive': ({ id, archived }) => svc.archive(id, archived),
    'documents.quoteStatus': ({ id, status }) => svc.quoteStatus(id, status),
    'documents.convert': ({ id, invoiceId }) => svc.convert(id, invoiceId),
    'documents.creditNote': ({ invoiceId, id }) => svc.creditNote(invoiceId, id),
    'documents.taxRates': () => svc.taxRates(),
    'documents.search': ({ q }) => svc.search(q),
    'documents.pdf': async ({ id }) => {
      const r = await writePdf(id)
      if (!r) return null
      const error = await shell.openPath(r.file)
      if (error) throw new UserError(error)
      return r.file
    },
    // Opens the default mail app with a prefilled message and shows the PDF to attach. Nothing is sent automatically.
    'documents.send': async ({ id }) => {
      const email = svc.get(id).billingSnapshot?.customer.email
      if (!email) throw new UserError(t.documents.noEmail)
      const r = await writePdf(id)
      if (!r) return null
      const b = r.doc.billingSnapshot
      const kind = t.documents.kinds[r.doc.kind]
      const number = r.doc.number ?? ''
      const company = b?.company.name ?? ''
      const subject = t.documents.emailSubject(kind, number, company)
      const body = t.documents.emailBody({
        customer: b ? customerLabel(b.customer) : '',
        kind,
        number,
        total: formatCents(r.doc.totalCents),
        company,
      })
      shell.showItemInFolder(r.file)
      await shell.openExternal(
        `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`,
      )
      return r.file
    },
  })

  const reminders: Job = {
    id: 'invoicing.reminders',
    run: () => {
      const due = svc.newReminders()
      if (due.length)
        new Notification({ title: t.app.name, body: t.documents.reminderNotification(due.length) }).show()
    },
  }
  return { svc, jobs: [reminders] }
}
