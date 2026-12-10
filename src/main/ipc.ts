import { ipcMain } from 'electron'
import { coreInputs, type Channel, type Channels, type Result } from '../core/contract'
import { UserError } from '../core/errors'
import { t } from '../core/texts/fr'

type Handler<C extends Channel> = (
  input: Channels[C]['input'],
) => Channels[C]['output'] | Promise<Channels[C]['output']>
const handlers = new Map<string, (input: never) => unknown>()

export function handle<C extends Channel>(channel: C, fn: Handler<C>) {
  handlers.set(channel, fn)
}

/** Single IPC entry point: every message is validated by Zod before reaching a handler. */
export function listenIpc() {
  ipcMain.handle('invoke', async (_event, channel: unknown, input: unknown): Promise<Result<unknown>> => {
    const schema = typeof channel === 'string' ? coreInputs[channel as Channel] : undefined
    const fn = typeof channel === 'string' ? handlers.get(channel) : undefined
    if (!schema || !fn) return { ok: false, error: t.errors.unexpected }
    const parsed = schema.safeParse(input)
    if (!parsed.success) return { ok: false, error: t.errors.invalidInput }
    try {
      return { ok: true, data: await (fn as (i: unknown) => unknown)(parsed.data) }
    } catch (e) {
      if (e instanceof UserError) return { ok: false, error: e.message }
      console.error(`[ipc ${channel}]`, e)
      return { ok: false, error: t.errors.unexpected }
    }
  })
}
