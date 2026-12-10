import { z } from 'zod'

export const SettingsSchema = z.object({
  company: z.object({
    name: z.string().trim().max(200),
    address: z.string().trim().max(500),
    phone: z.string().trim().max(50),
    email: z.union([z.literal(''), z.email()]),
  }),
  invoicePrefix: z.string().trim().max(10),
  paymentTermsDays: z.number().int().min(0).max(365),
  smallSupplierThresholdCents: z.number().int().min(0),
  backupKeep: z.number().int().min(1).max(365),
})
export type Settings = z.infer<typeof SettingsSchema>

export const defaultSettings: Settings = {
  company: { name: '', address: '', phone: '', email: '' },
  invoicePrefix: '',
  paymentTermsDays: 0,
  smallSupplierThresholdCents: 3_000_000,
  backupKeep: 30,
}
