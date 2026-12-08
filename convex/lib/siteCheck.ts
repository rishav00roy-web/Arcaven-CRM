// Deciding whether a lead's website is alive. Pure functions, shared by the
// Convex action that does the fetching and by the tests.

export type SiteStatus = "ok" | "dead" | "blocked";

export type SiteVerdict = { status: SiteStatus; note: string };

/** "acme.com" or "http://acme.com/x" → a URL we can fetch; null if it isn't a web address. */
export function siteUrl(website: string | undefined | null): string | null {
  const raw = (website ?? "").trim().split(/\s/)[0] ?? "";
  if (!raw) return null;
  const withScheme = /^[a-z]+:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (u.username || u.password) return null;
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// Text that shows up on parked, for-sale, expired, suspended or closed sites.
const DEAD_PAGE_SIGNS: Array<[RegExp, string]> = [
  [/this domain (name )?(is|may be) for sale|domain is for sale|buy this domain|make an offer on this domain/, "Domain for sale"],
  [/hugedomains\.com|sedoparking|parkingcrew|bodis\.com|afternic\.com|dan\.com\/buy|domain parking|domain is parked|parked free/, "Parked domain"],
  [/(this )?domain (name )?has expired|domain expired|website expired|this website has expired/, "Domain or site expired"],
  [/account (has been )?suspended|this account is suspended|site suspended/, "Hosting suspended"],
  [/this store is unavailable|this store is currently unavailable|this shop is unavailable|store unavailable/, "Shop closed"],
  [/isn['’]t connected to a website yet|there isn['’]t a github pages site here|no such app|site not found/, "No site at this address"],
];

// Page titles that mean the page is an error even though the server said 200.
const ERROR_TITLE =
  /^(404|403|500|502|503)\b|\b(404|page not found|not found|403 forbidden|access denied|internal server error|bad gateway|service unavailable|site not found|website unavailable|index of \/|default web site page|welcome to nginx|apache2? (ubuntu )?default page|it works!|account suspended|domain (is )?for sale|parked)\b/;
const COMING_SOON = /\b(coming soon|under construction|launching soon|opening soon|site under maintenance)\b/;

/** Lead names copied from a page title that was itself an error ("404 Not Found"). */
export function isErrorName(name: string): boolean {
  return ERROR_TITLE.test(name.trim().toLowerCase());
}

function visibleText(html: string): string {
  return html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&[a-z#0-9]+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** The first team keyword found in this text, if any. */
export function matchKeyword(text: string, keywords: string[]): string | undefined {
  const t = text.toLowerCase();
  return keywords.find((k) => k.trim() && t.includes(k.trim().toLowerCase()));
}

/** Judges a response that came back. `body` is the start of the page, any case. */
export function judgeResponse(status: number, body: string, finalUrl?: string, keywords: string[] = []): SiteVerdict {
  const text = body.slice(0, 200_000).toLowerCase();
  const botWall = /just a moment|cf-chl|cf_chl|captcha|attention required/.test(text);
  if (status === 401 || status === 403 || status === 406 || status === 429 || (status >= 500 && botWall)) {
    return { status: "blocked", note: `Site is up but blocks checks (${status})` };
  }
  if (status === 404 || status === 410) return { status: "dead", note: `Page not found (${status})` };
  if (status >= 500) return { status: "dead", note: `Server error (${status})` };
  if (status >= 400) return { status: "dead", note: `Error ${status}` };

  const host = finalUrl ? safeHost(finalUrl) : "";
  if (/(^|\.)(sedo\.com|dan\.com|afternic\.com|hugedomains\.com|godaddy\.com|porkbun\.com)$/.test(host)) {
    return { status: "dead", note: `Redirects to a domain seller (${host})` };
  }
  if (/\/password\/?$/.test(finalUrl ?? "") || /template-password|password-page|enter store using password/.test(text)) {
    return { status: "dead", note: "Shop not open (password page)" };
  }
  const title = (text.match(/<title[^>]*>([\s\S]*?)<\/title>/)?.[1] ?? "").replace(/\s+/g, " ").trim();
  if (ERROR_TITLE.test(title)) return { status: "dead", note: `Error page ("${title.slice(0, 60)}")` };
  for (const [re, note] of DEAD_PAGE_SIGNS) if (re.test(text)) return { status: "dead", note };
  const kw = matchKeyword(title + " " + visibleText(text), keywords);
  if (kw) return { status: "dead", note: `Matched keyword "${kw}"` };
  if (COMING_SOON.test(title)) return { status: "dead", note: `Not launched ("${title.slice(0, 60)}")` };
  if (visibleText(text).length === 0 && !/<script/.test(text)) return { status: "dead", note: "Blank page" };
  return { status: "ok", note: `Working (${status})` };
}

/** Judges a fetch that threw (DNS failure, refused, bad certificate, timeout). */
export function judgeError(err: unknown, timedOut: boolean): SiteVerdict {
  if (timedOut) return { status: "dead", note: "Doesn't load (timed out)" };
  const msg = String((err as { message?: string })?.message ?? err).toLowerCase();
  if (/enotfound|getaddrinfo|dns|name not resolved|no such host|failed to lookup/.test(msg)) {
    return { status: "dead", note: "Domain doesn't exist (DNS)" };
  }
  if (/certificate|ssl|tls/.test(msg)) return { status: "dead", note: "Broken security certificate" };
  if (/refused|reset|unreachable|econn/.test(msg)) return { status: "dead", note: "Server refuses connections" };
  return { status: "dead", note: "Doesn't load" };
}

function safeHost(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export const SITE_STATUS_LABELS: Record<SiteStatus, string> = {
  ok: "Working",
  dead: "Dead",
  blocked: "Blocks checks",
};
