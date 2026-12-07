// Creates the signing keys Convex Auth needs (JWT_PRIVATE_KEY and JWKS).
//
//   npm run auth-keys
//
// Paste each printed value into the Convex dashboard:
//   (Production deployment) → Settings → Environment Variables.
// Run it once per deployment (development and production get different keys).
// Don't save the output anywhere else: the private key lets someone create logins.
import { generateKeyPairSync } from "node:crypto";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });

const privatePem = privateKey.export({ type: "pkcs8", format: "pem" }).toString();
const jwk = publicKey.export({ format: "jwk" });
// Same format as the official `npx @convex-dev/auth` setup.
const jwks = JSON.stringify({ keys: [{ use: "sig", ...jwk }] });

console.log("Add these two environment variables in the Convex dashboard:\n");
console.log("Name:  JWT_PRIVATE_KEY");
console.log(`Value: ${privatePem.trimEnd().replace(/\n/g, " ")}\n`);
console.log("Name:  JWKS");
console.log(`Value: ${jwks}\n`);
console.log("Also add SITE_URL = the website address, e.g. https://arcaven-crm.pages.dev");
