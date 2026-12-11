import { ipcMain } from 'electron'
import type { z } from 'zod'
import { coreInputs, type Channel, type Channels, type Inputs, type Result } from '../core/contract'
import { UserError } from '../core/errors'
import { t } from '../core/texts/fr'

type Handler<C extends Channel> = (
  input: Channels[C]['input'],
) => Channels[C]['output'] | Promise<Channels[C]['output']>
const routes = new Map<string, { input: z.ZodType; fn: (input: never) => unknown }>()

/** A module registers all its channels at once: TypeScript checks every channel has a schema and a handler. */
export function registerIpc<C extends Channel>(inputs: Inputs<C>, handlers: { [K in C]: Handler<K> }) {
  for (const channel of Object.keys(inputs) as C[]) {
    routes.set(channel, { input: inputs[channel], fn: handlers[channel] as (input: never) => unknown })
  }
}

/** Core channels, one at a time (their schemas live in core/contract.ts). */
export function handle<C extends keyof typeof coreInputs>(channel: C, fn: Handler<C>) {
  routes.set(channel, { input: coreInputs[channel], fn: fn as (input: never) => unknown })
}

/** Single IPC entry point: every message is validated by Zod before reaching a handler. */
export function listenIpc() {
  ipcMain.handle('invoke', async (_event, channel: unknown, input: unknown): Promise<Result<unknown>> => {
    const route = typeof channel === 'string' ? routes.get(channel) : undefined
    if (!route) return { ok: false, error: t.errors.unexpected }
    const parsed = route.input.safeParse(input)
    if (!parsed.success)
      return { ok: false, error: `${t.errors.invalidInput} ${parsed.error.issues[0]?.message ?? ''}` }
    try {
      return { ok: true, data: await (route.fn as (i: unknown) => unknown)(parsed.data) }
    } catch (e) {
      if (e instanceof UserError) return { ok: false, error: e.message }
      console.error(`[ipc ${channel}]`, e)
      return { ok: false, error: t.errors.unexpected }
    }
  })
}
