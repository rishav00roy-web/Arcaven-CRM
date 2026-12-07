"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useQuery } from "convex/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, FullPageSpinner } from "@/components/ui";
import { formatDate } from "@/lib/dates";
import { useLeadData } from "@/lib/useLeadData";

// Read-only for now. Step 3 adds editing, Mark emailed / replied, the notes
// timeline and invoices.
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
  const { ownerName, listName } = useLeadData();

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
      <div className="mt-2 mb-5 flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold tracking-tight text-navy-900">{client.name}</h1>
        <StatusBadge status={client.status} />
      </div>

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

      <p className="mt-4 text-xs text-navy-500">Editing, Mark emailed / replied, notes and invoices arrive in the next step.</p>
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
