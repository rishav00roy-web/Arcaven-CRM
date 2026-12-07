"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { EyeIcon, EyeOffIcon } from "@/components/icons";
import { Button, Field, FullPageSpinner, Input, Notice, Wordmark } from "@/components/ui";
import { errorMessage, useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

export default function LoginPage() {
  const router = useRouter();
  const { state, signOut } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in? Go straight to the app.
  useEffect(() => {
    if (state.status === "ready") router.replace("/clients/");
  }, [state.status, router]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const { error: signInError } = await supabase().auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (signInError) setError(friendlyLoginError(signInError.message));
      // On success the auth provider notices and the effect above redirects.
    } catch (err) {
      setError(friendlyLoginError(errorMessage(err)));
    } finally {
      setSubmitting(false);
    }
  }

  if (state.status === "loading" || state.status === "ready") return <FullPageSpinner />;

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <Wordmark className="text-2xl" />
          <p className="mt-1 text-sm text-navy-500">CRM · team sign in</p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-6 shadow-sm">
          {state.status === "not_member" ? (
            <div className="space-y-4">
              <Notice tone="warning" title="No access yet">
                You signed in as <strong>{state.email}</strong>, but this login isn&apos;t on the
                Arcaven team list. Ask Rishav to add you.
              </Notice>
              <Button className="w-full" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-4">
              {state.status === "error" && (
                <Notice tone="error" title="Can't connect">
                  {state.message}
                </Notice>
              )}
              {error && <Notice tone="error">{error}</Notice>}

              <Field label="Email" htmlFor="email">
                <Input
                  id="email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  aria-invalid={Boolean(error) || undefined}
                />
              </Field>

              <Field label="Password" htmlFor="password">
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={Boolean(error) || undefined}
                    className="pr-11"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-navy-500 hover:text-navy-900"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                  </button>
                </div>
              </Field>

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                Sign in
              </Button>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-navy-500">
          Forgot your password? Ask Rishav to reset it.
        </p>
      </div>
    </main>
  );
}

function friendlyLoginError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return "Wrong email or password.";
  if (m.includes("email not confirmed")) return "This login hasn't been confirmed yet. Ask Rishav to confirm it.";
  if (m.includes("rate limit") || m.includes("too many")) return "Too many attempts. Wait a minute and try again.";
  if (m.includes("failed to fetch") || m.includes("network")) {
    return "Can't reach the server. Check your internet connection. If it keeps happening, the database may be paused — ask Rishav.";
  }
  return message;
}
