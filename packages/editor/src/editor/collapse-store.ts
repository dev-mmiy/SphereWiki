import { resolveStorage, type StorageLike } from "../vault/local-vault"

/**
 * A small, durable UI-preference store: which tree nodes are *expanded*, so a reload resumes the
 * user's open/closed choices instead of snapping every node back to its default. Mirrors
 * `session-prefs` — localStorage-backed, scoped per app by `key` — but it stores a set of EXPLICIT
 * node decisions (id → open), never "everything open." A node the user never touched has NO entry, so
 * the caller applies its own default (a project starts collapsed, a folder starts expanded) and only a
 * deliberate toggle is remembered. Validated on read so a foreign/old blob can't push a bad shape in.
 */
export interface CollapseStore {
  /** The stored open/closed decision for a node, or `undefined` if it was never toggled. */
  get(id: string): boolean | undefined
  /** Record the open/closed decision for a node and persist. */
  setOpen(id: string, open: boolean): void
}

export interface CollapseStoreOptions {
  /** Storage key; scope per app so collapse state never co-mingles with other prefs. */
  readonly key: string
  /** Storage backend; defaults to a working window's localStorage (injectable for tests/offline). */
  readonly storage?: StorageLike
}

/** `Record<nodeId, open>` — only nodes with an EXPLICIT decision; an absent node is "untouched." */
type CollapseState = Record<string, boolean>

/** Read + validate the stored record; a missing/corrupt/foreign blob yields an empty (untouched) map. */
function parse(raw: string | null): CollapseState {
  if (raw === null) return {}
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) return {}
    const out: CollapseState = {}
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "boolean") out[k] = v
    }
    return out
  } catch {
    return {}
  }
}

export function createCollapseStore(opts: CollapseStoreOptions): CollapseStore {
  const storage = resolveStorage(opts.storage)
  let map: CollapseState = parse(storage.getItem(opts.key))

  return {
    get(id) {
      return map[id]
    },
    setOpen(id, open) {
      // Only record a DELIBERATE decision; an untouched node stays absent so the caller's default
      // (project collapsed / folder expanded) still wins. A repeat of the current value is a no-op.
      if (map[id] === open) return
      map = { ...map, [id]: open }
      storage.setItem(opts.key, JSON.stringify(map))
    },
  }
}
