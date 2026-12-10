import type { Channel, Channels, Result } from '../core/contract'

declare global {
  interface Window {
    api: { invoke(channel: string, input?: unknown): Promise<Result<unknown>> }
  }
}

type Args<C extends Channel> = Channels[C]['input'] extends undefined ? [] : [Channels[C]['input']]

/** Typed call to the main process. Throws an Error whose message is already in French. */
export async function invoke<C extends Channel>(
  channel: C,
  ...args: Args<C>
): Promise<Channels[C]['output']> {
  const r = (await window.api.invoke(channel, args[0])) as Result<Channels[C]['output']>
  if (!r.ok) throw new Error(r.error)
  return r.data
}
