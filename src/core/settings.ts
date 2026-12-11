import { z } from 'zod'

const TaxRate = z.object({
  code: z.enum(['TPS', 'TVQ']),
  /** Thousandths of a percent: 9,975 % = 9975. Never hard-coded: entered in Settings. */
  rate: z.number().int().min(0).max(100_000),
  effectiveFrom: z.iso.date(),
})

const Tax = z
  .object({
    /** Off by default: no tax computed or shown until registration. */
    registered: z.boolean(),
    effectiveFrom: z.union([z.literal(''), z.iso.date()]),
    tpsNumber: z.string().trim().max(50),
    tvqNumber: z.string().trim().max(50),
    rates: z.array(TaxRate).max(100),
  })
  .refine((t) => !t.registered || (t.effectiveFrom && t.tpsNumber && t.tvqNumber), {
    message: 'Pour activer les taxes, indique la date d’entrée en vigueur et tes numéros de TPS et de TVQ.',
  })
  .refine(
    (t) =>
      !t.registered ||
      (['TPS', 'TVQ'] as const).every((code) =>
        t.rates.some((r) => r.code === code && r.effectiveFrom <= t.effectiveFrom),
      ),
    { message: 'Pour activer les taxes, ajoute un taux de TPS et un taux de TVQ en vigueur à cette date.' },
  )

export const SettingsSchema = z.object({
  company: z.object({
    name: z.string().trim().max(200),
    address: z.string().trim().max(500),
    phone: z.string().trim().max(50),
    email: z.union([z.literal(''), z.email()]),
  }),
  /** Attachment file name (sha256.ext) of the logo; '' = none (a settings value is never SQL NULL). */
  logo: z.union([z.literal(''), z.string().regex(/^[a-f0-9]{64}\.(jpg|png)$/)]),
  tax: Tax,
  invoicePrefix: z.string().trim().max(10),
  paymentTermsDays: z.number().int().min(0).max(365),
  smallSupplierThresholdCents: z.number().int().min(0),
  backupKeep: z.number().int().min(1).max(365),
})
export type Settings = z.infer<typeof SettingsSchema>

export const defaultSettings: Settings = {
  company: { name: '', address: '', phone: '', email: '' },
  logo: '',
  tax: { registered: false, effectiveFrom: '', tpsNumber: '', tvqNumber: '', rates: [] },
  invoicePrefix: '',
  paymentTermsDays: 0,
  smallSupplierThresholdCents: 3_000_000,
  backupKeep: 30,
}
