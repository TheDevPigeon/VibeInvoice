/** Domain events and their payloads. Modules add theirs by declaration merging. */
export interface DomainEvents {
  SettingsChanged: Record<string, never>
  BackupCompleted: { file: string }
  BackupFailed: { reason: string }
}
export type EventType = keyof DomainEvents

type Log = (type: string, module: string, payload: unknown) => void

/**
 * Synchronous bus: emit() logs to EventLog then runs every listener in the caller's transaction,
 * so a failing listener rolls the whole action back.
 */
export function createBus(log: Log) {
  const listeners = new Map<string, ((payload: never) => void)[]>()
  return {
    on<K extends EventType>(type: K, fn: (payload: DomainEvents[K]) => void) {
      listeners.set(type, [...(listeners.get(type) ?? []), fn])
    },
    emit<K extends EventType>(module: string, type: K, payload: DomainEvents[K]) {
      log(type, module, payload)
      for (const fn of listeners.get(type) ?? []) (fn as (p: DomainEvents[K]) => void)(payload)
    },
  }
}
export type Bus = ReturnType<typeof createBus>
