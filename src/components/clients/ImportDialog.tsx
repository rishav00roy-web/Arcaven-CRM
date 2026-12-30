"use client";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { useMutation } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Modal } from "@/components/Modal";
import { Button, Field, Input, Notice, cx } from "@/components/ui";
import { errorMessage } from "@/lib/auth";
import { planImport, type ImportPlan, type ImportRow } from "@/lib/clientCsv";
import { parseCsv } from "@/lib/csv";
import { tenScore } from "@/lib/score";
import type { Client, LeadList, TeamMemberOption } from "@/lib/useLeadData";

const BATCH = 100;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const NEW_LIST = "__new__";

type Step = "source" | "preview" | "importing" | "done";

/**
 * Import leads from a CSV file or from cells copied out of Google Sheets / Excel.
 * Shows a preview first: what will be added, skipped as duplicates, or has problems.
 */
export function ImportDialog({
  open,
  onClose,
  clients,
  team,
  lists,
  defaultListId,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  clients: Client[];
  team: TeamMemberOption[];
  lists: LeadList[];
  defaultListId?: string;
  onDone: (listId: string | undefined, created: number) => void;
}) {
  const importMany = useMutation(api.clients.importMany);
  const createList = useMutation(api.lists.create);
  const fileInput = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("source");
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [pasted, setPasted] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [listChoice, setListChoice] = useState<string>(defaultListId ?? "");
  const [newListName, setNewListName] = useState("");
  const [progress, setProgress] = useState({ done: 0, created: 0, skipped: 0 });
  const [error, setError] = useState<string | null>(null);

  // Each time it opens, start in the list the user is looking at.
  useEffect(() => {
    if (open) setListChoice(defaultListId ?? "");
  }, [open, defaultListId]);

  function reset() {
    setStep("source");
    setPasted("");
    setSourceName("");
    setPlan(null);
    setError(null);
    setListChoice(defaultListId ?? "");
    setNewListName("");
    setProgress({ done: 0, created: 0, skipped: 0 });
  }

  function close() {
    if (step === "importing") return;
    reset();
    onClose();
  }

  function analyse(text: string, name: string) {
    setError(null);
    const existing = {
      emails: clients.flatMap((c) => (c.email ? [c.email] : [])),
      websiteKeys: clients.flatMap((c) => (c.websiteKey ? [c.websiteKey] : [])),
    };
    const result = planImport(parseCsv(text), team, existing);
    if (result.fatal) {
      setError(result.fatal);
      return;
    }
    setPlan(result);
    setSourceName(name);
    // Suggest a new list named after the file / sheet tab, unless a list is already chosen.
    if (!listChoice) {
      const guess = name.replace(/\.(csv|tsv|txt)$/i, "").replace(/[-_]+/g, " ").trim();
      const match = lists.find((l) => l.name.toLowerCase() === guess.toLowerCase());
      if (match) setListChoice(match._id);
      else if (guess && guess !== "Pasted rows") {
        setListChoice(NEW_LIST);
        setNewListName(guess.slice(0, 60));
      }
    }
    setStep("preview");
  }

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("That file is over 5 MB. Split it into smaller files.");
      return;
    }
    if (/\.(xlsx|xls|numbers)$/i.test(file.name)) {
      setError("That's a spreadsheet file, not CSV. In Excel or Google Sheets use File → Download → CSV, or copy the cells and use “Paste cells”.");
      return;
    }
    analyse(await file.text(), file.name);
  }

  async function runImport() {
    if (!plan) return;
    setError(null);
    let listId: Id<"leadLists"> | undefined;
    try {
      if (listChoice === NEW_LIST) {
        if (!newListName.trim()) {
          setError("Give the new list a name.");
          return;
        }
        listId = await createList({ name: newListName });
      } else if (listChoice) {
        listId = listChoice as Id<"leadLists">;
      }
    } catch (e) {
      setError(errorMessage(e));
      return;
    }

    setStep("importing");
    const rows = plan.ready.map(toArgs);
    let created = 0;
    let skipped = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
      try {
        const r = await importMany({ listId, rows: rows.slice(i, i + BATCH) });
        created += r.created;
        skipped += r.skipped;
        setProgress({ done: Math.min(i + BATCH, rows.length), created, skipped });
      } catch (e) {
        setProgress({ done: i, created, skipped });
        setError(
          `Stopped at row ${plan.ready[i]?.line ?? "?"}: ${errorMessage(e)} ` +
            `${created} lead${created === 1 ? " was" : "s were"} imported before that. Fix the file and import again: rows already imported will be skipped as duplicates.`,
        );
        setStep("done");
        return;
      }
    }
    setStep("done");
    onDone(listId, created);
  }

  const listLabel = listChoice === NEW_LIST ? newListName : lists.find((l) => l._id === listChoice)?.name;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import leads"
      size="lg"
      description={
        step === "source"
          ? "From a CSV file, or copy the cells (including the header row) from Google Sheets or Excel and paste them."
          : sourceName
      }
      footer={
        step === "source" ? (
          <>
            <Button onClick={close}>Cancel</Button>
            {mode === "paste" && (
              <Button variant="primary" disabled={!pasted.trim()} onClick={() => analyse(pasted, "Pasted rows")}>
                Check rows
              </Button>
            )}
          </>
        ) : step === "preview" && plan ? (
          <>
            <Button onClick={() => setStep("source")}>Back</Button>
            <Button variant="primary" disabled={plan.ready.length === 0} onClick={runImport}>
              Import {plan.ready.length} lead{plan.ready.length === 1 ? "" : "s"}
              {listLabel ? ` into ${listLabel}` : ""}
            </Button>
          </>
        ) : step === "done" ? (
          <Button variant="primary" onClick={close}>
            Close
          </Button>
        ) : null
      }
    >
      {error && (
        <div className="mb-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}

      {step === "source" && (
        <div className="space-y-4">
          <div role="tablist" aria-label="Import from" className="inline-flex rounded-md border border-line p-0.5">
            {(["file", "paste"] as const).map((m) => (
              <button
                key={m}
                role="tab"
                aria-selected={mode === m}
                type="button"
                onClick={() => setMode(m)}
                className={cx(
                  "rounded px-3 py-1.5 text-sm font-medium",
                  mode === m ? "bg-accent-soft text-accent" : "text-navy-500 hover:text-navy-900",
                )}
              >
                {m === "file" ? "CSV file" : "Paste cells"}
              </button>
            ))}
          </div>

          {mode === "file" ? (
            <div className="rounded-lg border border-dashed border-line px-4 py-8 text-center">
              <p className="text-sm text-navy-700">Choose a .csv file (up to 5 MB, 2,000 rows).</p>
              <p className="mt-1 text-xs text-navy-500">Google Sheets: File → Download → Comma-separated values (.csv), one tab at a time.</p>
              <input
                ref={fileInput}
                type="file"
                accept=".csv,.tsv,.txt,text/csv"
                className="sr-only"
                onChange={(e) => {
                  void onFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <Button className="mt-4" variant="primary" onClick={() => fileInput.current?.click()}>
                Choose file
              </Button>
            </div>
          ) : (
            <Field label="Paste the cells here (first row = column names)" htmlFor="paste">
              <textarea
                id="paste"
                rows={8}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                className="w-full rounded-md border border-line bg-surface px-3 py-2 font-mono text-xs text-navy-900 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
                placeholder={"Store\tWebsite\tCountry\tEmail\nOliver Logan\toliverlogan.com\tUS\thello@oliverlogan.com"}
              />
            </Field>
          )}

          <details className="text-sm text-navy-500">
            <summary className="cursor-pointer font-medium text-navy-700">Which columns are understood?</summary>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>
                <b>Name</b> (or Brand, Store, Company, Agency) is the only required column.
              </li>
              <li>Contact person / Who to contact, Email, Phone, Website, Market / Country, Score, Status, Owner, Emailed on, Replied on, Follow up, Notes.</li>
              <li>Any other column (Helpdesk, Segment, Signal, Instagram…) is kept as an extra detail on each lead.</li>
              <li>Columns marked as email guesses or “not verified” are skipped.</li>
              <li>Dates like 2026-12-07, 07/12/2026 or 7 Dec 2026 all work (day first).</li>
            </ul>
          </details>
        </div>
      )}

      {step === "preview" && plan && (
        <Preview
          plan={plan}
          lists={lists}
          listChoice={listChoice}
          setListChoice={setListChoice}
          newListName={newListName}
          setNewListName={setNewListName}
        />
      )}

      {(step === "importing" || step === "done") && plan && (
        <div className="space-y-3 py-2" aria-live="polite">
          <div className="h-2 overflow-hidden rounded-full bg-canvas">
            <div
              className="h-full bg-accent transition-all"
              style={{ width: `${plan.ready.length ? (progress.done / plan.ready.length) * 100 : 100}%` }}
            />
          </div>
          <p className="text-sm text-navy-700">
            {step === "importing"
              ? `Importing… ${progress.done} of ${plan.ready.length}`
              : `Done. ${progress.created} lead${progress.created === 1 ? "" : "s"} added` +
                (progress.skipped ? `, ${progress.skipped} skipped because someone added them meanwhile` : "") +
                (listLabel ? ` to ${listLabel}.` : ".")}
          </p>
        </div>
      )}
    </Modal>
  );
}

function Preview({
  plan,
  lists,
  listChoice,
  setListChoice,
  newListName,
  setNewListName,
}: {
  plan: ImportPlan;
  lists: LeadList[];
  listChoice: string;
  setListChoice: (v: string) => void;
  newListName: string;
  setNewListName: (v: string) => void;
}) {
  const sample = useMemo(() => plan.ready.slice(0, 5), [plan]);
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Ready to add" value={plan.ready.length} tone="good" />
        <Stat label="Already in CRM / repeated" value={plan.duplicates.length} />
        <Stat label="Can't import" value={plan.errors.length} tone={plan.errors.length ? "bad" : undefined} />
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Put them in list" htmlFor="import-list">
          <select
            id="import-list"
            value={listChoice}
            onChange={(e) => setListChoice(e.target.value)}
            className="h-10 w-full rounded-md border border-line bg-surface px-3 text-sm focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20"
          >
            <option value="">No list</option>
            {lists.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name}
              </option>
            ))}
            <option value={NEW_LIST}>+ New list…</option>
          </select>
        </Field>
        {listChoice === NEW_LIST && (
          <Field label="New list name" htmlFor="import-new-list">
            <Input id="import-new-list" value={newListName} onChange={(e) => setNewListName(e.target.value)} placeholder="e.g. Realtors – NZ" />
          </Field>
        )}
      </div>

      {plan.detailColumns.length > 0 && (
        <p className="text-navy-700">
          <b>Kept as extra details:</b> {plan.detailColumns.join(", ")}
        </p>
      )}
      {plan.skippedColumns.length > 0 && (
        <p className="text-navy-700">
          <b>Not imported:</b> {plan.skippedColumns.join(", ")}
        </p>
      )}

      {sample.length > 0 && (
        <div className="overflow-x-auto rounded-md border border-line">
          <table className="w-full text-left text-xs">
            <thead className="bg-canvas text-navy-500">
              <tr>
                <th className="px-3 py-2 font-medium">Row</th>
                <th className="px-3 py-2 font-medium">Name</th>
                <th className="px-3 py-2 font-medium">Email</th>
                <th className="px-3 py-2 font-medium">Website</th>
                <th className="px-3 py-2 font-medium">Score</th>
              </tr>
            </thead>
            <tbody>
              {sample.map((r) => (
                <tr key={r.line} className="border-t border-line">
                  <td className="px-3 py-1.5 text-navy-500">{r.line}</td>
                  <td className="px-3 py-1.5">{r.name}</td>
                  <td className="px-3 py-1.5">{r.email ?? "—"}</td>
                  <td className="px-3 py-1.5">{r.website ?? "—"}</td>
                  <td className="px-3 py-1.5">{r.score === undefined ? "—" : tenScore(r.score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {plan.ready.length > sample.length && (
            <p className="border-t border-line px-3 py-1.5 text-xs text-navy-500">…and {plan.ready.length - sample.length} more</p>
          )}
        </div>
      )}

      <Issues title="Can't import" items={plan.errors.map((e) => `Row ${e.line}: ${e.message}`)} tone="bad" />
      <Issues title="Skipped as duplicates" items={plan.duplicates.map((d) => `Row ${d.line} (${d.name}): ${d.reason}`)} />
      <Issues title="Imported with a note" items={plan.warnings.map((w) => `Row ${w.line}: ${w.message}`)} />
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-md border border-line px-2 py-3">
      <div className={cx("text-xl font-semibold", tone === "good" && "text-success", tone === "bad" && "text-danger")}>{value}</div>
      <div className="text-xs text-navy-500">{label}</div>
    </div>
  );
}

function Issues({ title, items, tone }: { title: string; items: string[]; tone?: "bad" }) {
  if (!items.length) return null;
  return (
    <details className="rounded-md border border-line px-3 py-2" open={tone === "bad" && items.length <= 5}>
      <summary className={cx("cursor-pointer font-medium", tone === "bad" ? "text-danger" : "text-navy-700")}>
        {title} ({items.length})
      </summary>
      <ul className="mt-2 max-h-40 list-disc space-y-0.5 overflow-y-auto pl-5 text-xs text-navy-700">
        {items.map((t, i) => (
          <li key={i}>{t}</li>
        ))}
      </ul>
    </details>
  );
}

function toArgs(r: ImportRow) {
  const { line: _line, ownerId, ...rest } = r;
  return { ...rest, ownerId: ownerId as Id<"teamMembers"> | undefined };
}
