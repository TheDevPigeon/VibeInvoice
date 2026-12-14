import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import type { Settings } from '../../../core/settings'
import { invoke } from '../../../renderer/api'
import { attachmentUrl } from '../../../shared/attachmentUrl'
import { centsToInput, formatCents, parseDollars } from '../../../shared/money'
import { documentTotals, lineTotals, parsePercent, percentToInput, type TaxRates } from '../../../shared/tax'
import { customerLabel, type Customer, type Vehicle } from '../../customers/contract'
import type { Package, Service, ServiceLine } from '../../services/contract'
import type { DocumentInput, Kind, Line, LineInput } from '../contract'

const d = t.documents

/** A line as typed: amounts stay text until saved. */
type EditLine = {
  key: string
  serviceId: string | null
  description: string
  quantity: number
  price: string
  discountType: 'amount' | 'percent' | null
  discount: string
  taxable: boolean
}

const fromLine = (l: Omit<Line, 'lineTotalCents'>): EditLine => ({
  key: crypto.randomUUID(),
  serviceId: l.serviceId,
  description: l.description,
  quantity: l.quantity,
  price: centsToInput(l.unitPriceCents),
  discountType: l.discountType,
  discount:
    l.discountType === 'percent'
      ? percentToInput(l.discountValue)
      : l.discountType === 'amount'
        ? centsToInput(l.discountValue)
        : '',
  taxable: l.taxable,
})
const fromService = (l: ServiceLine): EditLine => fromLine({ ...l, discountType: null, discountValue: 0 })

/** Typed line → line to save; a message if an amount is invalid. */
function toLine(l: EditLine, n: number): LineInput | string {
  const unitPriceCents = parseDollars(l.price)
  if (unitPriceCents === null) return d.priceInvalid(n)
  let discountValue = 0
  if (l.discountType) {
    const v = l.discountType === 'percent' ? parsePercent(l.discount) : parseDollars(l.discount)
    if (v === null) return d.discountInvalid(n)
    discountValue = v
  }
  return {
    serviceId: l.serviceId,
    description: l.description,
    quantity: l.quantity,
    unitPriceCents,
    discountType: l.discountType,
    discountValue,
    taxable: l.taxable,
  }
}

export type EditorValue = {
  id: string
  kind: Kind
  customerId: string | null
  vehicleId: string | null
  notes: string
  lines: Omit<Line, 'lineTotalCents'>[]
}

export function Editor(props: {
  value: EditorValue
  rates: TaxRates | 'missing'
  busy: boolean
  /** Saves; `finalize` asks to finalize right after. */
  onSave: (input: DocumentInput, finalize: boolean) => void
  onError: (message: string) => void
}) {
  const fixedCustomer = props.value.kind === 'credit_note'
  const [customerId, setCustomerId] = useState(props.value.customerId)
  const [customer, setCustomer] = useState<{ customer: Customer; vehicles: Vehicle[] } | null>(null)
  const [vehicleId, setVehicleId] = useState(props.value.vehicleId)
  const [notes, setNotes] = useState(props.value.notes)
  const [lines, setLines] = useState(() => props.value.lines.map(fromLine))
  const [services, setServices] = useState<Service[]>([])
  const [packages, setPackages] = useState<Package[]>([])
  const [settings, setSettings] = useState<Settings | null>(null)

  useEffect(() => {
    invoke('settings.get').then(setSettings, (e: Error) => props.onError(e.message))
    invoke('services.list', { archived: false }).then(setServices, (e: Error) => props.onError(e.message))
    invoke('packages.list', { archived: false }).then(setPackages, (e: Error) => props.onError(e.message))
  }, [])
  useEffect(() => {
    if (customerId)
      invoke('customers.get', { id: customerId }).then(setCustomer, (e: Error) => props.onError(e.message))
  }, [customerId])

  const sizeId = customer?.vehicles.find((v) => v.id === vehicleId)?.sizeId ?? null
  const setLine = (key: string, patch: Partial<EditLine>) =>
    setLines(lines.map((l) => (l.key === key ? { ...l, ...patch } : l)))
  const add = (more: ServiceLine[]) => setLines([...lines, ...more.map(fromService)])

  // Live totals: an amount still being typed counts as 0.
  const preview = lines.map((l) => {
    const r = toLine(l, 0)
    return typeof r === 'string' ? { ...l, unitPriceCents: 0, discountType: null, discountValue: 0 } : r
  })
  const rates = props.rates === 'missing' ? null : props.rates
  const totals = documentTotals(preview, rates)
  const lineAmounts = preview.map((l) => lineTotals(l).totalCents)

  const submit = (finalize: boolean) => {
    if (!customerId) return props.onError(d.chooseCustomer)
    const parsed: LineInput[] = []
    for (const [i, l] of lines.entries()) {
      const r = toLine(l, i + 1)
      if (typeof r === 'string') return props.onError(r)
      parsed.push(r)
    }
    props.onSave(
      { id: props.value.id, kind: props.value.kind, customerId, vehicleId, notes, lines: parsed },
      finalize,
    )
  }

  const kind = d.kinds[props.value.kind]
  const company = settings?.company
  const contact = (c: { email: string; phone: string; address: string }) =>
    [c.email, c.phone, c.address].filter(Boolean).join('\n')
  const terms = settings?.paymentTermsDays ? d.termsDays(settings.paymentTermsDays) : d.termsNow

  return (
    <div className="space-y-4">
      <div className="paper">
        <header className="flex items-center justify-between gap-6 rounded-t-2xl bg-[#0f172a] px-4 py-6 text-slate-200 md:px-10">
          <div className="flex items-center gap-4 text-lg font-semibold">
            {settings?.logo && (
              <img
                src={attachmentUrl(settings.logo)}
                alt=""
                className="max-h-11 max-w-40 rounded-md bg-white p-0.5"
              />
            )}
            {company?.name}
          </div>
          <span className="text-xl font-medium tracking-[0.32em] text-white">{kind.toUpperCase()}</span>
        </header>

        <div className="space-y-7 px-4 py-8 md:px-10">
          {company && contact(company) && (
            <p className="text-right text-sm whitespace-pre-line text-slate-500">{contact(company)}</p>
          )}

          <div className="flex flex-wrap items-start justify-between gap-8">
            <div className="min-w-72 space-y-3 border-l-[3px] border-blue-600 pl-4">
              <p className="lbl">{props.value.kind === 'quote' ? t.pdf.quoteFor : t.pdf.billTo}</p>
              {fixedCustomer || props.value.customerId ? (
                <p className="text-lg font-semibold">
                  {customer ? customerLabel(customer.customer) : t.common.loading}
                </p>
              ) : (
                <CustomerPicker
                  onPick={(id) => {
                    setCustomerId(id)
                    setVehicleId(null)
                  }}
                />
              )}
              {customer && (
                <>
                  <p className="text-sm whitespace-pre-line text-slate-500">{contact(customer.customer)}</p>
                  <label className="flex flex-col gap-1">
                    {d.vehicle}
                    <select
                      value={vehicleId ?? ''}
                      disabled={fixedCustomer}
                      onChange={(e) => setVehicleId(e.target.value || null)}
                    >
                      <option value="">{d.noVehicle}</option>
                      {customer.vehicles
                        .filter((v) => !v.archivedAt || v.id === vehicleId)
                        .map((v) => (
                          <option key={v.id} value={v.id}>
                            {[v.year, v.make, v.model].filter(Boolean).join(' ')} —{' '}
                            {v.plate || t.vehicles.noPlate} ({v.sizeName})
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
            </div>
            <dl className="grid grid-cols-[auto_auto] items-baseline gap-x-8 gap-y-2 text-sm">
              <dt className="lbl">{t.pdf.number(kind)}</dt>
              <dd className="text-right text-slate-500">{d.numberLater}</dd>
              <dt className="lbl">{t.pdf.date}</dt>
              <dd className="text-right text-slate-500">{d.dateLater}</dd>
              {props.value.kind === 'invoice' && (
                <>
                  <dt className="lbl">{t.pdf.dueOn}</dt>
                  <dd className="text-right">{terms}</dd>
                </>
              )}
            </dl>
          </div>

          <table className="w-full text-left">
            <caption className="sr-only">{d.lines}</caption>
            <thead>
              <tr>
                <th className="w-full">{t.pdf.description}</th>
                <th>{t.pdf.quantity}</th>
                <th>{t.pdf.unitPrice}</th>
                <th className="text-right">{t.pdf.amount}</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((l, i) => (
                <tr key={l.key} className="align-top">
                  <td>
                    <input
                      aria-label={`${d.description} ${i + 1}`}
                      className="w-full"
                      value={l.description}
                      onChange={(e) => setLine(l.key, { description: e.target.value })}
                    />
                    <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-slate-500">
                      <span data-tip={d.tips.discount} className="flex items-center gap-1.5">
                        {d.discount}
                        <select
                          aria-label={`${d.discount} ${i + 1}`}
                          className="py-0.5 text-sm"
                          value={l.discountType ?? ''}
                          onChange={(e) =>
                            setLine(l.key, {
                              discountType: (e.target.value || null) as EditLine['discountType'],
                            })
                          }
                        >
                          <option value="">{d.discountNone}</option>
                          <option value="amount">{d.discountAmount}</option>
                          <option value="percent">{d.discountPercent}</option>
                        </select>
                        {l.discountType && (
                          <input
                            aria-label={`${d.discountValue} ${i + 1}`}
                            inputMode="decimal"
                            className="w-20 py-0.5 text-sm"
                            value={l.discount}
                            onChange={(e) => setLine(l.key, { discount: e.target.value })}
                          />
                        )}
                      </span>
                      <label data-tip={d.tips.taxable} className="flex items-center gap-1.5 font-normal">
                        <input
                          aria-label={`${d.taxable} ${i + 1}`}
                          type="checkbox"
                          checked={l.taxable}
                          onChange={(e) => setLine(l.key, { taxable: e.target.checked })}
                        />
                        {d.taxable}
                      </label>
                      <button
                        type="button"
                        data-tip={d.tips.remove}
                        className="danger ml-auto px-3 py-0.5 text-xs"
                        onClick={() => setLines(lines.filter((x) => x.key !== l.key))}
                      >
                        {d.remove}
                      </button>
                    </div>
                  </td>
                  <td>
                    <input
                      aria-label={`${d.quantity} ${i + 1}`}
                      type="number"
                      min={1}
                      max={9999}
                      className="w-16"
                      value={l.quantity}
                      onChange={(e) => setLine(l.key, { quantity: Number(e.target.value) })}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`${d.unitPrice} ${i + 1}`}
                      inputMode="decimal"
                      className="w-28"
                      value={l.price}
                      onChange={(e) => setLine(l.key, { price: e.target.value })}
                    />
                  </td>
                  <td className="pt-3.5 text-right font-semibold whitespace-nowrap">
                    {formatCents(lineAmounts[i] ?? 0)}
                  </td>
                </tr>
              ))}
              {lines.length === 0 && (
                <tr>
                  <td colSpan={4} className="py-6 text-center whitespace-normal text-slate-400">
                    {d.noLinesYet}
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          <div className="flex flex-wrap gap-2">
            <span data-tip={d.tips.addService}>
              <select
                aria-label={d.addService}
                value=""
                onChange={(e) =>
                  e.target.value &&
                  invoke('services.line', { serviceId: e.target.value, sizeId }).then(
                    (l) => add([l]),
                    (err: Error) => props.onError(err.message),
                  )
                }
              >
                <option value="">{d.addService}</option>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </span>
            <span data-tip={d.tips.addPackage}>
              <select
                aria-label={d.addPackage}
                value=""
                onChange={(e) =>
                  e.target.value &&
                  invoke('packages.lines', { packageId: e.target.value, sizeId }).then(add, (err: Error) =>
                    props.onError(err.message),
                  )
                }
              >
                <option value="">{d.addPackage}</option>
                {packages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </span>
            <button
              type="button"
              data-tip={d.tips.addFree}
              onClick={() =>
                setLines([
                  ...lines,
                  fromLine({
                    serviceId: null,
                    description: '',
                    quantity: 1,
                    unitPriceCents: 0,
                    discountType: null,
                    discountValue: 0,
                    taxable: true,
                  }),
                ])
              }
            >
              + {d.addFree}
            </button>
          </div>

          <div className="flex flex-wrap items-start justify-between gap-10">
            <label data-tip={d.tips.notes} className="flex min-w-64 flex-1 flex-col gap-1.5">
              <span className="lbl">{t.pdf.notes}</span>
              <textarea
                rows={3}
                placeholder={d.notesPlaceholder}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>
            <Totals totals={totals} rates={rates} />
          </div>
        </div>
      </div>

      {props.rates === 'missing' && (
        <p role="alert" className="notice mx-auto max-w-[880px]">
          {d.ratesMissing}
        </p>
      )}
      <div className="mx-auto flex max-w-[880px] justify-end gap-2">
        <button type="button" data-tip={d.tips.saveDraft} disabled={props.busy} onClick={() => submit(false)}>
          {props.busy ? t.common.saving : d.saveDraft}
        </button>
        <button
          type="button"
          className="primary"
          data-tip={d.tips.finalize}
          disabled={props.busy}
          onClick={() => confirm(d.finalizeConfirm) && submit(true)}
        >
          {d.finalize}
        </button>
      </div>
    </div>
  )
}

/** Totals of the sheet; the total sits in a dark box, like on the PDF. */
export function Totals(props: {
  totals: {
    subtotalCents: number
    discountCents: number
    tpsCents: number
    tvqCents: number
    totalCents: number
  }
  rates: TaxRates
}) {
  const { totals, rates } = props
  const row = (label: string, cents: number) => (
    <tr>
      <td className="border-0 py-1.5 text-slate-600">{label}</td>
      <td className="border-0 py-1.5 text-right whitespace-nowrap">{formatCents(cents)}</td>
    </tr>
  )
  return (
    <table aria-label={d.total} className="w-80">
      <tbody>
        {row(d.subtotal, totals.subtotalCents)}
        {totals.discountCents > 0 && row(d.discounts, -totals.discountCents)}
        {rates && row(`${d.tps} (${percentToInput(rates.tps)} %)`, totals.tpsCents)}
        {rates && row(`${d.tvq} (${percentToInput(rates.tvq)} %)`, totals.tvqCents)}
        <tr>
          <td className="rounded-l-xl border-0 bg-[#0f172a] py-3 pl-4 text-xs font-bold tracking-[0.14em] text-white uppercase">
            {d.total}
          </td>
          <td className="rounded-r-xl border-0 bg-[#0f172a] py-3 pr-4 text-right text-lg font-bold whitespace-nowrap text-white">
            {formatCents(totals.totalCents)}
          </td>
        </tr>
      </tbody>
    </table>
  )
}

export function CustomerPicker({ onPick }: { onPick: (id: string) => void }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<Customer[]>([])
  useEffect(() => {
    const timer = setTimeout(
      () =>
        invoke('customers.search', { q, archived: false, page: 0 }).then(
          (r) => setRows(r.rows),
          console.error,
        ),
      150,
    )
    return () => clearTimeout(timer)
  }, [q])
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1">
        {d.searchCustomer}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <label className="flex min-w-0 flex-col gap-1">
        {d.customer}
        <select defaultValue="" onChange={(e) => e.target.value && onPick(e.target.value)}>
          <option value="">{d.chooseCustomer}</option>
          {rows.map((c) => (
            <option key={c.id} value={c.id}>
              {customerLabel(c)}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
