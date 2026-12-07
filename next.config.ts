import type { NextConfig } from "next";

/**
 * The app is built as a static site (plain HTML/JS files in /out) and served
 * by Cloudflare Pages. There is no server code: the browser talks to Supabase
 * directly and Supabase's Row Level Security decides what each person can do.
 *
 * Safety check: only the public key may be put in the browser. If someone
 * pastes the service role / secret key into NEXT_PUBLIC_SUPABASE_ANON_KEY by
 * mistake, the build stops instead of publishing it.
 */
function assertPublicSupabaseKey() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
        "Copy .env.example to .env.local and fill them in (see README, step 'Connect the app').",
    );
  }

  const looksSecret =
    key.startsWith("sb_secret_") || jwtRole(key) === "service_role";
  if (looksSecret) {
    throw new Error(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY contains the SERVICE ROLE / SECRET key. " +
        "Never put that key in the app. Use the 'anon public' (or 'publishable') key instead.",
    );
  }
}

function jwtRole(token: string): string | undefined {
  const parts = token.split(".");
  const payloadPart = parts[1];
  if (parts.length !== 3 || !payloadPart) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
    return typeof payload.role === "string" ? payload.role : undefined;
  } catch {
    return undefined;
  }
}

assertPublicSupabaseKey();

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  poweredByHeader: false,
  reactStrictMode: true,
};

export default nextConfig;
