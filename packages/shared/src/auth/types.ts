import type { WorkspaceId } from "../types"

export type Role = "admin" | "editor" | "viewer"

export interface Account {
  readonly id: string
  readonly email: string
}

export interface Membership {
  readonly workspaceId: WorkspaceId
  readonly role: Role
}

export interface Session {
  readonly account: Account
  readonly orgId: string
  readonly memberships: readonly Membership[]
}

/**
 * The identity boundary (control plane, AD-3). WorkOS AuthKit implements this in
 * production; a dev stub backs tests. The data plane never forges these.
 */
export interface AuthProvider {
  /** The current session, or null when signed out. */
  session(): Session | null
  /**
   * The bearer this provider presents to the server's `POST /sync-token` endpoint so the server
   * can verify it and mint a workspace-scoped sync token for the member (M3b). In local / open mode
   * there is no remote identity, so this is null and the join is open (token-less, matching
   * `dev:local`); a signed-in provider (WorkOS AuthKit) returns its session token for the server to
   * verify. The CLIENT never picks a workspace — the server decides, by verifying this bearer.
   */
  authHeader(): string | null
}
