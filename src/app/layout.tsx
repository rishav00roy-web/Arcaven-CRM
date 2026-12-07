import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { ConvexProviders } from "@/lib/convex";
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
  themeColor: "#0b1f3a",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN">
      <body>
        <ConvexProviders>{children}</ConvexProviders>
      </body>
    </html>
  );
}
