import { useEffect, useState } from 'react'
import { t } from '../../../core/texts/fr'
import { invoke } from '../../../renderer/api'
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

  useEffect(() => {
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

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        {fixedCustomer || props.value.customerId ? (
          <p>
            {d.customer} : <strong>{customer ? customerLabel(customer.customer) : t.common.loading}</strong>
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
                    {[v.year, v.make, v.model].filter(Boolean).join(' ')} — {v.plate || t.vehicles.noPlate} (
                    {v.sizeName})
                  </option>
                ))}
            </select>
          </label>
        )}
      </div>

      <table className="w-full text-left">
        <caption className="mb-1 text-left font-semibold">{d.lines}</caption>
        <thead>
          <tr className="border-b border-neutral-200 dark:border-neutral-700">
            <th>{d.description}</th>
            <th>{d.quantity}</th>
            <th>{d.unitPrice}</th>
            <th>{d.discount}</th>
            <th>{d.taxable}</th>
            <th className="text-right">{d.lineTotal}</th>
            <th />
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
                  className="w-24"
                  value={l.price}
                  onChange={(e) => setLine(l.key, { price: e.target.value })}
                />
              </td>
              <td className="whitespace-nowrap">
                <select
                  aria-label={`${d.discount} ${i + 1}`}
                  value={l.discountType ?? ''}
                  onChange={(e) =>
                    setLine(l.key, { discountType: (e.target.value || null) as EditLine['discountType'] })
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
                    className="ml-1 w-20"
                    value={l.discount}
                    onChange={(e) => setLine(l.key, { discount: e.target.value })}
                  />
                )}
              </td>
              <td>
                <input
                  aria-label={`${d.taxable} ${i + 1}`}
                  type="checkbox"
                  checked={l.taxable}
                  onChange={(e) => setLine(l.key, { taxable: e.target.checked })}
                />
              </td>
              <td className="text-right">{formatCents(lineAmounts[i] ?? 0)}</td>
              <td>
                <button type="button" onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>
                  {d.remove}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap gap-2">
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
        <button
          type="button"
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
          {d.addFree}
        </button>
      </div>

      <Totals totals={totals} rates={rates} />
      {props.rates === 'missing' && <p role="alert">{d.ratesMissing}</p>}

      <label className="flex max-w-2xl flex-col gap-1">
        {d.notes}
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </label>

      <div className="flex gap-2">
        <button type="button" disabled={props.busy} onClick={() => submit(false)}>
          {props.busy ? t.common.saving : d.saveDraft}
        </button>
        <button
          type="button"
          disabled={props.busy}
          onClick={() => confirm(d.finalizeConfirm) && submit(true)}
        >
          {d.finalize}
        </button>
      </div>
    </div>
  )
}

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
  const row = (label: string, cents: number, strong = false) => (
    <tr className={strong ? 'font-semibold' : ''}>
      <td className="pr-6">{label}</td>
      <td className="text-right">{formatCents(cents)}</td>
    </tr>
  )
  return (
    <table aria-label={d.total} className="ml-auto">
      <tbody>
        {row(d.subtotal, totals.subtotalCents)}
        {totals.discountCents > 0 && row(d.discounts, -totals.discountCents)}
        {rates && row(`${d.tps} (${percentToInput(rates.tps)} %)`, totals.tpsCents)}
        {rates && row(`${d.tvq} (${percentToInput(rates.tvq)} %)`, totals.tvqCents)}
        {row(d.total, totals.totalCents, true)}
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
    <div className="flex items-end gap-2">
      <label className="flex flex-col gap-1">
        {d.searchCustomer}
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1">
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
