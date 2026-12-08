"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useAction, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { siteUrl } from "@convex/lib/siteCheck";
import { ClientForm, EMPTY_CLIENT, toCreateArgs } from "@/components/clients/ClientForm";
import { ImportDialog } from "@/components/clients/ImportDialog";
import { ListNameDialog } from "@/components/clients/ListNameDialog";
import { ConfirmDialog, Modal } from "@/components/Modal";
import { StatusBadge, StatusDot } from "@/components/StatusBadge";
import { useToast } from "@/components/toast";
import { Button, EmptyState, Input, Spinner, cx } from "@/components/ui";
import { clientsToRows } from "@/lib/clientCsv";
import { downloadText, toCsv } from "@/lib/csv";
import { followUpState, formatShortDate, todayIST } from "@/lib/dates";
import {
  EMPTY_FILTERS,
  NONE,
  activeFilterCount,
  detailFilterFields,
  marketOptions,
  matchesFilters,
  type ContactFilter,
  type LeadFilters,
  type SiteFilter,
} from "@/lib/leadFilters";
import { CLIENT_STATUSES, STATUS_LABELS, type ClientStatus } from "@/lib/status";
import { useLeadData, type Client } from "@/lib/useLeadData";

type Filter = "all" | ClientStatus | "overdue";
type SortKey = "name" | "status" | "emailedOn" | "followUpOn" | "owner" | "score";

export default function ClientsPage() {
  return (
    <Suspense fallback={<LoadingTable />}>
      <ClientsScreen />
    </Suspense>
  );
}

function ClientsScreen() {
  const router = useRouter();
  const params = useSearchParams();
  const listParam = params.get("list"); // null = all, "none" = no list, else a list id
  const data = useLeadData();
  const toast = useToast();
  const createClient = useMutation(api.clients.create);
  const removeList = useMutation(api.lists.remove);
  const checkSitesBatch = useAction(api.sites.check);
  const removeDead = useMutation(api.sites.removeDead);
  const [checking, setChecking] = useState<{ done: number; total: number } | null>(null);
  const stopChecking = useRef(false);
  const [deletingDead, setDeletingDead] = useState(false);
  const [editingKeywords, setEditingKeywords] = useState(false);

  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<LeadFilters>(EMPTY_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  // Each list has its own extra columns, so filters start fresh when the list changes.
  const [filtersFor, setFiltersFor] = useState(listParam);
  if (filtersFor !== listParam) {
    setFiltersFor(listParam);
    setFilters(EMPTY_FILTERS);
  }
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "name", dir: 1 });
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [deletingList, setDeletingList] = useState(false);

  const today = todayIST();
  const currentList = listParam && listParam !== "none" ? data.lists.find((l) => l._id === listParam) : undefined;
  const title = listParam === "none" ? "No list" : (currentList?.name ?? "All clients");

  // 1. Leads in this list, 2. matching the search, 3. counted per status, 4. filtered and sorted.
  const inList = useMemo(
    () =>
      data.clients.filter((c) =>
        listParam === null ? true : listParam === "none" ? !c.listId : c.listId === listParam,
      ),
    [data.clients, listParam],
  );

  const searched = useMemo(() => {
    const q = search.trim().toLowerCase();
    return inList.filter(
      (c) =>
        matchesFilters(c, filters) &&
        (!q ||
          [c.name, c.contactPerson, c.email, c.website, c.market, ...(c.details ?? []).map((d) => d.value)].some((f) =>
            f?.toLowerCase().includes(q),
          )),
    );
  }, [inList, search, filters]);

  const activeFilters = activeFilterCount(filters);
  const narrowed = activeFilters > 0 || search.trim() !== "" || filter !== "all";

  const counts = useMemo(() => {
    const byStatus = Object.fromEntries(CLIENT_STATUSES.map((s) => [s, 0])) as Record<ClientStatus, number>;
    let overdue = 0;
    for (const c of searched) {
      byStatus[c.status]++;
      if (followUpState(c, today) === "overdue") overdue++;
    }
    return { all: searched.length, overdue, ...byStatus };
  }, [searched, today]);

  const rows = useMemo(() => {
    const filtered = searched.filter((c) =>
      filter === "all" ? true : filter === "overdue" ? followUpState(c, today) === "overdue" : c.status === filter,
    );
    const value = (c: Client): string | number => {
      switch (sort.key) {
        case "name":
          return c.name.toLowerCase();
        case "status":
          return CLIENT_STATUSES.indexOf(c.status);
        case "owner":
          return data.ownerName(c.ownerId).toLowerCase() || "￿";
        case "score":
          return c.score ?? -Infinity;
        default:
          return c[sort.key] ?? "￿"; // empty dates last
      }
    };
    return [...filtered].sort((a, b) => {
      const va = value(a);
      const vb = value(b);
      return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
    });
  }, [searched, filter, sort, today, data]);

  const showScore = inList.some((c) => c.score !== undefined);
  const showList = listParam === null && data.lists.length > 0;

  function exportCsv() {
    // Exports what's on screen: the whole list, or only the leads left after search and filters.
    const csv = toCsv(
      clientsToRows(narrowed ? rows : inList, {
        owner: data.ownerName,
        list: listParam === null ? data.listName : undefined,
      }),
    );
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    downloadText(`arcaven-${slug || "clients"}${narrowed ? "-filtered" : ""}-${today}.csv`, csv);
  }

  const deadShown = filters.site === "dead" ? rows.filter((c) => c.siteStatus === "dead") : [];

  /** Checks the websites of the leads on screen, 20 at a time, and then shows the dead ones. */
  async function checkSites() {
    const targets = rows.filter((c) => siteUrl(c.website)).map((c) => c._id);
    if (targets.length === 0) {
      toast.error("None of the leads shown have a website to check.");
      return;
    }
    stopChecking.current = false;
    setChecking({ done: 0, total: targets.length });
    let dead = 0;
    let done = 0;
    try {
      for (let i = 0; i < targets.length && !stopChecking.current; i += 20) {
        const batch = targets.slice(i, i + 20);
        const r = await checkSitesBatch({ ids: batch });
        dead += r.dead;
        done += batch.length;
        setChecking({ done, total: targets.length });
      }
      toast.success(`Checked ${done} website${done === 1 ? "" : "s"}: ${dead} dead`);
      if (dead > 0) {
        setFilters({ ...filters, site: "dead" });
        setShowFilters(true);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Checking websites failed. Try again.");
    } finally {
      setChecking(null);
    }
  }

  if (data.loading) return <LoadingTable />;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold tracking-tight text-navy-900">{title}</h1>
          <p className="text-sm text-navy-500">
            {inList.length} lead{inList.length === 1 ? "" : "s"}
            {currentList && (
              <>
                {" · "}
                <button type="button" className="hover:text-accent hover:underline" onClick={() => setRenaming(true)}>
                  Rename
                </button>
                {" · "}
                <button type="button" className="hover:text-danger hover:underline" onClick={() => setDeletingList(true)}>
                  Delete list
                </button>
              </>
            )}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setImporting(true)}>
            Import
          </Button>
          <Button size="sm" onClick={exportCsv} disabled={(narrowed ? rows : inList).length === 0}>
            {narrowed ? `Export ${rows.length} shown` : "Export CSV"}
          </Button>
          <Button size="sm" variant="primary" onClick={() => setAdding(true)}>
            + Add client
          </Button>
        </div>
      </div>

      <MobileListPicker lists={data.lists} counts={data.countByList} value={listParam} total={data.clients.length} />

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <label htmlFor="client-search" className="sr-only">
          Search clients
        </label>
        <Input
          id="client-search"
          type="search"
          placeholder="Search name, contact, email, website…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md flex-1"
        />
        <Button
          aria-expanded={showFilters}
          aria-controls="lead-filters"
          variant={activeFilters > 0 ? "primary" : "secondary"}
          onClick={() => setShowFilters((v) => !v)}
        >
          Filters{activeFilters > 0 ? ` (${activeFilters})` : ""}
        </Button>
        {checking ? (
          <span className="flex items-center gap-2 text-sm text-navy-700" role="status">
            <Spinner className="h-4 w-4" /> Checking websites {checking.done}/{checking.total}…
            <Button size="sm" variant="ghost" onClick={() => (stopChecking.current = true)}>
              Stop
            </Button>
          </span>
        ) : (
          <Button onClick={checkSites} disabled={rows.length === 0} title="Opens each shown lead's website and marks the dead ones">
            Check websites
          </Button>
        )}
        <Button variant="ghost" onClick={() => setEditingKeywords(true)} title="Words that mark a website as dead">
          Dead-site keywords
        </Button>
        {narrowed && (
          <span className="text-sm text-navy-500">
            {rows.length} of {inList.length} shown
          </span>
        )}
      </div>

      {showFilters && (
        <FilterPanel
          leads={inList}
          filters={filters}
          setFilters={setFilters}
          team={data.team}
          onClear={() => setFilters(EMPTY_FILTERS)}
        />
      )}

      {deadShown.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-danger/30 bg-danger-soft/40 px-4 py-3 text-sm text-navy-900">
          <span>
            {deadShown.length} lead{deadShown.length === 1 ? " has a" : "s have"} a dead website (checked twice: not found,
            parked, expired, closed or not loading).
          </span>
          <Button size="sm" variant="danger" onClick={() => setDeletingDead(true)}>
            Delete {deadShown.length} dead lead{deadShown.length === 1 ? "" : "s"}
          </Button>
        </div>
      )}

      <StatusFilters filter={filter} setFilter={setFilter} counts={counts} />

      {inList.length === 0 ? (
        <EmptyState
          title={listParam === null ? "No clients yet" : "This list is empty"}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button variant="primary" onClick={() => setAdding(true)}>
                + Add client
              </Button>
              <Button onClick={() => setImporting(true)}>Import from CSV or Sheets</Button>
            </div>
          }
        >
          Add leads one by one, or import a whole sheet at once.
        </EmptyState>
      ) : rows.length === 0 ? (
        <EmptyState
          title="Nothing matches"
          action={
            <Button
              onClick={() => {
                setSearch("");
                setFilter("all");
                setFilters(EMPTY_FILTERS);
              }}
            >
              Clear search and filters
            </Button>
          }
        >
          No leads match {search ? `“${search}”` : "this filter"}.
        </EmptyState>
      ) : (
        <>
          <ClientTable
            rows={rows}
            sort={sort}
            setSort={setSort}
            showScore={showScore}
            showList={showList}
            ownerName={data.ownerName}
            listName={data.listName}
            today={today}
            onOpen={(id) => router.push(`/clients/view/?id=${id}`)}
          />
          <ClientCards rows={rows} ownerName={data.ownerName} today={today} />
        </>
      )}

      <Modal open={adding} onClose={() => setAdding(false)} title="Add client" size="lg">
        {adding && (
          <ClientForm
            initial={{ ...EMPTY_CLIENT, listId: currentList?._id ?? "" }}
            team={data.team}
            lists={data.lists}
            submitLabel="Add client"
            onCancel={() => setAdding(false)}
            onSubmit={async (values) => {
              await createClient(toCreateArgs(values));
              setAdding(false);
              toast.success(`${values.name.trim()} added`);
            }}
          />
        )}
      </Modal>

      <ImportDialog
        open={importing}
        onClose={() => setImporting(false)}
        clients={data.clients}
        team={data.team}
        lists={data.lists}
        defaultListId={currentList?._id}
        onDone={(listId, created) => {
          toast.success(`${created} lead${created === 1 ? "" : "s"} imported`);
          if (listId && listId !== listParam) router.push(`/clients/?list=${listId}`);
        }}
      />

      <KeywordsDialog open={editingKeywords} onClose={() => setEditingKeywords(false)} />

      <ConfirmDialog
        open={deletingDead}
        onClose={() => setDeletingDead(false)}
        title={`Delete ${deadShown.length} lead${deadShown.length === 1 ? "" : "s"} with dead websites?`}
        confirmLabel={`Delete ${deadShown.length}`}
        message={
          <>
            <span className="block">
              Their notes go too, and this can&apos;t be undone. Export them first if you want a copy. Leads with invoices are
              kept.
            </span>
            <span className="mt-2 block max-h-48 overflow-y-auto text-xs text-navy-500">
              {deadShown.map((c) => (
                <span key={c._id} className="block truncate">
                  {c.name} · {c.websiteKey ?? c.website} · {c.siteNote}
                </span>
              ))}
            </span>
          </>
        }
        onConfirm={async () => {
          let deleted = 0;
          let skipped = 0;
          const ids = deadShown.map((c) => c._id);
          for (let i = 0; i < ids.length; i += 50) {
            const r = await removeDead({ ids: ids.slice(i, i + 50) });
            deleted += r.deleted;
            skipped += r.skipped;
          }
          setDeletingDead(false);
          toast.success(`${deleted} lead${deleted === 1 ? "" : "s"} deleted${skipped ? `, ${skipped} kept (invoices)` : ""}`);
        }}
      />

      {currentList && (
        <>
          <ListNameDialog
            open={renaming}
            onClose={() => setRenaming(false)}
            list={currentList}
            onSaved={() => toast.success("List renamed")}
          />
          <ConfirmDialog
            open={deletingList}
            onClose={() => setDeletingList(false)}
            title={`Delete “${currentList.name}”?`}
            message={
              inList.length > 0
                ? `This list still has ${inList.length} lead${inList.length === 1 ? "" : "s"}. Move or delete them first.`
                : "The list is empty. Deleting it can't be undone."
            }
            confirmLabel="Delete list"
            onConfirm={async () => {
              await removeList({ id: currentList._id as Id<"leadLists"> });
              toast.success("List deleted");
              router.push("/clients/");
            }}
          />
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------

/** The team's own phrases that mark a site dead (e.g. "store closed"), used by Check websites. */
function KeywordsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const keywords = useQuery(api.sites.listKeywords, open ? {} : "skip");
  const add = useMutation(api.sites.addKeyword);
  const remove = useMutation(api.sites.removeKeyword);
  const toast = useToast();
  const [phrase, setPhrase] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!phrase.trim()) return;
    setBusy(true);
    try {
      await add({ phrase });
      setPhrase("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't add that keyword.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dead-site keywords"
      description="When Check websites finds one of these in a site's title or text, or in the lead's name, it marks the site dead. Built-in checks (404, parked, for sale, password page, coming soon…) always run too."
      footer={<Button onClick={onClose}>Done</Button>}
    >
      <form onSubmit={submit} className="mb-4 flex gap-2">
        <label htmlFor="kw-new" className="sr-only">
          New keyword
        </label>
        <Input
          id="kw-new"
          placeholder="e.g. store closed"
          value={phrase}
          maxLength={100}
          onChange={(e) => setPhrase(e.target.value)}
        />
        <Button type="submit" variant="primary" loading={busy} disabled={phrase.trim().length < 3}>
          Add
        </Button>
      </form>
      {keywords === undefined ? (
        <Spinner />
      ) : keywords.length === 0 ? (
        <p className="text-sm text-navy-500">No keywords yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-md border border-line">
          {keywords.map((k) => (
            <li key={k._id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 truncate">{k.phrase}</span>
              <Button size="sm" variant="ghost" onClick={() => remove({ id: k._id })} aria-label={`Remove ${k.phrase}`}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-navy-500">Run Check websites again after adding keywords.</p>
    </Modal>
  );
}

const selectClass =
  "h-10 w-full rounded-md border border-line bg-surface px-3 text-sm text-navy-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20";

function FilterSelect({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-navy-500">
        {label}
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={selectClass}>
        {children}
      </select>
    </div>
  );
}

/** Market, owner, score, contact details and any shared extra columns (Helpdesk, Segment…). */
function FilterPanel({
  leads,
  filters,
  setFilters,
  team,
  onClear,
}: {
  leads: Client[];
  filters: LeadFilters;
  setFilters: (f: LeadFilters) => void;
  team: Array<{ _id: string; fullName: string; active: boolean }>;
  onClear: () => void;
}) {
  const markets = useMemo(() => marketOptions(leads), [leads]);
  const detailFields = useMemo(() => detailFilterFields(leads), [leads]);
  const hasScores = leads.some((c) => c.score !== undefined);
  const unassigned = leads.filter((c) => !c.ownerId).length;
  const noMarket = leads.filter((c) => !c.market?.trim()).length;
  const siteCounts = useMemo(() => {
    const n = { ok: 0, dead: 0, blocked: 0, unchecked: 0, nosite: 0 };
    for (const c of leads) {
      if (!c.website?.trim()) n.nosite++;
      else n[c.siteStatus ?? "unchecked"]++;
    }
    return n;
  }, [leads]);
  const set = (patch: Partial<LeadFilters>) => setFilters({ ...filters, ...patch });

  return (
    <div
      id="lead-filters"
      role="group"
      aria-label="More filters"
      className="mb-4 rounded-lg border border-line bg-surface p-4"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {markets.length > 0 && (
          <FilterSelect id="f-market" label="Market" value={filters.market} onChange={(market) => set({ market })}>
            <option value="">Any market</option>
            {markets.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label} ({o.count})
              </option>
            ))}
            {noMarket > 0 && <option value={NONE}>Not set ({noMarket})</option>}
          </FilterSelect>
        )}
        <FilterSelect id="f-owner" label="Owner" value={filters.owner} onChange={(owner) => set({ owner })}>
          <option value="">Anyone</option>
          {team
            .filter((m) => m.active || leads.some((c) => c.ownerId === m._id))
            .map((m) => (
              <option key={m._id} value={m._id}>
                {m.fullName}
              </option>
            ))}
          <option value={NONE}>Unassigned ({unassigned})</option>
        </FilterSelect>
        <FilterSelect
          id="f-contact"
          label="Contact details"
          value={filters.contact}
          onChange={(contact) => set({ contact: contact as ContactFilter })}
        >
          <option value="">Any</option>
          <option value="email">Has email</option>
          <option value="phone">Has phone</option>
          <option value="any">Has email or phone</option>
          <option value="none">No email or phone</option>
        </FilterSelect>
        <FilterSelect
          id="f-site"
          label="Website"
          value={filters.site}
          onChange={(site) => set({ site: site as SiteFilter })}
        >
          <option value="">Any</option>
          <option value="ok">Working ({siteCounts.ok})</option>
          <option value="dead">Dead ({siteCounts.dead})</option>
          <option value="blocked">Up, blocks checks ({siteCounts.blocked})</option>
          <option value="unchecked">Not checked yet ({siteCounts.unchecked})</option>
          <option value="nosite">No website ({siteCounts.nosite})</option>
        </FilterSelect>
        {hasScores && (
          <div className="min-w-0">
            <label htmlFor="f-score" className="mb-1 block text-xs font-medium text-navy-500">
              Minimum score
            </label>
            <Input
              id="f-score"
              type="number"
              inputMode="decimal"
              placeholder="Any"
              value={filters.minScore}
              onChange={(e) => set({ minScore: e.target.value })}
            />
          </div>
        )}
        {detailFields.map(({ label, options }) => (
          <FilterSelect
            key={label}
            id={`f-detail-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}
            label={label}
            value={filters.details[label] ?? ""}
            onChange={(v) => set({ details: { ...filters.details, [label]: v } })}
          >
            <option value="">Any</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label} ({o.count})
              </option>
            ))}
            <option value={NONE}>Not set</option>
          </FilterSelect>
        ))}
      </div>
      {activeFilterCount(filters) > 0 && (
        <div className="mt-3">
          <Button size="sm" variant="ghost" onClick={onClear}>
            Clear filters
          </Button>
        </div>
      )}
    </div>
  );
}

function StatusFilters({
  filter,
  setFilter,
  counts,
}: {
  filter: Filter;
  setFilter: (f: Filter) => void;
  counts: Record<Filter, number>;
}) {
  const items: Array<{ key: Filter; label: string }> = [
    { key: "all", label: "All" },
    ...CLIENT_STATUSES.map((s) => ({ key: s as Filter, label: STATUS_LABELS[s] })),
    { key: "overdue", label: "Overdue" },
  ];
  return (
    <div className="-mx-4 mb-4 overflow-x-auto px-4 md:mx-0 md:px-0">
      <div role="group" aria-label="Filter by status" className="flex w-max gap-1 border-b border-line">
        {items.map(({ key, label }) => {
          const active = filter === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(key)}
              className={cx(
                "-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors",
                active ? "border-accent text-accent" : "border-transparent text-navy-500 hover:text-navy-900",
                key === "overdue" && counts.overdue > 0 && !active && "text-danger",
              )}
            >
              {key !== "all" && key !== "overdue" && <StatusDot status={key} />}
              {label}
              <span className={cx("rounded px-1.5 text-xs", active ? "bg-accent-soft" : "bg-canvas")}>{counts[key]}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SortHeader({
  label,
  k,
  sort,
  setSort,
  className,
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: 1 | -1 };
  setSort: (s: { key: SortKey; dir: 1 | -1 }) => void;
  className?: string;
}) {
  const active = sort.key === k;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}
      className={cx("px-3 py-2 font-medium", className)}
    >
      <button
        type="button"
        onClick={() => setSort({ key: k, dir: active ? (sort.dir === 1 ? -1 : 1) : k === "score" ? -1 : 1 })}
        className={cx("inline-flex items-center gap-1 hover:text-navy-900", active && "text-navy-900")}
      >
        {label}
        <span aria-hidden="true" className="text-[10px]">
          {active ? (sort.dir === 1 ? "▲" : "▼") : ""}
        </span>
      </button>
    </th>
  );
}

function ClientTable({
  rows,
  sort,
  setSort,
  showScore,
  showList,
  ownerName,
  listName,
  today,
  onOpen,
}: {
  rows: Client[];
  sort: { key: SortKey; dir: 1 | -1 };
  setSort: (s: { key: SortKey; dir: 1 | -1 }) => void;
  showScore: boolean;
  showList: boolean;
  ownerName: (id: string | undefined) => string;
  listName: (id: string | undefined) => string;
  today: string;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="hidden overflow-x-auto rounded-lg border border-line bg-surface md:block">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-line bg-canvas/60 text-xs text-navy-500">
          <tr>
            <SortHeader label="Client" k="name" sort={sort} setSort={setSort} className="w-[34%]" />
            <SortHeader label="Status" k="status" sort={sort} setSort={setSort} />
            <SortHeader label="Emailed on" k="emailedOn" sort={sort} setSort={setSort} />
            <SortHeader label="Follow up" k="followUpOn" sort={sort} setSort={setSort} />
            <SortHeader label="Owner" k="owner" sort={sort} setSort={setSort} />
            {showScore && <SortHeader label="Score" k="score" sort={sort} setSort={setSort} className="text-right" />}
            {showList && (
              <th scope="col" className="px-3 py-2 font-medium">
                List
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => {
            const fu = followUpState(c, today);
            return (
              <tr
                key={c._id}
                onClick={() => onOpen(c._id)}
                className={cx(
                  "cursor-pointer border-b border-line last:border-0 hover:bg-canvas",
                  fu === "overdue" && "bg-danger-soft/40",
                )}
              >
                <td className="max-w-0 px-3 py-2.5">
                  <Link
                    href={`/clients/view/?id=${c._id}`}
                    onClick={(e) => e.stopPropagation()}
                    className="block truncate font-medium text-navy-900 hover:text-accent"
                  >
                    {c.name}
                  </Link>
                  <span className="block truncate text-xs text-navy-500">
                    {c.siteStatus === "dead" && (
                      <span className="font-medium text-danger" title={c.siteNote}>
                        Site dead ·{" "}
                      </span>
                    )}
                    {[c.contactPerson, c.websiteKey ?? c.website, c.market].filter(Boolean).join(" · ") || " "}
                  </span>
                </td>
                <td className="px-3 py-2.5">
                  <StatusBadge status={c.status} />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-navy-700">{formatShortDate(c.emailedOn, today) || "—"}</td>
                <td className="whitespace-nowrap px-3 py-2.5">
                  <FollowUp date={c.followUpOn} state={fu} today={today} />
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-navy-700">{ownerName(c.ownerId) || "—"}</td>
                {showScore && <td className="px-3 py-2.5 text-right tabular-nums text-navy-700">{c.score ?? "—"}</td>}
                {showList && <td className="whitespace-nowrap px-3 py-2.5 text-navy-500">{c.listId ? listName(c.listId) : "—"}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function FollowUp({ date, state, today }: { date?: string; state: ReturnType<typeof followUpState>; today: string }) {
  if (!date) return <span className="text-navy-300">—</span>;
  const text = formatShortDate(date, today);
  if (state === "overdue")
    return (
      <span className="font-medium text-danger">
        {text} <span className="text-xs">· overdue</span>
      </span>
    );
  if (state === "today") return <span className="font-medium text-warning">Today</span>;
  return <span className="text-navy-700">{text}</span>;
}

/** Phones: a simple card list instead of the wide table. */
function ClientCards({
  rows,
  ownerName,
  today,
}: {
  rows: Client[];
  ownerName: (id: string | undefined) => string;
  today: string;
}) {
  return (
    <ul className="space-y-2 md:hidden">
      {rows.map((c) => {
        const fu = followUpState(c, today);
        return (
          <li key={c._id}>
            <Link
              href={`/clients/view/?id=${c._id}`}
              className={cx(
                "block rounded-lg border bg-surface px-4 py-3 active:bg-canvas",
                fu === "overdue" ? "border-danger/40" : "border-line",
              )}
            >
              <div className="flex items-start justify-between gap-3">
                <span className="min-w-0 truncate font-medium text-navy-900">{c.name}</span>
                <StatusBadge status={c.status} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-navy-500">
                {c.followUpOn && (
                  <span>
                    Follow up: <FollowUp date={c.followUpOn} state={fu} today={today} />
                  </span>
                )}
                {c.emailedOn && <span>Emailed {formatShortDate(c.emailedOn, today)}</span>}
                {c.ownerId && <span>{ownerName(c.ownerId)}</span>}
                {c.score !== undefined && <span>Score {c.score}</span>}
                {c.siteStatus === "dead" && <span className="font-medium text-danger">Site dead: {c.siteNote}</span>}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function MobileListPicker({
  lists,
  counts,
  value,
  total,
}: {
  lists: Array<{ _id: string; name: string }>;
  counts: Map<string, number>;
  value: string | null;
  total: number;
}) {
  const router = useRouter();
  if (lists.length === 0) return null;
  return (
    <div className="mb-3 md:hidden">
      <label htmlFor="mobile-list" className="sr-only">
        List
      </label>
      <select
        id="mobile-list"
        value={value ?? ""}
        onChange={(e) => router.push(e.target.value ? `/clients/?list=${e.target.value}` : "/clients/")}
        className="h-10 w-full rounded-md border border-line bg-surface px-3 text-sm"
      >
        <option value="">All clients ({total})</option>
        {lists.map((l) => (
          <option key={l._id} value={l._id}>
            {l.name} ({counts.get(l._id) ?? 0})
          </option>
        ))}
        {(counts.get("none") ?? 0) > 0 && <option value="none">No list ({counts.get("none")})</option>}
      </select>
    </div>
  );
}

function LoadingTable() {
  return (
    <div role="status" aria-label="Loading clients" className="space-y-3">
      <div className="h-7 w-48 animate-pulse rounded bg-line" />
      <div className="h-10 w-full max-w-md animate-pulse rounded bg-line/70" />
      <div className="rounded-lg border border-line bg-surface">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 border-b border-line px-4 py-3.5 last:border-0">
            <div className="h-4 w-1/3 animate-pulse rounded bg-line/80" />
            <div className="h-4 w-20 animate-pulse rounded bg-line/60" />
            <div className="h-4 w-16 animate-pulse rounded bg-line/50" />
          </div>
        ))}
      </div>
      <span className="sr-only">
        <Spinner /> Loading…
      </span>
    </div>
  );
}
