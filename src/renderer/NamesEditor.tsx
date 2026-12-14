import { useEffect, useState } from 'react'
import { t } from '../core/texts/fr'
import { useAction } from './useAction'

type Item = { id: string; name: string; archivedAt: string | null }

/** An editable list of names (vehicle sizes, expense categories): add, rename, remove (archive), restore. */
export function NamesEditor(props: {
  title: string
  note: string
  nameLabel: string
  addLabel: string
  load: () => Promise<Item[]>
  save: (id: string, name: string) => Promise<Item[]>
  archive: (id: string, archived: boolean) => Promise<Item[]>
  /** Called with the new list after each change. */
  onChange?: (items: Item[]) => void
}) {
  const s = t.services
  const [items, setItemsState] = useState<Item[]>([])
  const [names, setNames] = useState<Record<string, string>>({})
  const [newName, setNewName] = useState('')
  const { busy, message, setMessage, run } = useAction()
  const setItems = (list: Item[]) => {
    setItemsState(list)
    props.onChange?.(list)
  }

  useEffect(() => {
    props.load().then(setItems, (e: Error) => setMessage(e.message))
  }, [])

  const save = (id: string, name: string) =>
    run(async () => {
      setItems(await props.save(id, name))
      return t.common.saved
    })

  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold">{props.title}</h2>
      <p className="text-sm muted">{props.note}</p>
      {message && <p role="status">{message}</p>}
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={item.id} className="flex items-center gap-2">
            <input
              aria-label={props.nameLabel}
              className="min-w-0"
              value={names[item.id] ?? item.name}
              onChange={(e) => setNames({ ...names, [item.id]: e.target.value })}
            />
            <button disabled={busy} onClick={() => save(item.id, names[item.id] ?? item.name)}>
              {s.rename}
            </button>
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  setItems(await props.archive(item.id, !item.archivedAt))
                })
              }
            >
              {item.archivedAt ? s.restore : s.remove}
            </button>
            {item.archivedAt && <span className="text-amber-700">({s.archived})</span>}
          </li>
        ))}
      </ul>
      <form
        className="flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void save(crypto.randomUUID(), newName).then(() => setNewName(''))
        }}
      >
        <input
          aria-label={props.nameLabel}
          className="min-w-0"
          placeholder={props.nameLabel}
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
        />
        <button type="submit" disabled={busy}>
          {props.addLabel}
        </button>
      </form>
    </section>
  )
}
