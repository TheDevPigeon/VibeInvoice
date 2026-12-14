import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { attachmentUrl } from '../../../shared/attachmentUrl'
import { formatDay } from '../../../shared/dates'
import { formatCents } from '../../../shared/money'
import type { TaxRates } from '../../../shared/tax'
import { customerLabel } from '../../customers/contract'
import type { Document, DocumentInput, Kind } from '../contract'
import { DocumentPayments } from '../../payments/ui/DocumentPayments'
import { documentHtml } from '../pdf'
import { Editor } from './Editor'
import { button, StatusBadge } from './labels'

const d = t.documents

/** Save (and maybe finalize) a draft, then show it. */
const useSave = () => {
  const action = useAction()
  const save = (input: DocumentInput, finalize: boolean, onDone: (doc: Document) => void) =>
    action.run(async () => {
      let doc = await invoke('documents.save', input)
      if (finalize) doc = await invoke('documents.finalize', { id: doc.id })
      onDone(doc)
      return t.common.saved
    })
  return { ...action, save }
}

export function NewDocumentPage({ kind, customerId }: { kind: Kind; customerId: string | null }) {
  const [rates, setRates] = useState<TaxRates | 'missing' | undefined>(undefined)
  const [id] = useState(() => crypto.randomUUID())
  const { busy, message, setMessage, save } = useSave()
  useEffect(() => {
    invoke('documents.taxRates').then(setRates, (e: Error) => setMessage(e.message))
  }, [setMessage])

  return (
    <div className="space-y-4">
      <a href="#/documents" className="underline">
        {d.back}
      </a>
      <h1>{kind === 'quote' ? d.newQuote : d.newInvoice}</h1>
      {message && <p role="status">{message}</p>}
      {rates !== undefined && (
        <Editor
          value={{ id, kind, customerId, vehicleId: null, notes: '', lines: [] }}
          rates={rates}
          busy={busy}
          onError={setMessage}
          onSave={(input, finalize) =>
            save(input, finalize, (doc) => {
              location.hash = `#/documents/${doc.id}`
            })
          }
        />
      )}
    </div>
  )
}

export function DocumentPage({ id }: { id: string }) {
  const [doc, setDoc] = useState<Document | null>(null)
  const { busy, message, setMessage, run, save } = useSave()
  useEffect(() => {
    invoke('documents.get', { id }).then(setDoc, (e: Error) => setMessage(e.message))
  }, [id, setMessage])

  if (!doc) return <p>{message ?? t.common.loading}</p>
  const title = `${d.kinds[doc.kind]} ${doc.number ?? ''}`
  return (
    <div className="space-y-4">
      <a href="#/documents" className="underline">
        {d.back}
      </a>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="flex flex-wrap items-center gap-3">
          {title}
          <StatusBadge doc={doc} />
          {doc.archivedAt && <span className="muted text-base font-normal">{t.services.archived}</span>}
        </h1>
        {doc.status === 'draft' && (
          <button
            disabled={busy}
            data-tip={doc.archivedAt ? undefined : d.tips.archive}
            onClick={() =>
              run(async () => setDoc(await invoke('documents.archive', { id, archived: !doc.archivedAt })))
            }
          >
            {doc.archivedAt ? d.unarchive : d.archiveDraft}
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      <Related doc={doc} />
      {doc.status === 'draft' ? (
        <Editor
          key={doc.id}
          value={doc}
          rates={doc.draftRates ?? null}
          busy={busy}
          onError={setMessage}
          onSave={(input, finalize) => save(input, finalize, setDoc)}
        />
      ) : (
        <Final doc={doc} busy={busy} run={run} onChange={setDoc} />
      )}
      <DocumentPayments
        doc={doc}
        onChange={() => invoke('documents.get', { id }).then(setDoc, (e: Error) => setMessage(e.message))}
      />
    </div>
  )
}

function Related({ doc }: { doc: Document }) {
  if (doc.related.length === 0) return null
  return (
    <p>
      {d.related} :{' '}
      {doc.related.map((r, i) => (
        <span key={r.id}>
          {i > 0 && ', '}
          <a className="underline" href={`#/documents/${r.id}`}>
            {d.kinds[r.kind]} {r.number ?? d.draftNumber}
          </a>{' '}
          ({d.statuses[r.status]})
        </span>
      ))}
    </p>
  )
}

function Final(props: {
  doc: Document
  busy: boolean
  run: (action: () => Promise<unknown>) => Promise<void>
  onChange: (doc: Document) => void
}) {
  const { doc, busy, run, onChange } = props
  const b = doc.billingSnapshot
  const tax = doc.taxSnapshot
  const email = b?.customer.email
  const company = b?.company.name ?? ''

  const logo = b?.company.logo
  return (
    <div className="space-y-4">
      <iframe
        title={d.preview}
        sandbox="allow-same-origin"
        srcDoc={documentHtml(doc, logo ? attachmentUrl(logo) : null)}
        className="paper block h-[600px] overflow-hidden border-0"
        onLoad={(e) => {
          // Fit the frame to its page (the body's height: the root's is at least the frame's own).
          // Narrower than a Letter page (816 px, a phone): shrink the page as a whole rather than squeeze it.
          const f = e.currentTarget
          const root = f.contentDocument?.documentElement
          const zoom = Math.min(1, f.clientWidth / 816)
          if (root) root.style.zoom = String(zoom)
          const h = f.contentDocument?.body.scrollHeight
          if (h) f.style.height = `${h * zoom + 48}px`
        }}
      />
      <p className="muted mx-auto max-w-[880px] text-sm">
        {d.customer} :{' '}
        <a className="underline" href={`#/customers/${doc.customerId}`}>
          {b ? customerLabel(b.customer) : doc.customerName}
        </a>
        {!tax && <> · {d.noTax}</>}
      </p>

      <div className="mx-auto flex max-w-[880px] flex-wrap items-center justify-end gap-2">
        <button
          disabled={busy}
          data-tip={d.tips.pdf}
          onClick={() => run(async () => (await invoke('documents.pdf', { id: doc.id })) && undefined)}
        >
          {d.pdf}
        </button>
        <button
          disabled={busy || !email}
          className="primary"
          data-tip={email ? d.sendHint : d.noEmail}
          onClick={() => run(async () => (await invoke('documents.send', { id: doc.id })) && undefined)}
        >
          {d.send}
        </button>
        {doc.kind === 'quote' && doc.status === 'sent' && (
          <>
            <button
              disabled={busy}
              data-tip={d.tips.accept}
              onClick={() =>
                run(async () =>
                  onChange(await invoke('documents.quoteStatus', { id: doc.id, status: 'accepted' })),
                )
              }
            >
              {d.accept}
            </button>
            <button
              disabled={busy}
              data-tip={d.tips.decline}
              onClick={() =>
                run(async () =>
                  onChange(await invoke('documents.quoteStatus', { id: doc.id, status: 'declined' })),
                )
              }
            >
              {d.decline}
            </button>
          </>
        )}
        {doc.kind === 'quote' && doc.status === 'accepted' && (
          <button
            disabled={busy}
            className={`${button} primary`}
            data-tip={d.tips.convert}
            onClick={() =>
              run(async () => {
                const invoice = await invoke('documents.convert', {
                  id: doc.id,
                  invoiceId: crypto.randomUUID(),
                })
                location.hash = `#/documents/${invoice.id}`
              })
            }
          >
            {d.convert}
          </button>
        )}
        {doc.kind === 'invoice' && doc.status !== 'cancelled' && (
          <button
            disabled={busy}
            data-tip={d.tips.creditNote}
            onClick={() =>
              run(async () => {
                const note = await invoke('documents.creditNote', {
                  invoiceId: doc.id,
                  id: crypto.randomUUID(),
                })
                location.hash = `#/documents/${note.id}`
              })
            }
          >
            {d.createCreditNote}
          </button>
        )}
      </div>
      {!email && <p className="muted mx-auto max-w-[880px] text-right text-sm">{d.noEmail}</p>}

      {doc.reminder && b && doc.dueOn && doc.number && (
        <section className="card mx-auto max-w-[880px] space-y-2">
          <h2>
            {d.reminderTitle} — {d.reminders[doc.reminder]}
          </h2>
          <label className="flex max-w-2xl flex-col gap-1">
            {d.reminderHint}
            <textarea
              readOnly
              rows={8}
              onFocus={(e) => e.target.select()}
              value={d.reminderMessage({
                customer: customerLabel(b.customer),
                number: doc.number,
                balance: formatCents(doc.balanceCents),
                dueOn: formatDay(doc.dueOn),
                company,
              })}
            />
          </label>
        </section>
      )}
    </div>
  )
}
