import test from "node:test";
import assert from "node:assert/strict";
import { LEGACY_HOSTS, FALLBACK_ORIGIN, legacyRedirectTarget, httpsUpgradeTarget, httpsUpgradeStatus, primaryHost } from "../src/domain.js";

const NEW = "https://dev.rrast.ir";

test("the old primary host moves to the same path on the new host", () => {
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/"), "GET", NEW), NEW + "/");
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/projects"), "GET", NEW), NEW + "/projects");
  // an empty query is not a query: the URL parser drops the lone "?"
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/?"), "GET", NEW), NEW + "/");
});

test("path, query and both language variants are preserved, not sent to the home page", () => {
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/?lang=fa"), "GET", NEW), NEW + "/?lang=fa");
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/?lang=en"), "GET", NEW), NEW + "/?lang=en");
  assert.equal(
    legacyRedirectTarget(new URL("https://arshia.rrast.ir/blog/hello?ref=abc&x=1"), "GET", NEW),
    NEW + "/blog/hello?ref=abc&x=1"
  );
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/shop/"), "GET", NEW), NEW + "/shop/");
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/mcp"), "HEAD", NEW), NEW + "/mcp");
});

test("method-bearing requests are never redirected", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/api/nowpayments-ipn"), method, NEW), "", method);
    assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/noapay/webhook"), method, NEW), "", method);
    assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/api/shop/order"), method, NEW), "", method);
  }
});

test("the new host, workers.dev and loopback are served as they are", () => {
  for (const url of [
    "https://dev.rrast.ir/",
    "https://dev.rrast.ir/projects?lang=en",
    "https://aslicode.ashivoid.workers.dev/",
    "http://127.0.0.1:3002/",
    "http://localhost:8787/"
  ]) {
    assert.equal(legacyRedirectTarget(new URL(url), "GET", NEW), "", url);
  }
});

test("a trailing dot and upper case in the Host still match, unknown hosts never do", () => {
  assert.equal(legacyRedirectTarget(new URL("https://ARSHIA.RRAST.IR./x"), "GET", NEW), NEW + "/x");
  assert.equal(legacyRedirectTarget(new URL("https://evil.example/"), "GET", NEW), "");
  assert.equal(legacyRedirectTarget(new URL("https://notarshia.rrast.ir/"), "GET", NEW), "");
});

test("the redirect never loops back to the legacy host", () => {
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/"), "GET", "https://arshia.rrast.ir"), "");
  // a configured origin without a scheme is unusable, so the fallback applies
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/"), "GET", "arshia.rrast.ir"), FALLBACK_ORIGIN + "/");
});

test("an unusable configured origin falls back to the primary domain", () => {
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/a"), "GET", ""), FALLBACK_ORIGIN + "/a");
  assert.equal(legacyRedirectTarget(new URL("https://arshia.rrast.ir/a"), "GET", "dev.rrast.ir"), FALLBACK_ORIGIN + "/a");
  assert.equal(FALLBACK_ORIGIN, NEW);
  assert.equal(LEGACY_HOSTS.indexOf("arshia.rrast.ir") !== -1, true);
});

test("the advertised host follows the configured origin", () => {
  assert.equal(primaryHost(NEW), "dev.rrast.ir");
  assert.equal(primaryHost(NEW + "/"), "dev.rrast.ir");
  assert.equal(primaryHost(""), "dev.rrast.ir");
  assert.equal(primaryHost("https://staging.example"), "staging.example");
});

test("a plaintext request is upgraded to https with its path and query", () => {
  assert.equal(httpsUpgradeTarget(new URL("http://dev.rrast.ir/")), "https://dev.rrast.ir/");
  assert.equal(httpsUpgradeTarget(new URL("http://dev.rrast.ir/blog?x=1")), "https://dev.rrast.ir/blog?x=1");
  // the old host is upgraded first and then moved by legacyRedirectTarget
  assert.equal(httpsUpgradeTarget(new URL("http://arshia.rrast.ir/shop")), "https://arshia.rrast.ir/shop");
});

test("a secure request and a local test host are served as they are", () => {
  assert.equal(httpsUpgradeTarget(new URL("https://dev.rrast.ir/")), "");
  for (const host of ["localhost", "127.0.0.1", "0.0.0.0", "[::1]", "app.localhost", "devparsi.local", "x.test"]) {
    assert.equal(httpsUpgradeTarget(new URL("http://" + host + ":8787/healthz")), "", host);
  }
  assert.equal(httpsUpgradeTarget("not a url"), "");
});

test("the upgrade keeps a POST a POST and a navigation a 301", () => {
  assert.equal(httpsUpgradeStatus("GET"), 301);
  assert.equal(httpsUpgradeStatus("head"), 301);
  assert.equal(httpsUpgradeStatus("POST"), 308);
  assert.equal(httpsUpgradeStatus("PUT"), 308);
});
