// Creates the signing keys Convex Auth needs (JWT_PRIVATE_KEY and JWKS).
//
// Two ways to use it:
//
//   node scripts/generate-auth-keys.mjs
//       Prints the keys so you can paste them into the Convex dashboard
//       (Settings → Environment Variables).
//
//   node scripts/generate-auth-keys.mjs --set [--prod] [--site=https://...]
//       Sets JWT_PRIVATE_KEY, JWKS and SITE_URL directly on the Convex
//       deployment with the Convex CLI, WITHOUT printing the keys.
//       Needs `npm install` and a linked project (`npx convex dev` once).
//       --prod targets the Production deployment; without it, Development.
//
// Each deployment needs its own keys. Don't save them anywhere else: the
// private key lets someone create logins.
import { execFileSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const args = process.argv.slice(2);
const shouldSet = args.includes("--set");
const prod = args.includes("--prod");
const siteArg = args.find((a) => a.startsWith("--site="));
const siteUrl = siteArg ? siteArg.slice("--site=".length) : prod ? "https://example.com" : "http://localhost:3000";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString().trimEnd().replace(/\n/g, " ");
// Same format as the official `npx @convex-dev/auth` setup.
const jwks = JSON.stringify({ keys: [{ use: "sig", ...publicKey.export({ format: "jwk" }) }] });

if (!shouldSet) {
  console.log("Add these environment variables in the Convex dashboard:\n");
  console.log("Name:  JWT_PRIVATE_KEY");
  console.log(`Value: ${privatePem}\n`);
  console.log("Name:  JWKS");
  console.log(`Value: ${jwks}\n`);
  console.log(`Name:  SITE_URL\nValue: ${siteUrl}  (the website address)`);
  process.exit(0);
}

// Run the Convex CLI with Node directly (no shell), so the values are never
// re-typed, quoted or shown on screen, on Windows as well as Mac/Linux.
const require = createRequire(import.meta.url);
let convexBin;
try {
  const pkgPath = require.resolve("convex/package.json", { paths: [process.cwd()] });
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  const bin = typeof pkg.bin === "string" ? pkg.bin : pkg.bin.convex;
  convexBin = path.join(path.dirname(pkgPath), bin);
} catch {
  console.error("Couldn't find the Convex CLI. Run `npm install` in the project folder first.");
  process.exit(1);
}

function setEnv(name, value) {
  // "--" stops the CLI from reading a value that starts with "-" as an option.
  const cliArgs = ["env", "set", ...(prod ? ["--prod"] : []), "--", name, value];
  try {
    execFileSync(process.execPath, [convexBin, ...cliArgs], { stdio: ["ignore", "ignore", "pipe"] });
  } catch (e) {
    const stderr = e.stderr ? e.stderr.toString() : "";
    // Never echo the value; only the CLI's error text, with the value masked.
    console.error(`Failed to set ${name}: ${stderr.replaceAll(value, "[hidden]").trim()}`);
    process.exit(1);
  }
  console.log(`✓ ${name} set on the ${prod ? "Production" : "Development"} deployment`);
}

setEnv("JWT_PRIVATE_KEY", privatePem);
setEnv("JWKS", jwks);
setEnv("SITE_URL", siteUrl);
console.log("\nDone. The keys were not shown or saved anywhere.");
