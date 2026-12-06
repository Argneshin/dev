import test from "node:test";
import assert from "node:assert/strict";
import { answersAllowed, hostnameAllowed, ipAllowed, ipv4Allowed, ipv6Allowed, parseCheckTarget } from "../src/net.js";

test("public IPv4 addresses are allowed", () => {
  for (const ip of ["1.1.1.1", "8.8.8.8", "185.199.108.153"]) assert.equal(ipv4Allowed(ip).ok, true, ip);
});

test("private, loopback and reserved IPv4 ranges are refused", () => {
  for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "192.0.2.5", "224.0.0.1", "255.255.255.255"]) {
    assert.equal(ipv4Allowed(ip).ok, false, ip);
  }
  assert.equal(ipv4Allowed("999.1.1.1").ok, false);
  assert.equal(ipv4Allowed("1.1.1").ok, false);
});

test("IPv6 loopback, link-local, unique-local and mapped addresses are refused", () => {
  for (const ip of ["::1", "::", "fe80::1", "fd00::1", "fc00::a", "ff02::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1"]) {
    assert.equal(ipv6Allowed(ip).ok, false, ip);
  }
  assert.equal(ipv6Allowed("2606:4700:4700::1111").ok, true);
  assert.equal(ipv6Allowed("[2001:4860:4860::8888]").ok, true);
  assert.equal(ipAllowed("2001:db8::1").ok, true);
});

test("host names: localhost, single labels and reserved suffixes are refused", () => {
  assert.equal(hostnameAllowed("localhost").ok, false);
  assert.equal(hostnameAllowed("intranet").ok, false);
  assert.equal(hostnameAllowed("printer.local").ok, false);
  assert.equal(hostnameAllowed("db.internal").ok, false);
  assert.equal(hostnameAllowed("127.0.0.1").ok, false);
  assert.equal(hostnameAllowed("2130706433").ok, false);
  assert.equal(hostnameAllowed("example.com").ok, true);
  assert.equal(hostnameAllowed("sub.example.co.uk").ok, true);
});

test("the typed target is normalised and dangerous forms are refused", () => {
  const ok = parseCheckTarget("example.com");
  assert.equal(ok.ok, true);
  assert.equal(ok.url.protocol, "https:");
  assert.equal(parseCheckTarget("https://example.com/path?q=1").ok, true);
  assert.equal(parseCheckTarget("ftp://example.com").ok, false);
  assert.equal(parseCheckTarget("https://user:pass@example.com").ok, false);
  assert.equal(parseCheckTarget("https://example.com:8080").ok, false);
  assert.equal(parseCheckTarget("http://example.com:80").ok, true);
  assert.equal(parseCheckTarget("http://169.254.169.254/latest/meta-data").ok, false);
  assert.equal(parseCheckTarget("[::1]").ok, false);
  assert.equal(parseCheckTarget("").ok, false);
  assert.equal(parseCheckTarget("http://[fd00::1]/").ok, false);
});

test("DNS answers must all be public", () => {
  assert.equal(answersAllowed([]).ok, false);
  assert.equal(answersAllowed(["1.1.1.1", "8.8.8.8"]).ok, true);
  assert.equal(answersAllowed(["1.1.1.1", "10.0.0.5"]).ok, false);
  assert.equal(answersAllowed(["fe80::1"]).ok, false);
});

test("cross-site POST detection allows same-origin and local dev, refuses a foreign origin", async () => {
  const { crossSite } = await import("../src/net.js");
  const req = (origin, host, extra = {}) => ({
    url: "https://arshia.rrast.ir/api/shop/order",
    headers: new Headers(Object.assign({ origin, host }, extra))
  });
  assert.equal(crossSite(req("https://arshia.rrast.ir", "arshia.rrast.ir")), false);
  assert.equal(crossSite(req("https://evil.example", "arshia.rrast.ir")), true);
  assert.equal(crossSite(req("https://evil.example", "127.0.0.1:3002")), false, "loopback dev exception");
  assert.equal(crossSite(req("https://evil.example", "127.0.0.1:3002", { "x-forwarded-host": "evil.example" })), false);
  assert.equal(crossSite(req("https://evil.example", "arshia.rrast.ir", { "x-forwarded-host": "evil.example" })), false);
  assert.equal(crossSite(req("https://evil.example", "arshia.rrast.ir", { "sec-fetch-site": "same-origin" })), false);
  assert.equal(crossSite({ url: "https://arshia.rrast.ir/", headers: new Headers() }), false);
});
