"use client";

import { useState, type FormEvent } from "react";
import { Button, Field, Input, Notice, PageHeader } from "@/components/ui";
import { errorMessage, useAuth, useMember } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

const MIN_PASSWORD = 10;

export default function AccountPage() {
  const member = useMember();
  const { signOut } = useAuth();

  return (
    <div className="max-w-xl space-y-6">
      <PageHeader title="Account" />

      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-navy-900">Your details</h2>
        <dl className="mt-3 grid grid-cols-[6rem_1fr] gap-y-2 text-sm">
          <dt className="text-navy-500">Name</dt>
          <dd className="text-navy-900">{member.full_name}</dd>
          <dt className="text-navy-500">Email</dt>
          <dd className="break-all text-navy-900">{member.email}</dd>
        </dl>
        <p className="mt-3 text-xs text-navy-500">To change your name or email, ask Rishav.</p>
      </section>

      <ChangePassword email={member.email} />

      <section className="rounded-lg border border-line bg-surface p-5">
        <h2 className="text-sm font-semibold text-navy-900">Sign out</h2>
        <p className="mt-1 text-sm text-navy-500">Sign out on this device.</p>
        <Button className="mt-3" onClick={() => void signOut()}>
          Sign out
        </Button>
      </section>
    </div>
  );
}

function ChangePassword({ email }: { email: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setDone(false);

    if (!current) return setError("Enter your current password.");
    if (next.length < MIN_PASSWORD) return setError(`New password must be at least ${MIN_PASSWORD} characters.`);
    if (next !== confirm) return setError("The two new passwords don't match.");
    if (next === current) return setError("The new password is the same as the current one.");

    setSaving(true);
    try {
      // Check the current password first, so an unlocked laptop isn't enough
      // to change someone's password.
      const check = await supabase().auth.signInWithPassword({ email, password: current });
      if (check.error) {
        setError("Your current password is wrong.");
        return;
      }
      const { error: updateError } = await supabase().auth.updateUser({ password: next });
      if (updateError) {
        setError(updateError.message);
        return;
      }
      setCurrent("");
      setNext("");
      setConfirm("");
      setDone(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="rounded-lg border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold text-navy-900">Change password</h2>
      <form onSubmit={onSubmit} noValidate className="mt-3 space-y-4">
        {error && <Notice tone="error">{error}</Notice>}
        {done && <Notice tone="success">Password changed.</Notice>}
        <Field label="Current password" htmlFor="current-password">
          <Input
            id="current-password"
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
          />
        </Field>
        <Field label="New password" htmlFor="new-password" hint={`At least ${MIN_PASSWORD} characters.`}>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
          />
        </Field>
        <Field label="Repeat new password" htmlFor="confirm-password">
          <Input
            id="confirm-password"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
        </Field>
        <Button type="submit" variant="primary" loading={saving}>
          Change password
        </Button>
      </form>
    </section>
  );
}
