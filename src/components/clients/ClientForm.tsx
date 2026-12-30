"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { isEmail } from "@convex/lib/constants";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { Button, Field, Input, Notice } from "@/components/ui";
import { errorMessage } from "@/lib/auth";
import { CLIENT_STATUSES, STATUS_LABELS, type ClientStatus } from "@/lib/status";
import type { LeadList, TeamMemberOption } from "@/lib/useLeadData";

export type ClientFormValues = {
  name: string;
  listId: string;
  status: ClientStatus;
  ownerId: string;
  contactPerson: string;
  email: string;
  phone: string;
  website: string;
  market: string;
  score: string;
  emailedOn: string;
  repliedOn: string;
  followUpOn: string;
  notes: string;
};

export const EMPTY_CLIENT: ClientFormValues = {
  name: "",
  listId: "",
  status: "not_emailed",
  ownerId: "",
  contactPerson: "",
  email: "",
  phone: "",
  website: "",
  market: "",
  score: "",
  emailedOn: "",
  repliedOn: "",
  followUpOn: "",
  notes: "",
};

const selectClass =
  "h-10 w-full rounded-md border border-line bg-surface px-3 text-sm text-navy-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

/** Turns form text into mutation arguments: empty → left out, score → number. */
export function toCreateArgs(v: ClientFormValues) {
  const opt = (s: string) => (s.trim() ? s.trim() : undefined);
  return {
    name: v.name.trim(),
    listId: (opt(v.listId) as Id<"leadLists"> | undefined) ?? undefined,
    status: v.status,
    ownerId: (opt(v.ownerId) as Id<"teamMembers"> | undefined) ?? undefined,
    contactPerson: opt(v.contactPerson),
    email: opt(v.email),
    phone: opt(v.phone),
    website: opt(v.website),
    market: opt(v.market),
    score: v.score.trim() ? Number(v.score) : undefined,
    emailedOn: opt(v.emailedOn),
    repliedOn: opt(v.repliedOn),
    followUpOn: opt(v.followUpOn),
    notes: opt(v.notes),
  };
}

export function validateClient(v: ClientFormValues): Partial<Record<keyof ClientFormValues, string>> {
  const errors: Partial<Record<keyof ClientFormValues, string>> = {};
  if (!v.name.trim()) errors.name = "Enter a name.";
  if (v.email.trim() && !isEmail(v.email.trim().toLowerCase())) errors.email = "This doesn't look like an email address.";
  if (v.score.trim() && !(Number(v.score) >= 1 && Number(v.score) <= 10)) errors.score = "Use a number from 1 to 10.";
  return errors;
}

/**
 * The add/edit form. Used in the "Add client" pop-up now and on the client
 * page in step 3.
 */
export function ClientForm({
  initial,
  team,
  lists,
  submitLabel,
  onSubmit,
  onCancel,
  excludeId,
}: {
  initial: ClientFormValues;
  team: TeamMemberOption[];
  lists: LeadList[];
  submitLabel: string;
  onSubmit: (values: ClientFormValues) => Promise<void>;
  onCancel?: () => void;
  excludeId?: string;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<keyof ClientFormValues, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof ClientFormValues>(key: K, value: ClientFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  // Warn if this email or website is already in the CRM.
  const [lookup, setLookup] = useState({ email: "", website: "" });
  useEffect(() => {
    const t = setTimeout(() => setLookup({ email: values.email.trim(), website: values.website.trim() }), 400);
    return () => clearTimeout(t);
  }, [values.email, values.website]);
  const existing = useQuery(
    api.clients.findExisting,
    lookup.email || lookup.website
      ? { email: lookup.email || undefined, website: lookup.website || undefined }
      : "skip",
  );
  const duplicate = existing && existing._id !== excludeId ? existing : null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    const found = validateClient(values);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      await onSubmit(values);
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  const activeTeam = team.filter((m) => m.active || m._id === values.ownerId);

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {formError && <Notice tone="error">{formError}</Notice>}
      {duplicate && (
        <Notice tone="warning" title="Possible duplicate">
          A lead with this {duplicate.match} already exists:{" "}
          <Link className="font-medium underline" href={`/clients/view/?id=${duplicate._id}`}>
            {duplicate.name}
          </Link>
          . You can still save.
        </Notice>
      )}

      <Field label="Name *" htmlFor="c-name" error={errors.name}>
        <Input
          id="c-name"
          value={values.name}
          onChange={(e) => set("name", e.target.value)}
          aria-invalid={Boolean(errors.name) || undefined}
          autoFocus
          placeholder="Brand, store or agency"
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="List" htmlFor="c-list">
          <select id="c-list" className={selectClass} value={values.listId} onChange={(e) => set("listId", e.target.value)}>
            <option value="">No list</option>
            {lists.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" htmlFor="c-status">
          <select
            id="c-status"
            className={selectClass}
            value={values.status}
            onChange={(e) => set("status", e.target.value as ClientStatus)}
          >
            {CLIENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Owner" htmlFor="c-owner">
          <select id="c-owner" className={selectClass} value={values.ownerId} onChange={(e) => set("ownerId", e.target.value)}>
            <option value="">Nobody</option>
            {activeTeam.map((m) => (
              <option key={m._id} value={m._id}>
                {m.fullName}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Contact person" htmlFor="c-contact">
          <Input id="c-contact" value={values.contactPerson} onChange={(e) => set("contactPerson", e.target.value)} />
        </Field>
        <Field label="Email" htmlFor="c-email" error={errors.email}>
          <Input
            id="c-email"
            type="email"
            inputMode="email"
            value={values.email}
            onChange={(e) => set("email", e.target.value)}
            aria-invalid={Boolean(errors.email) || undefined}
          />
        </Field>
        <Field label="Phone" htmlFor="c-phone">
          <Input id="c-phone" type="tel" value={values.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Website" htmlFor="c-website">
          <Input id="c-website" value={values.website} onChange={(e) => set("website", e.target.value)} placeholder="example.com" />
        </Field>
        <Field label="Market / country" htmlFor="c-market">
          <Input id="c-market" value={values.market} onChange={(e) => set("market", e.target.value)} placeholder="US, UK, NZ…" />
        </Field>
        <Field label="Score (1 to 10)" htmlFor="c-score" error={errors.score}>
          <Input
            id="c-score"
            inputMode="decimal"
            value={values.score}
            onChange={(e) => set("score", e.target.value)}
            aria-invalid={Boolean(errors.score) || undefined}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field label="Emailed on" htmlFor="c-emailed">
          <Input id="c-emailed" type="date" value={values.emailedOn} onChange={(e) => set("emailedOn", e.target.value)} />
        </Field>
        <Field label="Replied on" htmlFor="c-replied">
          <Input id="c-replied" type="date" value={values.repliedOn} onChange={(e) => set("repliedOn", e.target.value)} />
        </Field>
        <Field label="Follow up" htmlFor="c-follow">
          <Input id="c-follow" type="date" value={values.followUpOn} onChange={(e) => set("followUpOn", e.target.value)} />
        </Field>
      </div>

      <Field label="Notes" htmlFor="c-notes">
        <textarea
          id="c-notes"
          rows={3}
          value={values.notes}
          onChange={(e) => set("notes", e.target.value)}
          className="w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-navy-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
      </Field>

      <div className="flex justify-end gap-2 pt-1">
        {onCancel && (
          <Button onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
        <Button type="submit" variant="primary" loading={saving}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
