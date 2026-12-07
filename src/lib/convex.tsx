"use client";

import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { useEffect, useState, type ReactNode } from "react";
import { FullPageSpinner } from "@/components/ui";

/**
 * Connects the app to Convex. The public Convex URL is the only setting the
 * browser gets (next.config.ts makes sure it's set at build time).
 *
 * The client is created only in the browser: the static build step renders a
 * loading spinner instead, so no login code ever runs at build time.
 */
export function ConvexProviders({ children }: { children: ReactNode }) {
  const [client, setClient] = useState<ConvexReactClient | null>(null);

  useEffect(() => {
    const c = new ConvexReactClient(process.env.NEXT_PUBLIC_CONVEX_URL as string);
    setClient(c);
    return () => {
      void c.close();
    };
  }, []);

  if (!client) return <FullPageSpinner />;
  return <ConvexAuthProvider client={client}>{children}</ConvexAuthProvider>;
}
