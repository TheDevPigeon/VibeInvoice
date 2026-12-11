import { t } from '../../core/texts/fr'
import { formatDay } from '../../shared/dates'
import { formatCents } from '../../shared/money'
import { lineTotals, percentToInput } from '../../shared/tax'
import { customerLabel } from '../customers/contract'
import type { Document } from './contract'

const p = t.pdf
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  )
const lines = (s: string) => esc(s).replace(/\n/g, '<br>')

/** Printable HTML of a finalized document (French). Everything comes from its frozen snapshots. */
export function documentHtml(doc: Document, logoDataUrl: string | null): string {
  const b = doc.billingSnapshot
  if (!b || !doc.number || !doc.issuedOn) throw new Error('Only a finalized document can be printed')
  const tax = doc.taxSnapshot
  const title = `${t.documents.kinds[doc.kind]} ${doc.number}`
  const row = (label: string, cents: number, strong = false) =>
    `<tr${strong ? ' class="total"' : ''}><td>${esc(label)}</td><td class="n">${formatCents(cents)}</td></tr>`
  const discount = (l: Document['lines'][number]) =>
    l.discountType === 'percent'
      ? `${percentToInput(l.discountValue)} %`
      : l.discountType === 'amount'
        ? formatCents(lineTotals(l).discountCents)
        : ''

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: letter; margin: 15mm; }
  body { font-family: -apple-system, "Segoe UI", Helvetica, Arial, sans-serif; font-size: 10pt; color: #111; }
  header { display: flex; justify-content: space-between; gap: 24px; }
  header img { max-height: 70px; max-width: 220px; }
  h1 { font-size: 16pt; margin: 0 0 4px; }
  .muted { color: #555; }
  .cols { display: flex; gap: 48px; margin: 18px 0; }
  table { width: 100%; border-collapse: collapse; word-break: break-word; }
  th, td { padding: 4px 6px; text-align: left; vertical-align: top; }
  thead th { border-bottom: 1px solid #333; }
  tbody td { border-bottom: 1px solid #ddd; }
  .n { text-align: right; white-space: nowrap; }
  .totals { width: 45%; margin-left: auto; margin-top: 12px; }
  .totals .total td { font-weight: bold; border-top: 1px solid #333; }
  footer { margin-top: 24px; }
</style></head><body>
<header>
  <div>
    ${logoDataUrl ? `<img src="${logoDataUrl}" alt="">` : ''}
    <div><strong>${esc(b.company.name)}</strong></div>
    <div>${lines(b.company.address)}</div>
    <div>${esc([b.company.phone, b.company.email].filter(Boolean).join(' · '))}</div>
  </div>
  <div class="n">
    <h1>${esc(title)}</h1>
    <div>${p.date} : ${formatDay(doc.issuedOn)}</div>
    ${doc.dueOn ? `<div>${p.dueOn} : ${formatDay(doc.dueOn)}</div>` : ''}
  </div>
</header>
<div class="cols">
  <div>
    <div class="muted">${doc.kind === 'quote' ? p.quoteFor : p.billTo}</div>
    <div><strong>${esc(customerLabel(b.customer))}</strong></div>
    <div>${lines(b.customer.address)}</div>
    <div>${esc([b.customer.phone, b.customer.email].filter(Boolean).join(' · '))}</div>
  </div>
  ${
    b.vehicle
      ? `<div>
    <div class="muted">${p.vehicle}</div>
    <div><strong>${esc(b.vehicle.label)}</strong></div>
    ${b.vehicle.plate ? `<div>${p.plate} : ${esc(b.vehicle.plate)}</div>` : ''}
    ${b.vehicle.vin ? `<div>${p.vin} : ${esc(b.vehicle.vin)}</div>` : ''}
  </div>`
      : ''
  }
</div>
<table>
  <thead><tr><th>${p.description}</th><th class="n">${p.quantity}</th><th class="n">${p.unitPrice}</th><th class="n">${p.discount}</th><th class="n">${p.amount}</th></tr></thead>
  <tbody>
  ${doc.lines
    .map(
      (l) =>
        `<tr><td>${lines(l.description)}${tax && !l.taxable ? ` <span class="muted">(${p.notTaxable})</span>` : ''}</td><td class="n">${l.quantity}</td><td class="n">${formatCents(l.unitPriceCents)}</td><td class="n">${discount(l)}</td><td class="n">${formatCents(l.lineTotalCents)}</td></tr>`,
    )
    .join('\n  ')}
  </tbody>
</table>
<table class="totals">
  ${row(p.subtotal, doc.subtotalCents)}
  ${doc.discountCents ? row(p.discounts, -doc.discountCents) : ''}
  ${tax ? row(p.tps(percentToInput(tax.tps.rate)), doc.tpsCents) + row(p.tvq(percentToInput(tax.tvq.rate)), doc.tvqCents) : ''}
  ${row(p.total, doc.totalCents, true)}
</table>
<footer>
  ${doc.notes ? `<p>${lines(doc.notes)}</p>` : ''}
  ${doc.kind === 'invoice' ? `<p>${doc.dueOn && doc.dueOn > doc.issuedOn ? p.termsBy(formatDay(doc.dueOn)) : p.termsNow}</p>` : ''}
  ${doc.kind === 'credit_note' && doc.related[0]?.number ? `<p>${esc(p.credits(doc.related[0].number))}</p>` : ''}
  ${tax ? `<p class="muted">${esc(p.taxNumbers(tax.tps.number, tax.tvq.number))}</p>` : ''}
</footer>
</body></html>`
}
