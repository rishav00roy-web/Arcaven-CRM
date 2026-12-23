/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as account from "../account.js";
import type * as activities from "../activities.js";
import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as clients from "../clients.js";
import type * as enrich from "../enrich.js";
import type * as http from "../http.js";
import type * as lib_access from "../lib/access.js";
import type * as lib_constants from "../lib/constants.js";
import type * as lib_enrich from "../lib/enrich.js";
import type * as lib_siteCheck from "../lib/siteCheck.js";
import type * as lib_validate from "../lib/validate.js";
import type * as lists from "../lists.js";
import type * as sites from "../sites.js";
import type * as team from "../team.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  account: typeof account;
  activities: typeof activities;
  admin: typeof admin;
  auth: typeof auth;
  clients: typeof clients;
  enrich: typeof enrich;
  http: typeof http;
  "lib/access": typeof lib_access;
  "lib/constants": typeof lib_constants;
  "lib/enrich": typeof lib_enrich;
  "lib/siteCheck": typeof lib_siteCheck;
  "lib/validate": typeof lib_validate;
  lists: typeof lists;
  sites: typeof sites;
  team: typeof team;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
