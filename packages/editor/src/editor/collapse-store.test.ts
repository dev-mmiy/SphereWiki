import { describe, expect, it } from "vitest"
import { createCollapseStore } from "./collapse-store"

function memStorage() {
  const map = new Map<string, string>()
  return {
    map,
    getItem: (k: string): string | null => map.get(k) ?? null,
    setItem: (k: string, v: string): void => {
      map.set(k, v)
    },
  }
}

describe("createCollapseStore", () => {
  it("has no recorded decision for a node that was never toggled", () => {
    const store = createCollapseStore({ key: "collapse", storage: memStorage() })
    expect(store.get("ws-dev")).toBeUndefined()
    expect(store.get("ws-dev#Work")).toBeUndefined()
  })

  it("remembers an open/closed decision and persists across instances (a reload restores it)", () => {
    const storage = memStorage()
    const a = createCollapseStore({ key: "collapse", storage })
    a.setOpen("acme", true)
    a.setOpen("acme#Client", false)

    const b = createCollapseStore({ key: "collapse", storage })
    expect(b.get("acme")).toBe(true)
    expect(b.get("acme#Client")).toBe(false)
    expect(b.get("beta")).toBeUndefined() // never touched → the caller applies its own default
  })

  it("keeps distinct node decisions independent (a project vs its sub-node)", () => {
    const store = createCollapseStore({ key: "collapse", storage: memStorage() })
    store.setOpen("acme", true)
    store.setOpen("acme#Work", false)
    expect(store.get("acme")).toBe(true)
    expect(store.get("acme#Work")).toBe(false)
  })

  it("does not write when a decision already equals the value (the stored set stays minimal)", () => {
    const storage = memStorage()
    const store = createCollapseStore({ key: "collapse", storage })
    store.setOpen("acme", true)
    const afterFirst = storage.getItem("collapse")!
    store.setOpen("acme", true) // same value again
    expect(storage.getItem("collapse")).toBe(afterFirst)
  })

  it("ignores a non-boolean entry from a foreign/old blob (validated on read)", () => {
    const storage = memStorage()
    storage.map.set("collapse", JSON.stringify({ acme: "yes", beta: 5, gamma: true }))
    const store = createCollapseStore({ key: "collapse", storage })
    expect(store.get("acme")).toBeUndefined()
    expect(store.get("beta")).toBeUndefined()
    expect(store.get("gamma")).toBe(true)
  })

  it("ignores a malformed blob (a corrupt store never bricks the UI)", () => {
    const storage = memStorage()
    storage.map.set("collapse", "{not json")
    const store = createCollapseStore({ key: "collapse", storage })
    expect(store.get("acme")).toBeUndefined()
  })
})
