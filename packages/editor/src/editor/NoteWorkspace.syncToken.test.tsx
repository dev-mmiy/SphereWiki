import { asWorkspaceId, createMemoryAuth, type Session } from "@spherewiki/shared"
import { render } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { NoteWorkspace } from "./NoteWorkspace"

// Capture the args NoteWorkspace forwards to useSyncToken. useSyncToken itself is pinned
// (idle / ready-with-bearer / error) by useSyncToken.test.tsx; what belongs here is that
// NoteWorkspace threads the signed-in bearer (auth.authHeader()) into that fetch — so the
// server's POST /sync-token receives it and can mint a workspace-scoped token for the member.
const calls = vi.hoisted(() => [] as Array<[string?, string?]>)
vi.mock("../sync/useSyncToken", () => ({
  useSyncToken: vi.fn((syncUrl?: string, authHeader?: string) => {
    calls.push([syncUrl, authHeader])
    return { token: null, status: "idle" as const, error: null }
  }),
}))

afterEach(() => {
  calls.length = 0
})

describe("NoteWorkspace — bearer forward to the sync-token fetch (client M3b)", () => {
  it("forwards the signed-in bearer to useSyncToken", () => {
    const session: Session = {
      account: { id: "u1", email: "a@example.com" },
      orgId: "org1",
      memberships: [{ workspaceId: asWorkspaceId("ws1"), role: "editor" }],
    }
    render(<NoteWorkspace auth={createMemoryAuth(session, "Bearer workos-jwt")} />)
    // No sync URL in tests → the first arg is undefined; the point is the bearer is forwarded.
    expect(calls.at(-1)).toEqual([undefined, "Bearer workos-jwt"])
  })

  it("sends no bearer in local mode (the open, token-less join)", () => {
    render(<NoteWorkspace />)
    // No auth provider → no bearer; the join is open (dev:local), matching the token-less default.
    expect(calls.at(-1)?.[1]).toBeUndefined()
  })
})
