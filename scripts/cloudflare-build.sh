#!/usr/bin/env bash
# Build command for Cloudflare (Workers Builds or Pages):  npm run build:cloudflare
#
# 1. Pushes the Convex functions and schema to the PRODUCTION Convex deployment
#    (using CONVEX_DEPLOY_KEY, a secret set in Cloudflare).
# 2. Builds the static website with that deployment's public URL.
#
# Only the main branch may do this. Preview builds of other branches are
# refused, so unreviewed code can never reach the live database.
set -euo pipefail

# Workers Builds sets WORKERS_CI_BRANCH; Pages sets CF_PAGES_BRANCH.
BRANCH="${WORKERS_CI_BRANCH:-${CF_PAGES_BRANCH:-}}"
if [ -n "$BRANCH" ] && [ "$BRANCH" != "main" ]; then
  echo "Refusing to build branch '$BRANCH': only 'main' is deployed (it updates the live database)."
  echo "Turn off builds for non-production branches in Cloudflare → your app → Settings → Builds."
  exit 1
fi

if [ -z "${CONVEX_DEPLOY_KEY:-}" ]; then
  echo "CONVEX_DEPLOY_KEY is not set. Add it in Cloudflare → your app → Settings → Builds →"
  echo "Variables and secrets (as a Secret). See README → 'Go live'."
  exit 1
fi

case "$CONVEX_DEPLOY_KEY" in
  prod:*) ;;
  *)
    echo "CONVEX_DEPLOY_KEY must be a PRODUCTION deploy key (it starts with 'prod:')."
    exit 1
    ;;
esac

npx convex deploy --cmd "npm run build" --cmd-url-env-var-name NEXT_PUBLIC_CONVEX_URL
