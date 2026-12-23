"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { LIMITS } from "@convex/lib/constants";
import { useMutation, useQuery } from "convex/react";
import { useState, type FormEvent } from "react";
import { ConfirmDialog } from "@/components/Modal";
import { useToast } from "@/components/toast";
import { Button, Notice, Spinner } from "@/components/ui";
import { errorMessage } from "@/lib/auth";
import { formatDate } from "@/lib/dates";

/** Steps forward are blue, replies navy, notes amber, housekeeping grey. */
function dotColour(note: string): string {
  if (/^Marked as replied/.test(note)) return "bg-navy-900";
  if (/^(Marked as emailed|Status:)/.test(note)) return "bg-chart";
  if (/^(Client added|Imported|Enriched)/.test(note)) return "bg-navy-300";
  return "bg-amber-500";
}

/** Notes and history for one client, newest first. You can delete only your own entries. */
export function ActivityTimeline({ clientId }: { clientId: Id<"clients"> }) {
  const activities = useQuery(api.activities.listForClient, { clientId });
  const add = useMutation(api.activities.add);
  const remove = useMutation(api.activities.remove);
  const toast = useToast();

  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Id<"activities"> | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!note.trim()) return setError("Write a note first.");
    setSaving(true);
    setError(null);
    try {
      await add({ clientId, note });
      setNote("");
      toast.success("Note added");
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="panel min-w-0 p-5">
      <h2 className="mb-4 font-serif text-xl text-navy-900">Activity</h2>

      <form onSubmit={submit} noValidate className="space-y-2">
        {error && <Notice tone="error">{error}</Notice>}
        <label htmlFor="new-note" className="sr-only">
          New note
        </label>
        <textarea
          id="new-note"
          rows={2}
          maxLength={LIMITS.note}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="What happened? e.g. Sent follow-up, asked for a call"
          className="w-full rounded-xl border border-line bg-white/80 px-3 py-2 text-sm text-navy-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" loading={saving}>
            Add note
          </Button>
        </div>
      </form>

      {activities === undefined ? (
        <div role="status" className="mt-3 text-navy-500">
          <Spinner />
          <span className="sr-only">Loading activity…</span>
        </div>
      ) : activities.length === 0 ? (
        <p className="mt-3 text-sm text-navy-500">No activity yet.</p>
      ) : (
        <ul className="mt-5 text-sm">
          {activities.map((a) => (
            <li key={a._id} className="relative ml-1.5 border-l border-line pb-5 pl-5 last:pb-0">
              <span aria-hidden="true" className={`absolute -left-[5px] top-1 h-2.5 w-2.5 rounded-full ${dotColour(a.note)}`} />
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-navy-500">
                <span>
                  {formatDate(a.occurredOn)} · {a.authorName}
                </span>
                {a.isMine && (
                  <button
                    type="button"
                    className="ml-auto hover:text-danger hover:underline"
                    onClick={() => setDeleting(a._id)}
                  >
                    Delete
                  </button>
                )}
              </p>
              <p className="mt-1 whitespace-pre-wrap break-words text-navy-900">{a.note}</p>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this entry?"
        message="This can't be undone."
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await remove({ id: deleting });
          } catch (err) {
            throw new Error(errorMessage(err));
          }
          toast.success("Entry deleted");
        }}
      />
    </section>
  );
}
