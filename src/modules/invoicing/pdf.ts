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

/**
 * Printable HTML of a finalized document (French): the PDF, and the same page shown in the app.
 * Layout of the usual Québec invoice: dark header, « Facturé à », number and dates, lines, notes and conditions,
 * totals then paid amount and balance. Everything comes from its frozen snapshots, except paid and balance (today's).
 */
export function documentHtml(doc: Document, logoUrl: string | null): string {
  const b = doc.billingSnapshot
  if (!b || !doc.number || !doc.issuedOn) throw new Error('Only a finalized document can be printed')
  const tax = doc.taxSnapshot
  const kind = t.documents.kinds[doc.kind]
  const title = `${kind} ${doc.number}`
  const row = (label: string, cents: number, cls = '') =>
    `<tr${cls ? ` class="${cls}"` : ''}><td>${esc(label)}</td><td class="n">${formatCents(cents)}</td></tr>`
  const discount = (l: Document['lines'][number]) =>
    l.discountType === 'percent'
      ? `${percentToInput(l.discountValue)} %`
      : l.discountType === 'amount'
        ? formatCents(lineTotals(l).discountCents)
        : ''
  const hasDiscount = doc.lines.some((l) => l.discountType)
  const contact = (c: { address: string; phone: string; email: string }) =>
    [c.email, c.phone].filter(Boolean).map(esc).join('<br>') + (c.address ? `<br>${lines(c.address)}` : '')
  const conditions = [
    doc.kind === 'invoice'
      ? doc.dueOn && doc.dueOn > doc.issuedOn
        ? p.termsBy(formatDay(doc.dueOn))
        : p.termsNow
      : '',
    doc.kind === 'credit_note' && doc.related[0]?.number ? p.credits(doc.related[0].number) : '',
    tax ? p.taxNumbers(tax.tps.number, tax.tvq.number) : '',
  ].filter(Boolean)

  return `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
  @page { size: letter; margin: 12mm 0; }
  @page :first { margin-top: 0; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, "SF Pro Text", "Segoe UI", Helvetica, Arial, sans-serif; font-size: 10pt; color: #0f172a; background: #fff; }
  .band { display: flex; align-items: center; justify-content: space-between; gap: 24px; padding: 22px 15mm; background: #0f172a; color: #e2e8f0; }
  .band .co { display: flex; align-items: center; gap: 14px; font-size: 15pt; font-weight: 600; }
  .band img { max-height: 46px; max-width: 160px; background: #fff; border-radius: 6px; padding: 3px; }
  .band .kind { font-size: 17pt; letter-spacing: 0.32em; font-weight: 500; color: #fff; }
  .page { padding: 8mm 15mm 0; }
  .contact { text-align: right; color: #64748b; line-height: 1.6; }
  .lbl { font-size: 8pt; font-weight: 700; letter-spacing: 0.16em; text-transform: uppercase; color: #2563eb; }
  .head { display: flex; align-items: flex-start; justify-content: space-between; gap: 32px; margin: 18px 0 26px; }
  .billto { border-left: 3px solid #2563eb; padding: 2px 0 2px 16px; line-height: 1.6; }
  .billto .name { font-size: 13pt; font-weight: 600; margin: 4px 0 2px; }
  .muted { color: #64748b; }
  .meta td { padding: 3px 0 3px 22px; vertical-align: baseline; }
  .meta td.v { text-align: right; font-size: 11pt; }
  table { border-collapse: collapse; word-break: break-word; }
  .lines { width: 100%; }
  .lines th { background: #eef3fe; color: #1e3a8a; font-size: 8pt; letter-spacing: 0.14em; text-transform: uppercase; text-align: left; padding: 10px 12px; }
  .lines th:first-child { border-radius: 8px 0 0 8px; }
  .lines th:last-child { border-radius: 0 8px 8px 0; }
  .lines td { padding: 10px 12px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  .lines td.amount { font-weight: 600; }
  .n { text-align: right; white-space: nowrap; }
  .lines th.n { text-align: right; }
  .bottom { display: flex; justify-content: space-between; gap: 40px; margin-top: 22px; break-inside: avoid; }
  .bottom .left { flex: 1; }
  .bottom .left p { margin: 4px 0 14px; color: #334155; }
  .totals { width: 46%; }
  .totals td { padding: 5px 12px; }
  .totals .total td { background: #0f172a; color: #fff; font-size: 13pt; font-weight: 700; padding: 12px; }
  /* The shadow fills the hairline the PDF renderer leaves between the two dark cells. */
  .totals .total td:first-child { border-radius: 8px 0 0 8px; letter-spacing: 0.14em; font-size: 9pt; text-transform: uppercase; box-shadow: 2px 0 0 #0f172a; }
  .totals .total td:last-child { border-radius: 0 8px 8px 0; }
  .totals .gap td { padding-top: 12px; }
  .totals .due td { font-weight: 700; border-top: 1px solid #cbd5e1; }
</style></head><body>
<div class="band">
  <div class="co">${logoUrl ? `<img src="${logoUrl}" alt="">` : ''}<span>${esc(b.company.name)}</span></div>
  <div class="kind">${esc(kind.toUpperCase())}</div>
</div>
<div class="page">
  <div class="contact">${contact(b.company)}</div>
  <div class="head">
    <div class="billto">
      <div class="lbl">${doc.kind === 'quote' ? p.quoteFor : p.billTo}</div>
      <div class="name">${esc(customerLabel(b.customer))}</div>
      <div class="muted">${contact(b.customer)}</div>
      ${
        b.vehicle
          ? `<div style="margin-top:6px"><strong>${p.vehicle} :</strong> ${esc(b.vehicle.label)}${b.vehicle.plate ? ` · ${p.plate} : ${esc(b.vehicle.plate)}` : ''}${b.vehicle.vin ? ` · ${p.vin} : ${esc(b.vehicle.vin)}` : ''}</div>`
          : ''
      }
    </div>
    <table class="meta">
      <tr><td class="lbl">${esc(p.number(kind))}</td><td class="v"><strong>${esc(doc.number)}</strong></td></tr>
      <tr><td class="lbl">${p.date}</td><td class="v">${formatDay(doc.issuedOn)}</td></tr>
      ${doc.dueOn ? `<tr><td class="lbl">${p.dueOn}</td><td class="v">${formatDay(doc.dueOn)}</td></tr>` : ''}
    </table>
  </div>
  <table class="lines">
    <thead><tr><th>${p.description}</th><th class="n">${p.quantity}</th><th class="n">${p.unitPrice}</th>${hasDiscount ? `<th class="n">${p.discount}</th>` : ''}<th class="n">${p.amount}</th></tr></thead>
    <tbody>
    ${doc.lines
      .map(
        (l) =>
          `<tr><td>${lines(l.description)}${tax && !l.taxable ? ` <span class="muted">(${p.notTaxable})</span>` : ''}</td><td class="n">${l.quantity}</td><td class="n">${formatCents(l.unitPriceCents)}</td>${hasDiscount ? `<td class="n">${discount(l)}</td>` : ''}<td class="n amount">${formatCents(l.lineTotalCents)}</td></tr>`,
      )
      .join('\n    ')}
    </tbody>
  </table>
  <div class="bottom">
    <div class="left">
      ${doc.notes ? `<div class="lbl">${p.notes}</div><p>${lines(doc.notes)}</p>` : ''}
      ${conditions.length ? `<div class="lbl">${p.conditions}</div><p>${conditions.map(esc).join('<br>')}</p>` : ''}
    </div>
    <table class="totals">
      ${row(p.subtotal, doc.subtotalCents)}
      ${doc.discountCents ? row(p.discounts, -doc.discountCents) : ''}
      ${tax ? row(p.tps(percentToInput(tax.tps.rate)), doc.tpsCents) + row(p.tvq(percentToInput(tax.tvq.rate)), doc.tvqCents) : ''}
      ${row(p.total, doc.totalCents, 'total')}
      ${
        doc.kind === 'invoice'
          ? row(p.paid, doc.paidCents, 'gap') +
            (doc.creditedCents ? row(p.credited, doc.creditedCents) : '') +
            row(p.balance, doc.balanceCents, 'due')
          : ''
      }
    </table>
  </div>
</div>
</body></html>`
}
