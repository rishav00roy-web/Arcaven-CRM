import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ConvexProviders } from "@/lib/convex";
import { KoiPond } from "@/components/KoiPond";
import "@fontsource-variable/archivo";
import "@fontsource-variable/newsreader/opsz.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Arcaven CRM", template: "%s · Arcaven CRM" },
  description: "Internal CRM for Arcaven Solutions",
  // Internal tool: keep it out of search engines.
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#e8f1f8",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <KoiPond />
        <ConvexProviders>{children}</ConvexProviders>
      </body>
    </html>
  );
}
