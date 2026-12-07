"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { LogOutIcon, UserIcon, UsersIcon } from "@/components/icons";
import { Button, ErrorState, FullPageSpinner, Notice, Wordmark, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";

const NAV = [
  { href: "/clients/", label: "Clients", Icon: UsersIcon },
  { href: "/account/", label: "Account", Icon: UserIcon },
] as const;

/**
 * Wraps every signed-in page: checks the login and team membership, then
 * shows a sidebar on desktop and a bottom bar on phones.
 *
 * This is only for a smooth experience. The real protection is Row Level
 * Security in the database: without a valid team login, Supabase returns
 * no data at all.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { state, signOut, retry } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (state.status === "signed_out") router.replace("/login/");
  }, [state.status, router]);

  if (state.status === "loading" || state.status === "signed_out") {
    return <FullPageSpinner />;
  }

  if (state.status === "error") {
    return (
      <main className="mx-auto max-w-lg px-4 py-20">
        <ErrorState message={state.message} onRetry={retry} />
      </main>
    );
  }

  if (state.status === "not_member") {
    return (
      <main className="mx-auto max-w-md space-y-4 px-4 py-20">
        <Notice tone="warning" title="No access yet">
          You signed in as <strong>{state.email}</strong>, but this login isn&apos;t on the
          Arcaven team list. Ask Rishav to add you.
        </Notice>
        <Button onClick={() => void signOut()}>Sign out</Button>
      </main>
    );
  }

  return (
    <div className="min-h-dvh md:flex">
      <Sidebar name={state.member.full_name} onSignOut={signOut} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar />
        <main className="flex-1 px-4 pb-24 pt-5 md:px-8 md:pb-10 md:pt-8">{children}</main>
      </div>
      <MobileBottomNav />
    </div>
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
    <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-surface md:flex">
      <div className="flex h-14 items-center gap-2 border-b border-line px-5">
        <Wordmark className="text-lg" />
        <span className="text-sm text-navy-500">CRM</span>
      </div>

      <nav aria-label="Main" className="flex-1 space-y-0.5 p-3">
        {NAV.map(({ href, label, Icon }) => {
          const active = isActive(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cx(
                "flex h-9 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                active ? "bg-accent-soft text-accent" : "text-navy-700 hover:bg-canvas",
              )}
            >
              <Icon className="h-[18px] w-[18px]" />
              {label}
            </Link>
          );
        })}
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
          className="flex h-9 w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-navy-700 hover:bg-canvas disabled:opacity-60"
        >
          <LogOutIcon className="h-[18px] w-[18px]" />
          {signingOut ? "Signing out…" : "Sign out"}
        </button>
      </div>
    </aside>
  );
}

function MobileTopBar() {
  return (
    <header className="sticky top-0 z-20 flex h-12 items-center gap-2 border-b border-line bg-surface/95 px-4 backdrop-blur md:hidden">
      <Wordmark className="text-base" />
      <span className="text-sm text-navy-500">CRM</span>
    </header>
  );
}

function MobileBottomNav() {
  const isActive = useIsActive();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-2 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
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
