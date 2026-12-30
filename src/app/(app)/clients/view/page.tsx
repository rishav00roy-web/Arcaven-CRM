"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { ActivityTimeline } from "@/components/clients/ActivityTimeline";
import { ClientForm, toCreateArgs, type ClientFormValues } from "@/components/clients/ClientForm";
import { ConfirmDialog, Modal } from "@/components/Modal";
import { useToast } from "@/components/toast";
import { Button, EmptyState, FullPageSpinner, cx } from "@/components/ui";
import { errorMessage } from "@/lib/auth";
import { followUpState, formatDate, formatShortDate, todayIST } from "@/lib/dates";
import { daysBetween } from "@/lib/stats";
import { tenScore } from "@/lib/score";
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
    ["Score", client.score === undefined ? undefined : String(tenScore(client.score))],
    ["Owner", ownerName(client.ownerId) || undefined],
    ["Emailed on", formatDate(client.emailedOn) || undefined],
    ["Replied on", formatDate(client.repliedOn) || undefined],
    ["Follow up", formatDate(client.followUpOn) || undefined],
    ["Added", formatDate(new Date(client._creationTime + 5.5 * 3600 * 1000).toISOString().slice(0, 10))],
  ];

  return (
    <div className="max-w-6xl">
      <Link
        href={client.listId ? `/clients/?list=${client.listId}` : "/clients/"}
        className="text-sm text-navy-500 hover:text-accent"
      >
        ← Back to list
      </Link>
      <div className="mt-2 mb-3 flex flex-wrap items-center gap-3">
        <h1 className="min-w-0 break-words font-serif text-4xl tracking-tight text-navy-900">{client.name}</h1>
      </div>

      <ClientActions key={`actions-${client._id}`} client={client} team={team} lists={lists} />

      <LeadStats client={client} />

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="min-w-0">
          <section className="panel p-5">
            <h2 className="mb-4 font-serif text-xl text-navy-900">Details</h2>
            <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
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
            <section className="mt-4 panel p-5">
              <h2 className="mb-4 font-serif text-xl text-navy-900">More details</h2>
              <dl className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-x-4 gap-y-3 text-sm">
                {client.details.map((d) => (
                  <div key={d.label} className="contents">
                    <dt className="text-navy-500">{d.label}</dt>
                    <dd className="whitespace-pre-wrap break-words text-navy-900">{d.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
        <ActivityTimeline key={`activity-${client._id}`} clientId={client._id} />
      </div>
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
    score: c.score === undefined ? "" : String(tenScore(c.score)),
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
  const enrich = useAction(api.enrich.lead);

  const [busy, setBusy] = useState(false);
  // The values the form opened with; null while it is closed.
  const [editing, setEditing] = useState<ClientFormValues | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function runEnrich() {
    setBusy(true);
    try {
      const { filled } = await enrich({ id: client._id });
      toast.success(filled.length ? `Added: ${filled.join(", ")}` : "Nothing new found");
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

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
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="primary"
          disabled={busy}
          onClick={() => void run(() => markEmailed({ id }), "Marked as emailed")}
        >
          Mark emailed
        </Button>
        <Button size="sm" disabled={busy} onClick={() => void run(() => markReplied({ id }), "Marked as replied")}>
          Mark replied
        </Button>
        <Button size="sm" onClick={() => setEditing(toFormValues(client))}>
          Edit
        </Button>
        <Button
          size="sm"
          disabled={busy || !client.website}
          title={client.website ? "Fills empty fields from Context.dev (uses credits)" : "Add a website first"}
          onClick={() => void runEnrich()}
        >
          Enrich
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
      <StatusSteps
        status={client.status}
        busy={busy}
        onPick={(status) => void run(() => setStatus({ id, status }), `Status: ${STATUS_LABELS[status]}`)}
      />
    </>
  );
}

/** The way from "Not emailed" to "Won" (or "Lost"). Click a step to move the lead there. */
function StatusSteps({
  status,
  busy,
  onPick,
}: {
  status: ClientStatus;
  busy: boolean;
  onPick: (s: ClientStatus) => void;
}) {
  const at = CLIENT_STATUSES.indexOf(status);
  return (
    <div className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <div
        role="group"
        aria-label="Status"
        className="flex min-w-[36rem] gap-1 rounded-full border border-line bg-surface p-1"
      >
        {CLIENT_STATUSES.map((s, i) => {
          const done = status !== "lost" && i < at;
          return (
            <button
              key={s}
              type="button"
              disabled={busy}
              aria-pressed={s === status}
              onClick={() => s !== status && onPick(s)}
              className={cx(
                "h-10 flex-1 whitespace-nowrap rounded-full px-2 text-sm font-medium transition-colors",
                s === status
                  ? s === "lost"
                    ? "bg-danger text-white"
                    : "bg-navy-900 text-canvas"
                  : done
                    ? "bg-accent-soft text-navy-900"
                    : "text-navy-500 hover:bg-accent-soft",
              )}
            >
              {STATUS_LABELS[s]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LeadStats({ client: c }: { client: Client }) {
  const today = todayIST();
  const due = followUpState(c, today);
  const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;
  const answered = c.emailedOn && c.repliedOn && c.repliedOn >= c.emailedOn;
  const stats = [
    { label: "Score", value: c.score === undefined ? "–" : tenScore(c.score), note: c.score === undefined ? "Not scored" : "Out of 10" },
    answered
      ? {
          label: "Replied after",
          value: days(daysBetween(c.emailedOn!, c.repliedOn!)),
          note: `Replied ${formatShortDate(c.repliedOn, today)}`,
        }
      : {
          label: "Last emailed",
          value: c.emailedOn ? (c.emailedOn >= today ? "Today" : `${days(daysBetween(c.emailedOn, today))} ago`) : "–",
          note: c.emailedOn ? formatShortDate(c.emailedOn, today) : "Not emailed yet",
        },
    {
      label: "Follow up",
      value:
        due === "overdue"
          ? `${days(daysBetween(c.followUpOn!, today))} late`
          : due === "today"
            ? "Today"
            : formatShortDate(c.followUpOn, today) || "–",
      note: due === "overdue" ? `Was due ${formatShortDate(c.followUpOn, today)}` : c.followUpOn ? "" : "No date set",
      alert: due === "overdue",
    },
    {
      label: "Website",
      value: !c.website
        ? "–"
        : c.siteStatus === "ok"
          ? "Working"
          : c.siteStatus === "dead"
            ? "Dead"
            : c.siteStatus === "blocked"
              ? "Blocks checks"
              : "Not checked",
      note: c.siteStatus === "dead" ? (c.siteNote ?? "") : (c.websiteKey ?? ""),
      alert: c.siteStatus === "dead",
    },
  ];
  return (
    <section aria-label="Key facts" className="panel grid grid-cols-2 lg:grid-cols-4">
      {stats.map((s) => (
        <div
          key={s.label}
          className="min-w-0 border-line p-4 md:p-5 [&:nth-child(even)]:border-l [&:nth-child(n+3)]:border-t lg:[&:nth-child(n+2)]:border-l lg:[&:nth-child(n+3)]:border-t-0"
        >
          <p className="text-sm text-navy-500">{s.label}</p>
          <p
            className={cx(
              "mt-1 font-serif text-2xl tracking-tight md:text-3xl",
              s.alert ? "text-danger" : "text-navy-900",
            )}
          >
            {s.value}
          </p>
          <p className="mt-1 truncate text-xs text-navy-500">{s.note || "\u00a0"}</p>
        </div>
      ))}
    </section>
  );
}

function NotFound() {
  return (
    <EmptyState
      title="Client not found"
      action={
        <Link href="/clients/" className="text-sm font-medium text-accent hover:underline">
          Back to clients
        </Link>
      }
    >
      It may have been deleted, or the link is wrong.
    </EmptyState>
  );
}
