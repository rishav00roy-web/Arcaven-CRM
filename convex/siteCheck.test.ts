// @vitest-environment node
import { expect, test } from "vitest";
import { judgeError, judgeResponse, siteUrl } from "./lib/siteCheck";

test("siteUrl", () => {
  expect(siteUrl("acme.com")).toBe("https://acme.com/");
  expect(siteUrl(" http://Acme.com/shop ")).toBe("http://acme.com/shop");
  expect(siteUrl("not a site")).toBeNull();
  expect(siteUrl("mailto:a@b.co")).toBeNull();
  expect(siteUrl("")).toBeNull();
});

test("status codes", () => {
  expect(judgeResponse(200, "<html>Shop our new range</html>").status).toBe("ok");
  expect(judgeResponse(404, "").status).toBe("dead");
  expect(judgeResponse(410, "").status).toBe("dead");
  expect(judgeResponse(500, "oops").status).toBe("dead");
  expect(judgeResponse(403, "").status).toBe("blocked");
  expect(judgeResponse(429, "").status).toBe("blocked");
  expect(judgeResponse(503, "<title>Just a moment...</title>").status).toBe("blocked");
});

test("parked, for sale, closed shops", () => {
  expect(judgeResponse(200, "This domain is for sale! Make an offer").note).toBe("Domain for sale");
  expect(judgeResponse(200, "<script src=//sedoparking.com/x.js>").status).toBe("dead");
  expect(judgeResponse(200, "Sorry, this store is currently unavailable.").note).toBe("Shop closed");
  expect(judgeResponse(200, "Looks like this domain isn't connected to a website yet!").status).toBe("dead");
  expect(judgeResponse(200, "", "https://www.hugedomains.com/domain_profile.cfm?d=acme").status).toBe("dead");
});

test("network errors", () => {
  expect(judgeError(new Error("getaddrinfo ENOTFOUND acme.com"), false).note).toContain("DNS");
  expect(judgeError(new Error("aborted"), true).note).toContain("timed out");
  expect(judgeError(new Error("connect ECONNREFUSED"), false).status).toBe("dead");
});
