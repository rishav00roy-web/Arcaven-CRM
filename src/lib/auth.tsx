"use client";

import { api } from "@convex/_generated/api";
import { useAuthActions } from "@convex-dev/auth/react";
import { ConvexError } from "convex/values";
import { useConvexAuth, useQuery } from "convex/react";
import { useCallback } from "react";

export type Member = { _id: string; email: string; fullName: string };

export type AuthState =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "not_member" }
  | { status: "ready"; member: Member };

/**
 * Login state for the whole app:
 *  - loading:    still checking
 *  - signed_out: no login
 *  - not_member: has a login but isn't on the team list (or was removed)
 *  - ready:      signed in team member
 */
export function useAuth(): { state: AuthState; signOut: () => Promise<void> } {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.team.me, isAuthenticated ? {} : "skip");
  const { signOut: convexSignOut } = useAuthActions();

  const signOut = useCallback(async () => {
    await convexSignOut();
  }, [convexSignOut]);

  let state: AuthState;
  if (isLoading) state = { status: "loading" };
  else if (!isAuthenticated) state = { status: "signed_out" };
  else if (me === undefined) state = { status: "loading" };
  else if (me === null) state = { status: "not_member" };
  else state = { status: "ready", member: me };

  return { state, signOut };
}

/** For pages inside the signed-in area, where the app shell guarantees a member. */
export function useMember(): Member {
  const { state } = useAuth();
  if (state.status !== "ready") throw new Error("useMember used outside the signed-in area");
  return state.member;
}

/** Turn any error from Convex into a sentence that's safe to show. */
export function errorMessage(e: unknown): string {
  if (e instanceof ConvexError) {
    const data: unknown = e.data;
    if (typeof data === "string") return data;
    if (data && typeof data === "object" && "message" in data) return String((data as { message: unknown }).message);
  }
  const raw = e instanceof Error ? e.message : String(e ?? "");
  if (/InvalidSecret|InvalidAccountId|Invalid credentials/i.test(raw)) return "Wrong email or password.";
  if (/TooManyFailedAttempts|rate limit/i.test(raw)) return "Too many attempts. Wait a few minutes and try again.";
  if (/Failed to fetch|NetworkError|WebSocket/i.test(raw)) {
    return "Can't reach the server. Check your internet connection and try again.";
  }
  // Convex wraps server errors as "[CONVEX ...] ... Uncaught Error: <text>". Keep only the text.
  const uncaught = raw.match(/Uncaught (?:Convex)?Error: ([^\n]+)/);
  if (uncaught?.[1]) return uncaught[1];
  return "Something went wrong. Please try again.";
}
