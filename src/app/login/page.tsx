"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { MIN_PASSWORD_LENGTH } from "@convex/lib/constants";
import { EyeIcon, EyeOffIcon } from "@/components/icons";
import { Button, Field, FullPageSpinner, Input, Notice, Wordmark } from "@/components/ui";
import { errorMessage, useAuth } from "@/lib/auth";

type Mode = "signIn" | "signUp";

export default function LoginPage() {
  const router = useRouter();
  const { state, signOut } = useAuth();
  const { signIn } = useAuthActions();

  const [mode, setMode] = useState<Mode>("signIn");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already signed in as a team member? Go straight to the app.
  useEffect(() => {
    if (state.status === "ready") router.replace("/clients/");
  }, [state.status, router]);

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
    setPassword("");
    setConfirm("");
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) return setError("Enter your email and password.");
    if (mode === "signUp") {
      if (password.length < MIN_PASSWORD_LENGTH)
        return setError(`Choose a password of at least ${MIN_PASSWORD_LENGTH} characters.`);
      if (password !== confirm) return setError("The two passwords don't match.");
    }

    setSubmitting(true);
    try {
      await signIn("password", { email: email.trim().toLowerCase(), password, flow: mode });
      // Success: the auth state updates and the effect above redirects.
    } catch (err) {
      const msg = errorMessage(err);
      setError(
        mode === "signIn" && msg.startsWith("Wrong email")
          ? `${msg} First time here? Choose "Set your password" below.`
          : msg,
      );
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
              <Notice tone="warning" title="No access">
                This login isn&apos;t on the Arcaven team list, or its access was removed. Ask Rishav.
              </Notice>
              <Button className="w-full" onClick={() => void signOut()}>
                Sign out
              </Button>
            </div>
          ) : (
            <form onSubmit={onSubmit} noValidate className="space-y-4">
              <h1 className="text-base font-semibold text-navy-900">
                {mode === "signIn" ? "Sign in" : "Set your password"}
              </h1>
              {mode === "signUp" && (
                <p className="text-sm text-navy-500">
                  First time here? Use the email Rishav added to the team list and choose a password.
                </p>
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

              <Field
                label={mode === "signIn" ? "Password" : "New password"}
                htmlFor="password"
                hint={mode === "signUp" ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
              >
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "signIn" ? "current-password" : "new-password"}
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

              {mode === "signUp" && (
                <Field label="Repeat password" htmlFor="confirm">
                  <Input
                    id="confirm"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={confirm}
                    onChange={(e) => setConfirm(e.target.value)}
                  />
                </Field>
              )}

              <Button type="submit" variant="primary" className="w-full" loading={submitting}>
                {mode === "signIn" ? "Sign in" : "Set password and sign in"}
              </Button>

              <p className="text-center text-sm text-navy-500">
                {mode === "signIn" ? (
                  <button type="button" className="font-medium text-accent hover:underline" onClick={() => switchMode("signUp")}>
                    First time? Set your password
                  </button>
                ) : (
                  <button type="button" className="font-medium text-accent hover:underline" onClick={() => switchMode("signIn")}>
                    Already have a password? Sign in
                  </button>
                )}
              </p>
            </form>
          )}
        </div>

        <p className="mt-6 text-center text-xs text-navy-500">Forgot your password? Ask Rishav to reset it.</p>
      </div>
    </main>
  );
}
