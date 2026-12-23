"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type ReactNode } from "react";
import { ListNameDialog } from "@/components/clients/ListNameDialog";
import { BoardIcon, ChartIcon, LogOutIcon, UserIcon, UsersIcon } from "@/components/icons";
import { QuickSearch } from "@/components/QuickSearch";
import { ToastProvider, useToast } from "@/components/toast";
import { Button, FullPageSpinner, Notice, Wordmark, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useLeadData } from "@/lib/useLeadData";

const NAV = [
  { href: "/dashboard/", label: "Dashboard", Icon: ChartIcon },
  { href: "/pipeline/", label: "Pipeline", Icon: BoardIcon },
  { href: "/clients/", label: "Clients", Icon: UsersIcon },
  { href: "/account/", label: "Account", Icon: UserIcon },
] as const;

/**
 * Wraps every signed-in page: checks the login and team membership, then
 * shows a sidebar on desktop and a bottom bar on phones.
 *
 * This is only for a smooth experience. The real protection is in the Convex
 * functions: every one of them refuses callers who aren't signed-in team members.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { state, signOut } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "signed_out") router.replace("/login/");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "signed_out") {
    return <FullPageSpinner />;
  }

  if (state.status === "not_member") {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-20">
        <Notice tone="warning" title="No access">
          This login isn&apos;t on the Arcaven team list, or its access was removed. Ask Rishav.
        </Notice>
        <Button onClick={() => void signOut()}>Sign out</Button>
      </main>
    );
  }

  return (
    <ToastProvider>
      <div className="min-h-dvh md:flex">
        <Sidebar name={state.member.fullName} onSignOut={signOut} />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileTopBar />
          <main className="flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-10 md:pt-8">{children}</main>
        </div>
        <MobileBottomNav />
      </div>
    </ToastProvider>
  );
}

function useIsActive() {
  const pathname = usePathname() ?? "";
  return (href: string) => pathname === href || pathname.startsWith(href) || pathname + "/" === href;
}

function Sidebar({ name, onSignOut }: { name: string; onSignOut: () => Promise<void> }) {
  const isActive = useIsActive();
  const [signingOut, setSigningOut] = useState(false);

  return (
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface/85 md:flex">
      <div className="px-3 pt-5">
        <div className="mb-4 flex items-baseline gap-2 px-3">
          <Wordmark className="text-2xl" />
          <span className="text-sm text-navy-500">CRM</span>
        </div>
        <QuickSearch />
      </div>

      <nav aria-label="Main" className="flex-1 overflow-y-auto p-3">
        <Suspense fallback={null}>
          <SidebarLinks isActive={isActive} />
        </Suspense>
      </nav>

      <div className="border-t border-line p-3">
        <p className="truncate px-3 pb-2 text-xs text-navy-500" title={name}>
          Signed in as <span className="font-medium text-navy-700">{name}</span>
        </p>
        <button
          type="button"
          disabled={signingOut}
          onClick={async () => {
            setSigningOut(true);
            try {
              await onSignOut();
            } finally {
              setSigningOut(false);
            }
          }}
          className="flex h-9 w-full items-center gap-3 rounded-full px-3 text-sm font-medium text-navy-700 hover:bg-canvas disabled:opacity-60"
        >
          <LogOutIcon className="h-[18px] w-[18px]" />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </aside>
  );
}

/** Clients (all), then one entry per lead list with its count, then Account. */
function SidebarLinks({ isActive }: { isActive: (href: string) => boolean }) {
  const pathname = usePathname() ?? "";
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const { lists, countByList, clients, loading } = useLeadData();
  const [creating, setCreating] = useState(false);
  const onClients = pathname.startsWith("/clients") && !pathname.startsWith("/clients/view");
  const listParam = onClients ? params.get("list") : undefined;

  const item = (active: boolean) =>
    cx(
      "flex h-10 items-center gap-3 rounded-full px-3 text-sm font-medium transition-colors",
      active ? "bg-navy-900 text-canvas" : "text-navy-700 hover:bg-canvas",
    );
  const count = (n: number | undefined) => (
    <span className="ml-auto font-mono text-xs opacity-75">{loading ? "" : (n ?? 0)}</span>
  );

  return (
    <>
      {NAV.slice(0, 2).map(({ href, label, Icon }) => (
        <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={item(isActive(href))}>
          <Icon className="h-[18px] w-[18px]" />
          {label}
        </Link>
      ))}
      <Link href="/clients/" aria-current={onClients && listParam === null ? "page" : undefined} className={item(onClients && listParam === null)}>
        <UsersIcon className="h-[18px] w-[18px]" />
        All clients
        {count(clients.length)}
      </Link>

      <div className="mt-4 flex items-center justify-between px-3 pb-1">
        <span className="text-sm font-medium text-navy-500">Lists</span>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="rounded px-1.5 text-lg leading-none text-navy-500 hover:bg-canvas hover:text-accent"
          aria-label="New list"
          title="New list"
        >
          +
        </button>
      </div>
      <div className="space-y-0.5">
        {lists.map((l) => {
          const active = listParam === l._id;
          return (
            <Link
              key={l._id}
              href={`/clients/?list=${l._id}`}
              aria-current={active ? "page" : undefined}
              className={cx(item(active), "font-normal")}
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-navy-300" aria-hidden="true" />
              <span className="truncate">{l.name}</span>
              {count(countByList.get(l._id))}
            </Link>
          );
        })}
        {(countByList.get("none") ?? 0) > 0 && lists.length > 0 && (
          <Link href="/clients/?list=none" className={cx(item(listParam === "none"), "font-normal italic")}>
            <span className="h-1.5 w-1.5 shrink-0 rounded-full border border-navy-300" aria-hidden="true" />
            No list
            {count(countByList.get("none"))}
          </Link>
        )}
        {!loading && lists.length === 0 && (
          <p className="px-3 py-1 text-xs text-navy-500">Group leads by kind, e.g. Shopify stores or Realtors – NZ.</p>
        )}
      </div>

      <div className="mt-4 border-t border-line pt-3">
        <Link href="/account/" aria-current={isActive("/account/") ? "page" : undefined} className={item(isActive("/account/"))}>
          <UserIcon className="h-[18px] w-[18px]" />
          Account
        </Link>
      </div>

      <ListNameDialog
        open={creating}
        onClose={() => setCreating(false)}
        onSaved={(id) => {
          toast.success("List created");
          router.push(`/clients/?list=${id}`);
        }}
      />
    </>
  );
}

function MobileTopBar() {
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur md:hidden">
      <Wordmark className="text-base" />
      <span className="text-sm text-navy-500">CRM</span>
      <span className="ml-auto">
        <QuickSearch compact />
      </span>
    </header>
  );
}

function MobileBottomNav() {
  const isActive = useIsActive();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      {NAV.map(({ href, label, Icon }) => {
        const active = isActive(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-medium",
              active ? "text-accent" : "text-navy-500",
            )}
          >
            <Icon className="h-5 w-5" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
