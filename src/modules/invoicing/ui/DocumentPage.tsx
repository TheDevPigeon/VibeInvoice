import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
import { useAction } from '../../../renderer/useAction'
import { formatDay } from '../../../shared/dates'
import { formatCents } from '../../../shared/money'
import { percentToInput, type TaxRates } from '../../../shared/tax'
import { customerLabel } from '../../customers/contract'
import type { Document, DocumentInput, Kind } from '../contract'
import { DocumentPayments } from '../../payments/ui/DocumentPayments'
import { Editor, Totals } from './Editor'
import { button, statusLabel } from './labels'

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
      <h1 className="text-2xl font-semibold">{kind === 'quote' ? d.newQuote : d.newInvoice}</h1>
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
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">
          {title}
          <span
            className={`ml-3 text-base ${doc.overdue ? 'text-red-700 dark:text-red-400' : 'text-neutral-500'}`}
          >
            ({statusLabel(doc)}
            {doc.archivedAt && ` · ${t.services.archived}`})
          </span>
        </h1>
        {doc.status === 'draft' && (
          <button
            disabled={busy}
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-8">
        <div>
          <p className="text-neutral-500">{d.customer}</p>
          <p>
            <a className="underline" href={`#/customers/${doc.customerId}`}>
              {b ? customerLabel(b.customer) : doc.customerName}
            </a>
          </p>
        </div>
        {b?.vehicle && (
          <div>
            <p className="text-neutral-500">{d.vehicle}</p>
            <p>
              {b.vehicle.label} {b.vehicle.plate && `— ${b.vehicle.plate}`}
            </p>
          </div>
        )}
        {doc.issuedOn && (
          <div>
            <p className="text-neutral-500">{d.issuedOn}</p>
            <p>{formatDay(doc.issuedOn)}</p>
          </div>
        )}
        {doc.dueOn && (
          <div>
            <p className="text-neutral-500">{d.dueOn}</p>
            <p>{formatDay(doc.dueOn)}</p>
          </div>
        )}
      </div>

      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-700">
            <th>{d.description}</th>
            <th className="text-right">{d.quantity}</th>
            <th className="text-right">{d.unitPrice}</th>
            <th className="text-right">{d.discount}</th>
            <th className="text-right">{d.lineTotal}</th>
          </tr>
        </thead>
        <tbody>
          {doc.lines.map((l, i) => (
            <tr key={i} className="border-b border-neutral-100 dark:border-neutral-800">
              <td className="py-1">
                {l.description}
                {tax && !l.taxable && <span className="text-neutral-500"> ({t.pdf.notTaxable})</span>}
              </td>
              <td className="text-right">{l.quantity}</td>
              <td className="text-right">{formatCents(l.unitPriceCents)}</td>
              <td className="text-right">
                {l.discountType === 'percent'
                  ? `${percentToInput(l.discountValue)} %`
                  : l.discountType === 'amount'
                    ? formatCents(l.discountValue)
                    : ''}
              </td>
              <td className="text-right">{formatCents(l.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <Totals totals={doc} rates={tax && { tps: tax.tps.rate, tvq: tax.tvq.rate }} />
      {!tax && <p className="text-sm text-neutral-500">{d.noTax}</p>}
      {doc.kind === 'invoice' && (doc.paidCents > 0 || doc.creditedCents > 0) && (
        <p>
          {d.paid} : {formatCents(doc.paidCents)} · {d.credited} : {formatCents(doc.creditedCents)} ·{' '}
          {d.balance} : {formatCents(doc.balanceCents)}
        </p>
      )}
      {doc.notes && <p className="whitespace-pre-wrap">{doc.notes}</p>}

      <div className="flex flex-wrap items-center gap-2">
        <button
          disabled={busy}
          onClick={() => run(async () => (await invoke('documents.pdf', { id: doc.id })) && undefined)}
        >
          {d.pdf}
        </button>
        <button
          disabled={busy || !email}
          title={email ? d.sendHint : d.noEmail}
          onClick={() => run(async () => (await invoke('documents.send', { id: doc.id })) && undefined)}
        >
          {d.send}
        </button>
        {doc.kind === 'quote' && doc.status === 'sent' && (
          <>
            <button
              disabled={busy}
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
            className={button}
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
      {!email && <p className="text-sm text-neutral-500">{d.noEmail}</p>}

      {doc.reminder && b && doc.dueOn && doc.number && (
        <section className="space-y-2">
          <h2 className="text-lg font-semibold">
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
