import { useState, type FormEvent } from 'react'
import { t } from '../../../core/texts/fr'
import type { CustomerInput, Size, VehicleInput } from '../contract'

export const field = 'flex flex-col gap-1'
const c = t.customers
const v = t.vehicles

export function CustomerForm(props: {
  value: CustomerInput
  busy: boolean
  onSave: (c: CustomerInput) => void
}) {
  const [form, setForm] = useState(props.value)
  const set = (key: keyof CustomerInput) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    props.onSave(form)
  }
  return (
    <form onSubmit={submit} className="grid max-w-2xl grid-cols-2 gap-3">
      <label className={field}>
        {c.name}
        <input value={form.name} onChange={set('name')} autoFocus={!form.name} />
      </label>
      <label className={field}>
        {c.companyName}
        <input value={form.companyName} onChange={set('companyName')} />
      </label>
      <label className={field}>
        {c.email}
        <input type="email" value={form.email} onChange={set('email')} />
      </label>
      <label className={field}>
        {c.phone}
        <input type="tel" value={form.phone} onChange={set('phone')} />
      </label>
      <label className={`${field} col-span-2`}>
        {c.address}
        <textarea value={form.address} onChange={set('address')} />
      </label>
      <label className={`${field} col-span-2`}>
        {c.notes}
        <textarea rows={3} value={form.notes} onChange={set('notes')} />
      </label>
      <div>
        <button type="submit" disabled={props.busy}>
          {props.busy ? t.common.saving : t.common.save}
        </button>
      </div>
    </form>
  )
}

export function VehicleForm(props: {
  value: VehicleInput
  sizes: Size[]
  busy: boolean
  submitLabel: string
  onSave: (v: VehicleInput) => void
}) {
  const [form, setForm] = useState(props.value)
  const set = (key: keyof VehicleInput) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    props.onSave(form)
  }
  // Archived sizes are not offered, except the one this vehicle already has.
  const sizes = props.sizes.filter((s) => !s.archivedAt || s.id === form.sizeId)
  return (
    <form onSubmit={submit} className="grid max-w-2xl grid-cols-3 gap-3">
      <label className={field}>
        {v.make}
        <input value={form.make} onChange={set('make')} />
      </label>
      <label className={field}>
        {v.model}
        <input value={form.model} onChange={set('model')} />
      </label>
      <label className={field}>
        {v.year}
        <input
          type="number"
          min={1900}
          max={2100}
          value={form.year ?? ''}
          onChange={(e) => setForm({ ...form, year: e.target.value ? Number(e.target.value) : null })}
        />
      </label>
      <label className={field}>
        {v.color}
        <input value={form.color} onChange={set('color')} />
      </label>
      <label className={field}>
        {v.plate}
        <input value={form.plate} onChange={set('plate')} />
      </label>
      <label className={field}>
        {v.vin}
        <input value={form.vin} maxLength={17} onChange={set('vin')} />
      </label>
      <label className={field}>
        {v.size}
        <select value={form.sizeId} onChange={set('sizeId')}>
          {sizes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className={`${field} col-span-3`}>
        {v.conditionNotes}
        <textarea rows={2} value={form.conditionNotes} onChange={set('conditionNotes')} />
      </label>
      <div>
        <button type="submit" disabled={props.busy}>
          {props.busy ? t.common.saving : props.submitLabel}
        </button>
      </div>
    </form>
  )
}

export const emptyVehicle = (customerId: string, sizeId: string): VehicleInput => ({
  id: crypto.randomUUID(),
  customerId,
  make: '',
  model: '',
  year: null,
  color: '',
  plate: '',
  vin: '',
  sizeId,
  conditionNotes: '',
})
