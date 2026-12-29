"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { MoveIcon } from "@/components/icons";
import { StatusDot } from "@/components/StatusBadge";
import { useToast } from "@/components/toast";
import { FullPageSpinner, Segmented, cx } from "@/components/ui";
import { errorMessage, useAuth } from "@/lib/auth";
import { followUpState, formatShortDate, todayIST } from "@/lib/dates";
import { daysBetween } from "@/lib/stats";
import { byImportance, formatScore } from "@/lib/score";
import { CLIENT_STATUSES, STATUS_LABELS, type ClientStatus } from "@/lib/status";
import { useLeadData, type Client } from "@/lib/useLeadData";

const PAGE = 25;
type Show = "all" | "mine" | "overdue";

export default function PipelinePage() {
  const data = useLeadData();
  const { state } = useAuth();
  // Empty for a moment while the login refreshes.
  const myId = state.status === "ready" ? state.member._id : undefined;
  const toast = useToast();
  const setStatus = useMutation(api.clients.setStatus);
  const today = todayIST();

  const [show, setShow] = useState<Show>("all");
  const [list, setList] = useState("");
  const [limit, setLimit] = useState<Partial<Record<ClientStatus, number>>>({});
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<ClientStatus | null>(null);

  const columns = useMemo(() => {
    const out = Object.fromEntries(CLIENT_STATUSES.map((s) => [s, []])) as unknown as Record<ClientStatus, Client[]>;
    for (const c of data.clients) {
      if (show === "mine" && c.ownerId !== myId) continue;
      if (show === "overdue" && followUpState(c, today) !== "overdue") continue;
      if (list && (c.listId ?? "none") !== list) continue;
      out[c.status].push(c);
    }
    // Earliest follow-up first, then the best score.
    for (const s of CLIENT_STATUSES)
      out[s].sort(
        (a, b) =>
          (a.followUpOn ?? "9999").localeCompare(b.followUpOn ?? "9999") ||
          byImportance(a, b),
      );
    return out;
  }, [data.clients, show, list, myId, today]);

  async function move(id: string, status: ClientStatus) {
    const client = data.clients.find((c) => c._id === id);
    if (!client || client.status === status) return;
    try {
      await setStatus({ id: id as Id<"clients">, status });
      toast.success(`${client.name}: ${STATUS_LABELS[status]}`);
    } catch (err) {
      toast.error(errorMessage(err));
    }
  }

  if (data.loading) return <FullPageSpinner />;

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl tracking-tight text-navy-900">Pipeline</h1>
          <p className="mt-1 text-sm text-navy-500">Drag a card, or use its menu, to change the status.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="board-list" className="sr-only">
            List
          </label>
          <select
            id="board-list"
            value={list}
            onChange={(e) => setList(e.target.value)}
            className="h-10 max-w-52 rounded-full border border-line bg-surface px-4 text-sm"
          >
            <option value="">All lists</option>
            {data.lists.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name}
              </option>
            ))}
            {(data.countByList.get("none") ?? 0) > 0 && <option value="none">No list</option>}
          </select>
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              { value: "all", label: "All" },
              { value: "mine", label: "My leads" },
              { value: "overdue", label: "Overdue" },
            ]}
          />
        </div>
      </div>

      <div className="-mx-4 overflow-x-auto px-4 pb-4 md:-mx-8 md:px-8">
        <div className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col items-start gap-3">
          {CLIENT_STATUSES.map((s) => {
            const cards = columns[s];
            const shown = limit[s] ?? PAGE;
            return (
              <section
                key={s}
                aria-label={STATUS_LABELS[s]}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (over !== s) setOver(s);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setOver(null);
                  const id = e.dataTransfer.getData("text/plain");
                  setDragging(null);
                  void move(id, s);
                }}
                className={cx("panel min-h-40 p-3", over === s && dragging && "outline-2 outline-accent")}
              >
                <h2 className="mb-3 flex items-center gap-2 px-1 text-sm font-medium">
                  <StatusDot status={s} />
                  {STATUS_LABELS[s]}
                  <span className="ml-auto font-mono text-xs text-navy-500">{cards.length}</span>
                </h2>
                <ul className="space-y-2">
                  {cards.slice(0, shown).map((c) => (
                    <Card
                      key={c._id}
                      client={c}
                      today={today}
                      list={c.listId ? data.listName(c.listId) : ""}
                      owner={data.ownerName(c.ownerId)}
                      faded={dragging === c._id}
                      onDrag={setDragging}
                      onMove={(status) => void move(c._id, status)}
                    />
                  ))}
                </ul>
                {cards.length === 0 && <p className="px-1 py-4 text-xs text-navy-500">No leads here.</p>}
                {cards.length > shown && (
                  <button
                    type="button"
                    onClick={() => setLimit({ ...limit, [s]: shown + PAGE })}
                    className="mt-2 h-10 w-full rounded-full text-sm font-medium text-accent hover:bg-accent-soft"
                  >
                    Show {Math.min(PAGE, cards.length - shown)} more
                  </button>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </>
  );
}

function Card({
  client: c,
  today,
  list,
  owner,
  faded,
  onDrag,
  onMove,
}: {
  client: Client;
  today: string;
  list: string;
  owner: string;
  faded: boolean;
  onDrag: (id: string | null) => void;
  onMove: (s: ClientStatus) => void;
}) {
  const due = followUpState(c, today);
  const late = due === "overdue" ? daysBetween(c.followUpOn!, today) : 0;
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", c._id);
        e.dataTransfer.effectAllowed = "move";
        onDrag(c._id);
      }}
      onDragEnd={() => onDrag(null)}
      className={cx(
        "cursor-grab rounded-xl border border-line bg-white p-3 text-sm active:cursor-grabbing",
        faded && "opacity-40",
      )}
    >
      <Link
        href={`/clients/view/?id=${c._id}`}
        draggable={false}
        className="block font-medium break-words hover:text-accent"
      >
        {c.name}
      </Link>
      <p className="mt-0.5 truncate text-xs text-navy-500">
        {[list, c.market].filter(Boolean).join(" · ") || c.websiteKey || " "}
      </p>
      <div className="mt-3 flex items-center gap-2 text-xs">
        {due === "overdue" ? (
          <span className="font-medium text-danger">{late}d late</span>
        ) : due === "today" ? (
          <span className="font-medium text-warning">Due today</span>
        ) : due === "upcoming" ? (
          <span className="text-navy-500">Due {formatShortDate(c.followUpOn, today)}</span>
        ) : c.score !== undefined ? (
          <span className="text-navy-500">Score {formatScore(c.score)}</span>
        ) : null}
        {owner && (
          <span title={owner} className="ml-auto max-w-20 truncate text-navy-700">
            {owner.split(" ")[0]}
          </span>
        )}
        <span className={cx("relative h-9 w-9 shrink-0", !owner && "ml-auto")}>
          <MoveIcon className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-navy-700" />
          <select
            title="Move to…"
            aria-label={`Move ${c.name} to`}
            value={c.status}
            onChange={(e) => onMove(e.target.value as ClientStatus)}
            className="h-9 w-9 cursor-pointer appearance-none rounded-full border border-line bg-transparent text-transparent hover:border-navy-300"
          >
            {CLIENT_STATUSES.map((s) => (
              <option key={s} value={s} className="text-navy-900">
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </span>
      </div>
    </li>
  );
}
