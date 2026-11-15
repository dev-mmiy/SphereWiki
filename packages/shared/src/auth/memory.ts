import type { AuthProvider, Session } from "./types"

/**
 * Dev/test auth provider with a fixed session + bearer. WorkOS AuthKit implements `AuthProvider`
 * for real (AD-3); `localAuth` uses this with a null bearer (the open, token-less local join).
 * `authHeader` is the bearer the server's `POST /sync-token` verifies; null in local/open mode.
 */
export function createMemoryAuth(
  session: Session | null = null,
  authHeader: string | null = null,
): AuthProvider {
  return { session: () => session, authHeader: () => authHeader }
}
