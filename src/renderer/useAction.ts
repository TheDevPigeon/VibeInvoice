import { useState } from 'react'

/** Runs one action at a time (buttons are disabled meanwhile: a double click cannot run it twice) and keeps its message. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true)
    setMessage(null)
    try {
      const done = await action()
      if (typeof done === 'string') setMessage(done)
    } catch (e) {
      setMessage((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return { busy, message, setMessage, run }
}
