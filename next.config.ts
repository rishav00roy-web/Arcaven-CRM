import type { NextConfig } from "next";

/**
 * The app is built as a static site (plain HTML/JS files in /out) and served
 * by Cloudflare Pages. The browser talks to Convex directly; every Convex
 * function checks that the caller is signed in and on the team list.
 *
 * Safety check: the only setting the browser may see is the public Convex URL.
 * If a deploy key (or anything that looks like one) is ever given a
 * NEXT_PUBLIC_ name, the build stops instead of publishing it.
 */
function checkPublicSettings() {
  const url = process.env.NEXT_PUBLIC_CONVEX_URL;
  if (!url) {
    throw new Error(
      "Missing NEXT_PUBLIC_CONVEX_URL. Run `npx convex dev` once (it writes .env.local), " +
        "or build with `npm run build:cloudflare`. See README.",
    );
  }
  if (!/^https:\/\/[a-z0-9.-]+\.convex\.cloud\/?$/.test(url) && !url.startsWith("http://127.0.0.1")) {
    throw new Error(`NEXT_PUBLIC_CONVEX_URL should look like https://name-123.convex.cloud (got "${url}").`);
  }

  for (const [name, value] of Object.entries(process.env)) {
    if (!name.startsWith("NEXT_PUBLIC_") || !value) continue;
    const looksSecret =
      /^(prod|dev|preview|project):/.test(value) || // Convex deploy keys
      value.includes("PRIVATE KEY") ||
      /secret|deploy_key|private/i.test(name);
    if (looksSecret) {
      throw new Error(
        `${name} looks like a secret (deploy key or private key). ` +
          "Secrets must never get a NEXT_PUBLIC_ name: that would publish them in the website.",
      );
    }
  }
}

checkPublicSettings();

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
