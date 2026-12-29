"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState, FullPageSpinner, Segmented, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { followUpState, formatDate, formatShortDate, todayIST } from "@/lib/dates";
import { daysBetween, leadStats, percent } from "@/lib/stats";
import { useLeadData } from "@/lib/useLeadData";

const LIST_COLOURS = ["#0f1b33", "#0a7ab9", "#47cafe", "#8292aa", "#c3d3e0"];

export default function DashboardPage() {
  const data = useLeadData();
  const { state } = useAuth();
  // Empty for a moment while the login refreshes.
  const myId = state.status === "ready" ? state.member._id : undefined;
  const [scope, setScope] = useState<"all" | "mine">("all");
  const today = todayIST();

  const leads = useMemo(
    () => (scope === "mine" ? data.clients.filter((c) => c.ownerId === myId) : data.clients),
    [data.clients, scope, myId],
  );
  const s = useMemo(() => leadStats(leads, today), [leads, today]);
  const due = useMemo(
    () =>
      leads
        .filter((c) => ["overdue", "today"].includes(followUpState(c, today) ?? ""))
        .sort((a, b) => a.followUpOn!.localeCompare(b.followUpOn!))
        .slice(0, 8),
    [leads, today],
  );

  if (data.loading) return <FullPageSpinner />;

  const byList = [...s.lists.entries()]
    .map(([id, n]) => ({ id, name: data.listName(id === "none" ? undefined : id), ...n }))
    .sort((a, b) => b.total - a.total);
  // Up to five slices; the smallest lists are added together.
  const slices =
    byList.length <= 5
      ? byList
      : [
          ...byList.slice(0, 4),
          { id: "other", name: `${byList.length - 4} other lists`, total: byList.slice(4).reduce((n, l) => n + l.total, 0) },
        ];

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-serif text-4xl tracking-tight text-navy-900">Outreach</h1>
          <p className="mt-1 text-sm text-navy-500">{formatDate(today)}</p>
        </div>
        <Segmented
          label="Whose leads"
          value={scope}
          onChange={setScope}
          options={[
            { value: "all", label: "Everyone" },
            { value: "mine", label: "My leads" },
          ]}
        />
      </div>

      {leads.length === 0 ? (
        <EmptyState
          title={scope === "mine" ? "No leads are assigned to you" : "No leads yet"}
          action={
            <Link href="/clients/" className="text-sm font-medium text-accent hover:underline">
              Go to clients
            </Link>
          }
        >
          Charts appear here once there are leads to count.
        </EmptyState>
      ) : (
        <div className="space-y-4">
          <section aria-label="Totals" className="panel grid grid-cols-2 lg:grid-cols-5">
            <Stat label="Leads" value={s.total} note={`${s.addedThisWeek} added in 7 days`} />
            <Stat label="Contacts found" value={s.contacts} note={`${percent(s.contacts, s.total)} of leads`} />
            <Stat label="Emailed" value={s.emailed} note={`${percent(s.emailed, s.total)} of leads`} />
            <Stat label="Reply rate" value={percent(s.replied, s.emailed)} note={`${s.replied} replied of ${s.emailed}`} />
            <Stat label="Overdue" value={s.overdue} note={`${s.dueToday} more due today`} alert={s.overdue > 0} />
          </section>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card title="Emails and replies" note="By week, last 8 weeks" className="xl:col-span-2">
              <WeeklyChart weeks={s.weeks} />
            </Card>
            <Card title="Funnel" note="How far leads have got">
              <Funnel
                steps={[
                  { label: "All leads", n: s.total },
                  { label: "Emailed", n: s.emailed, of: s.total },
                  { label: "Replied", n: s.replied, of: s.emailed },
                  { label: "In talks", n: s.talks, of: s.replied },
                  { label: "Won", n: s.won, of: s.talks },
                ]}
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            <Card title="Leads by list" note="Where your leads come from">
              <Donut
                total={s.total}
                slices={slices.map((l, i) => ({ ...l, value: l.total, colour: LIST_COLOURS[i]! }))}
              />
            </Card>
            <Card title="Reply rate by list" note="Which kind of lead answers">
              {byList.every((l) => l.emailed === 0) ? (
                <p className="text-sm text-navy-500">Nobody has been emailed yet.</p>
              ) : (
                <ul className="space-y-3">
                  {byList
                    .filter((l) => l.emailed > 0)
                    .sort((a, b) => b.replied / b.emailed - a.replied / a.emailed)
                    .slice(0, 6)
                    .map((l) => (
                      <Bar
                        key={l.id}
                        label={l.name}
                        value={percent(l.replied, l.emailed)}
                        note={`${l.replied} of ${l.emailed}`}
                        width={l.replied / l.emailed}
                      />
                    ))}
                </ul>
              )}
            </Card>
            <Card title="Website health" note="From Check websites" className="lg:col-span-2 xl:col-span-1">
              <SiteHealth site={s.site} total={s.total} />
            </Card>
          </div>

          <Card title="Follow up next" note="Most overdue first">
            {due.length === 0 ? (
              <p className="text-sm text-navy-500">Nothing is due. You&apos;re up to date.</p>
            ) : (
              <ul className="divide-y divide-line">
                {due.map((c) => {
                  const late = daysBetween(c.followUpOn!, today);
                  return (
                    <li key={c._id}>
                      <Link
                        href={`/clients/view/?id=${c._id}`}
                        className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm hover:text-accent"
                      >
                        <span className="min-w-0 flex-1 basis-40 truncate font-medium">{c.name}</span>
                        <StatusBadge status={c.status} />
                        <span className="hidden w-32 truncate text-navy-500 md:block">{data.ownerName(c.ownerId) || "No owner"}</span>
                        <span className={cx("w-full font-mono text-xs md:w-24 md:text-right", late > 0 ? "text-danger" : "text-warning")}>
                          {late > 0 ? `${late} day${late === 1 ? "" : "s"} late` : "Today"}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function Card({ title, note, className, children }: { title: string; note: string; className?: string; children: ReactNode }) {
  return (
    <section className={cx("panel min-w-0 p-5 md:p-6", className)}>
      <h2 className="font-serif text-xl text-navy-900">{title}</h2>
      <p className="mb-5 text-xs text-navy-500">{note}</p>
      {children}
    </section>
  );
}

function Stat({ label, value, note, alert }: { label: string; value: ReactNode; note: string; alert?: boolean }) {
  return (
    <div className="border-line p-5 md:p-6 [&:nth-child(even)]:border-l [&:nth-child(n+3)]:border-t lg:[&:nth-child(n+2)]:border-l lg:[&:nth-child(n+3)]:border-t-0 max-lg:[&:last-child:nth-child(odd)]:col-span-2">
      <p className="text-sm text-navy-500">{label}</p>
      <p className={cx("mt-1 font-serif text-4xl tracking-tight md:text-5xl", alert ? "text-danger" : "text-navy-900")}>{value}</p>
      <p className="mt-1 text-xs text-navy-500">{note}</p>
    </div>
  );
}

function WeeklyChart({ weeks }: { weeks: Array<{ start: string; sent: number; replied: number }> }) {
  const max = Math.max(1, ...weeks.flatMap((w) => [w.sent, w.replied]));
  if (weeks.every((w) => !w.sent && !w.replied))
    return <p className="text-sm text-navy-500">No emails were marked as sent in the last 8 weeks.</p>;
  const bar = (n: number, colour: string) => (
    <span className="flex h-full w-full max-w-7 flex-col items-center justify-end">
      <span className="font-mono text-[11px] text-navy-700">{n || ""}</span>
      <span className="w-full rounded-t" style={{ height: `${(n / max) * 85}%`, minHeight: 2, background: colour }} />
    </span>
  );
  return (
    <figure>
      <figcaption className="mb-3 flex gap-4 text-xs text-navy-700">
        <Key colour="#0a7ab9">Emailed</Key>
        <Key colour="#0f1b33">Replied</Key>
      </figcaption>
      <ul className="flex gap-2 sm:gap-4">
        {weeks.map((w) => (
          <li key={w.start} className="min-w-0 flex-1" title={`Week of ${formatDate(w.start)}: ${w.sent} emailed, ${w.replied} replied`}>
            <div className="flex h-48 items-end justify-center gap-0.5 border-b border-navy-300 sm:gap-1" aria-hidden="true">
              {bar(w.sent, "#0a7ab9")}
              {bar(w.replied, "#0f1b33")}
            </div>
            <span className="mt-2 block text-center font-mono text-[10px] leading-tight text-navy-500 sm:text-[11px]">
              {formatShortDate(w.start)}
              <span className="sr-only">
                : {w.sent} emailed, {w.replied} replied
              </span>
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

function Funnel({ steps }: { steps: Array<{ label: string; n: number; of?: number }> }) {
  const max = Math.max(1, steps[0]?.n ?? 1);
  return (
    <ul className="space-y-3">
      {steps.map((s) => (
        <Bar
          key={s.label}
          label={s.label}
          value={String(s.n)}
          note={s.of !== undefined ? `${percent(s.n, s.of)} of the step above` : ""}
          width={s.n / max}
        />
      ))}
    </ul>
  );
}

function Bar({ label, value, note, width }: { label: string; value: string; note: string; width: number }) {
  return (
    <li className="text-sm">
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 truncate text-navy-900">{label}</span>
        <span className="ml-auto whitespace-nowrap text-xs text-navy-500">{note}</span>
        <span className="font-mono font-medium text-navy-900">{value}</span>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-accent-soft">
        <div className="h-2 rounded-full bg-chart" style={{ width: `${Math.min(1, width) * 100}%`, minWidth: width > 0 ? 6 : 0 }} />
      </div>
    </li>
  );
}

function Donut({ slices, total }: { slices: Array<{ id: string; name: string; value: number; colour: string }>; total: number }) {
  let before = 0;
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox="0 0 42 42" className="h-36 w-36 shrink-0" aria-hidden="true">
        <g transform="rotate(-90 21 21)" fill="none" strokeWidth="5.5">
          {slices.map((s) => {
            const share = (s.value / total) * 100;
            const offset = -before;
            before += share;
            return (
              <circle
                key={s.id}
                cx="21"
                cy="21"
                r="15.915"
                stroke={s.colour}
                strokeDasharray={`${Math.max(share - (slices.length > 1 ? 0.8 : 0), 0.3)} 100`}
                strokeDashoffset={offset}
              />
            );
          })}
        </g>
        <text x="21" y="23.4" textAnchor="middle" className="fill-navy-900 font-serif" fontSize="7">
          {total}
        </text>
      </svg>
      <ul className="min-w-0 flex-1 basis-36 space-y-2 text-sm">
        {slices.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.colour }} aria-hidden="true" />
            <span className="min-w-0 flex-1 truncate">{s.name}</span>
            <span className="font-mono text-xs text-navy-700">{s.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SiteHealth({ site, total }: { site: ReturnType<typeof leadStats>["site"]; total: number }) {
  const parts = [
    { label: "Working", n: site.ok, colour: "#0a7ab9" },
    { label: "Blocks checks", n: site.blocked, colour: "#e0a13a" },
    { label: "Dead", n: site.dead, colour: "#b42318" },
    { label: "Not checked", n: site.unchecked, colour: "#8292aa" },
    { label: "No website", n: site.none, colour: "#c3d3e0" },
  ];
  return (
    <>
      <div className="flex h-4 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {parts.map((p) => p.n > 0 && <span key={p.label} style={{ width: `${(p.n / total) * 100}%`, minWidth: 4, background: p.colour }} />)}
      </div>
      <ul className="mt-5 space-y-2 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: p.colour }} aria-hidden="true" />
            <span className="flex-1">{p.label}</span>
            <span className="font-mono text-xs text-navy-700">{p.n}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

function Key({ colour, children }: { colour: string; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-sm" style={{ background: colour }} aria-hidden="true" />
      {children}
    </span>
  );
}
