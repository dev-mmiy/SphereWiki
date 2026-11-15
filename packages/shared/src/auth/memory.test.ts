import { describe, expect, it } from "vitest"
import { asWorkspaceId } from "../types"
import { createMemoryAuth } from "./memory"
import type { Session } from "./types"

describe("memory auth", () => {
  it("returns the configured session, or null when signed out", () => {
    expect(createMemoryAuth().session()).toBeNull()

    const session: Session = {
      account: { id: "u1", email: "a@example.com" },
      orgId: "org1",
      memberships: [{ workspaceId: asWorkspaceId("ws1"), role: "admin" }],
    }
    expect(createMemoryAuth(session).session()).toBe(session)
  })

  it("exposes the bearer via authHeader — null in local/open mode, the token when signed in", () => {
    // Local / open mode has no remote identity, so there is no bearer to forward to POST /sync-token
    // (the join is open, matching `dev:local`). A signed-in provider supplies one.
    expect(createMemoryAuth().authHeader()).toBeNull()
    expect(createMemoryAuth(null, "Bearer workos-jwt").authHeader()).toBe("Bearer workos-jwt")
  })
})
