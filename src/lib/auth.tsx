"use client";

import type { Session } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { TeamMember } from "./database.types";
import { supabase } from "./supabase";

export type AuthState =
  | { status: "loading" }
  | { status: "signed_out" }
  | { status: "not_member"; email: string }
  | { status: "error"; message: string }
  | { status: "ready"; member: TeamMember };

type AuthContextValue = {
  state: AuthState;
  signOut: () => Promise<void>;
  retry: () => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined = not checked yet, null = signed out
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [state, setState] = useState<AuthState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  // 1. Track the login session.
  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    try {
      const client = supabase();
      client.auth
        .getSession()
        .then(({ data, error }) => {
          if (!active) return;
          if (error) {
            setState({ status: "error", message: error.message });
            return;
          }
          setSession(data.session);
        })
        .catch((e: unknown) => {
          if (active) setState({ status: "error", message: errorMessage(e) });
        });

      // Keep this callback synchronous: Supabase warns against awaiting other
      // Supabase calls inside it.
      const { data } = client.auth.onAuthStateChange((_event, next) => {
        if (active) setSession(next);
      });
      unsubscribe = () => data.subscription.unsubscribe();
    } catch (e) {
      setState({ status: "error", message: errorMessage(e) });
    }

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  // 2. When the person changes, check they are on the team list.
  //    (Token refreshes keep the same user id, so they don't re-run this.)
  const userId = session === undefined ? undefined : (session?.user.id ?? null);
  const email = session?.user.email ?? "";

  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null) {
      setState({ status: "signed_out" });
      return;
    }

    let active = true;
    setState((prev) =>
      prev.status === "ready" && prev.member.id === userId ? prev : { status: "loading" },
    );

    supabase()
      .from("team_members")
      .select("id, full_name, email, created_at")
      .eq("id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setState({ status: "error", message: "Could not check your access: " + error.message });
        } else if (!data) {
          setState({ status: "not_member", email });
        } else {
          setState({ status: "ready", member: data });
        }
      });

    return () => {
      active = false;
    };
  }, [userId, email, attempt]);

  const signOut = useCallback(async () => {
    await supabase().auth.signOut();
  }, []);

  const retry = useCallback(() => {
    // If we never got a session answer at all, start fresh.
    if (session === undefined) {
      window.location.reload();
      return;
    }
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }, [session]);

  const value = useMemo(() => ({ state, signOut, retry }), [state, signOut, retry]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** For pages inside the signed-in area, where the app shell guarantees a member. */
export function useMember(): TeamMember {
  const { state } = useAuth();
  if (state.status !== "ready") throw new Error("useMember used outside the signed-in area");
  return state.member;
}

export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "object" && e !== null && "message" in e) {
    return String((e as { message: unknown }).message);
  }
  return "Something went wrong.";
}
