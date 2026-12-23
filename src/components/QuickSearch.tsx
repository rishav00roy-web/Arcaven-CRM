"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { SearchIcon } from "@/components/icons";
import { Modal } from "@/components/Modal";
import { StatusBadge } from "@/components/StatusBadge";
import { Input, cx } from "@/components/ui";
import { useLeadData } from "@/lib/useLeadData";

/** Jump to any lead: the search button, or Ctrl K / Cmd K. */
export function QuickSearch({ compact }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (compact) return; // only one copy listens for the shortcut
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (!document.querySelector("dialog[open]")) setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [compact]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Find a lead"
        className={cx(
          "flex items-center gap-2 rounded-full text-sm text-navy-500 hover:text-navy-900",
          compact ? "h-11 w-11 justify-center" : "h-10 w-full border border-line bg-white/60 px-3",
        )}
      >
        <SearchIcon className="h-4 w-4" />
        {!compact && (
          <>
            Find a lead <kbd className="ml-auto font-mono text-[11px]">Ctrl K</kbd>
          </>
        )}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title="Find a lead">
        <Results onClose={() => setOpen(false)} />
      </Modal>
    </>
  );
}

function Results({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const { clients } = useLeadData();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState(0);

  const found = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return clients
      .filter((c) => [c.name, c.contactPerson, c.email, c.website].some((f) => f?.toLowerCase().includes(s)))
      .sort((a, b) => Number(b.name.toLowerCase().startsWith(s)) - Number(a.name.toLowerCase().startsWith(s)))
      .slice(0, 8);
  }, [clients, q]);

  const go = (id: string) => {
    onClose();
    router.push(`/clients/view/?id=${id}`);
  };

  return (
    <div className="min-h-64">
      <label htmlFor="quick-search" className="sr-only">
        Name, contact, email or website
      </label>
      <Input
        id="quick-search"
        autoFocus
        autoComplete="off"
        placeholder="Name, contact, email or website"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPicked(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") setPicked((p) => Math.min(p + 1, found.length - 1));
          else if (e.key === "ArrowUp") setPicked((p) => Math.max(p - 1, 0));
          else if (e.key === "Enter" && found[picked]) go(found[picked]._id);
          else return;
          e.preventDefault();
        }}
      />
      <ul className="mt-3 space-y-1">
        {found.map((c, i) => (
          <li key={c._id}>
            <button
              type="button"
              onClick={() => go(c._id)}
              onMouseEnter={() => setPicked(i)}
              className={cx("flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm", i === picked && "bg-accent-soft")}
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{c.name}</span>
                <span className="block truncate text-xs text-navy-500">{c.email ?? c.websiteKey ?? c.market}</span>
              </span>
              <StatusBadge status={c.status} />
            </button>
          </li>
        ))}
      </ul>
      {q.trim() && found.length === 0 && <p className="mt-4 text-sm text-navy-500">No lead matches “{q.trim()}”.</p>}
    </div>
  );
}
