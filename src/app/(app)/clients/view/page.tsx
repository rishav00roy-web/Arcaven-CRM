"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ActivityTimeline } from "@/components/clients/ActivityTimeline";
import { ClientForm, toCreateArgs, type ClientFormValues } from "@/components/clients/ClientForm";
import { ConfirmDialog, Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { useToast } from "@/components/toast";
import { Button, EmptyState, FullPageSpinner } from "@/components/ui";
import { errorMessage } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { CLIENT_STATUSES, STATUS_LABELS, type ClientStatus } from "@/lib/status";
import { useLeadData, type Client } from "@/lib/useLeadData";

// Invoices arrive in a later step.
export default function ClientViewPage() {
  return (
    <Suspense fallback={<FullPageSpinner />}>
      <ClientView />
    </Suspense>
  );
}

function ClientView() {
  const id = useSearchParams().get("id");
  const client = useQuery(api.clients.get, id ? { id: id as Id<"clients"> } : "skip");
  const { ownerName, listName, team, lists } = useLeadData();

  if (!id) return <NotFound />;
  if (client === undefined) return <FullPageSpinner />;
  if (client === null) return <NotFound />;

  const rows: Array<[string, string | undefined]> = [
    ["List", client.listId ? listName(client.listId) : undefined],
    ["Contact person", client.contactPerson],
    ["Email", client.email],
    ["Phone", client.phone],
    ["Website", client.website],
    ["Market", client.market],
    ["Score", client.score?.toString()],
    ["Owner", ownerName(client.ownerId) || undefined],
    ["Emailed on", formatDate(client.emailedOn) || undefined],
    ["Replied on", formatDate(client.repliedOn) || undefined],
    ["Follow up", formatDate(client.followUpOn) || undefined],
    ["Added", formatDate(new Date(client._creationTime + 5.5 * 3600 * 1000).toISOString().slice(0, 10))],
  ];

  return (
    <div className="max-w-3xl">
      <Link href={client.listId ? `/clients/?list=${client.listId}` : "/clients/"} className="text-sm text-navy-500 hover:text-accent">
        ← Back to list
      </Link>
      <div className="mt-2 mb-3 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold tracking-tight text-navy-900">{client.name}</h1>
        <StatusBadge status={client.status} />
      </div>

      <ClientActions key={`actions-${client._id}`} client={client} team={team} lists={lists} />

      <section className="rounded-lg border border-line bg-surface p-5">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-navy-500">{label}</dt>
              <dd className="break-words text-navy-900">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        {client.notes && (
          <div className="mt-5 border-t border-line pt-4 text-sm">
            <p className="mb-1 text-navy-500">Notes</p>
            <p className="whitespace-pre-wrap text-navy-900">{client.notes}</p>
          </div>
        )}
      </section>

      {client.details && client.details.length > 0 && (
        <section className="mt-4 rounded-lg border border-line bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold text-navy-900">More details</h2>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_1fr]">
            {client.details.map((d) => (
              <div key={d.label} className="contents">
                <dt className="text-navy-500">{d.label}</dt>
                <dd className="whitespace-pre-wrap break-words text-navy-900">{d.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <ActivityTimeline key={`activity-${client._id}`} clientId={client._id} />
    </div>
  );
}

/** The form's starting values for an existing client. */
function toFormValues(c: Client): ClientFormValues {
  return {
    name: c.name,
    listId: c.listId ?? "",
    status: c.status,
    ownerId: c.ownerId ?? "",
    contactPerson: c.contactPerson ?? "",
    email: c.email ?? "",
    phone: c.phone ?? "",
    website: c.website ?? "",
    market: c.market ?? "",
    score: c.score?.toString() ?? "",
    emailedOn: c.emailedOn ?? "",
    repliedOn: c.repliedOn ?? "",
    followUpOn: c.followUpOn ?? "",
    notes: c.notes ?? "",
  };
}

/**
 * Only the fields that were changed in the form, so saving never overwrites what
 * a teammate edited meanwhile. An emptied field is sent as null (= clear it).
 */
function changedFields(before: ClientFormValues, after: ClientFormValues) {
  const was = toCreateArgs(before);
  const now = toCreateArgs(after);
  const changed = (Object.keys(now) as Array<keyof typeof now>)
    .filter((key) => now[key] !== was[key])
    .map((key) => [key, now[key] ?? null]);
  return Object.fromEntries(changed) as Partial<typeof now>;
}

function ClientActions({
  client,
  team,
  lists,
}: {
  client: Client;
  team: ReturnType<typeof useLeadData>["team"];
  lists: ReturnType<typeof useLeadData>["lists"];
}) {
  const router = useRouter();
  const toast = useToast();
  const markEmailed = useMutation(api.clients.markEmailed);
  const markReplied = useMutation(api.clients.markReplied);
  const setStatus = useMutation(api.clients.setStatus);
  const update = useMutation(api.clients.update);
  const remove = useMutation(api.clients.remove);

  const [busy, setBusy] = useState(false);
  // The values the form opened with; null while it is closed.
  const [editing, setEditing] = useState<ClientFormValues | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function run(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const id = client._id;

  return (
    <div className="mb-5 flex flex-wrap items-center gap-2">
      <Button size="sm" variant="primary" disabled={busy} onClick={() => void run(() => markEmailed({ id }), "Marked as emailed")}>
        Mark emailed
      </Button>
      <Button size="sm" disabled={busy} onClick={() => void run(() => markReplied({ id }), "Marked as replied")}>
        Mark replied
      </Button>
      <label htmlFor="move-status" className="sr-only">
        Change status
      </label>
      <select
        id="move-status"
        value={client.status}
        disabled={busy}
        onChange={(e) => {
          const status = e.target.value as ClientStatus;
          void run(() => setStatus({ id, status }), `Status: ${STATUS_LABELS[status]}`);
        }}
        className="h-8 rounded-md border border-line bg-surface px-2 text-sm text-navy-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
      >
        {CLIENT_STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
      <Button size="sm" onClick={() => setEditing(toFormValues(client))}>
        Edit
      </Button>
      <Button size="sm" variant="ghost" onClick={() => setDeleting(true)}>
        Delete
      </Button>

      <Modal open={editing !== null} onClose={() => setEditing(null)} title="Edit client" size="lg">
        {editing && (
          <ClientForm
            initial={editing}
            team={team}
            lists={lists}
            excludeId={id}
            submitLabel="Save changes"
            onCancel={() => setEditing(null)}
            onSubmit={async (values) => {
              await update({ id, ...changedFields(editing, values) });
              setEditing(null);
              toast.success("Changes saved");
            }}
          />
        )}
      </Modal>

      <ConfirmDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        title={`Delete “${client.name}”?`}
        message="The client and its activity are deleted. This can't be undone."
        onConfirm={async () => {
          try {
            await remove({ id });
          } catch (err) {
            throw new Error(errorMessage(err));
          }
          toast.success("Client deleted");
          router.replace(client.listId ? `/clients/?list=${client.listId}` : "/clients/");
        }}
      />
    </div>
  );
}

function NotFound() {
  return (
    <EmptyState title="Client not found" action={<Link href="/clients/" className="text-sm font-medium text-accent hover:underline">Back to clients</Link>}>
      It may have been deleted, or the link is wrong.
    </EmptyState>
  );
}
