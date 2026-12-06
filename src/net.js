// Target validation for /api/network/checkhost.
// The Worker resolves the name first and refuses anything that points into a
// private, loopback or otherwise reserved range, so a redirect or a rebinding
// DNS answer cannot turn the checker into an SSRF proxy.

const V4_BLOCKS = [
  [/^0\./, "this network"],
  [/^10\./, "private"],
  [/^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./, "carrier-grade NAT"],
  [/^127\./, "loopback"],
  [/^169\.254\./, "link-local"],
  [/^172\.(1[6-9]|2\d|3[01])\./, "private"],
  [/^192\.0\.0\./, "IETF protocol assignments"],
  [/^192\.0\.2\./, "documentation"],
  [/^192\.168\./, "private"],
  [/^198\.(1[89])\./, "benchmarking"],
  [/^198\.51\.100\./, "documentation"],
  [/^203\.0\.113\./, "documentation"],
  [/^22[4-9]\./, "multicast"],
  [/^2[3-5]\d\./, "reserved"]
];

export function ipv4Allowed(ip) {
  const s = String(ip || "").trim();
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s);
  if (!m) return { ok: false, reason: "not an IPv4 address" };
  for (let i = 1; i <= 4; i++) if (Number(m[i]) > 255) return { ok: false, reason: "not an IPv4 address" };
  for (const [re, why] of V4_BLOCKS) if (re.test(s)) return { ok: false, reason: why };
  if (/^255\.255\.255\.255$/.test(s)) return { ok: false, reason: "broadcast" };
  return { ok: true, reason: "" };
}

function expandIpv6(ip) {
  let s = String(ip || "").trim().toLowerCase();
  if (s.startsWith("[") && s.endsWith("]")) s = s.slice(1, -1);
  if (s.indexOf("%") !== -1) s = s.slice(0, s.indexOf("%"));
  // A trailing dotted IPv4 part is rewritten as two hex groups.
  const tail = /(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})$/.exec(s);
  if (tail) {
    const v4 = ipv4Allowed(tail[1]);
    if (!v4.ok) return null;
    const p = tail[1].split(".").map(Number);
    s = s.slice(0, tail.index) + ((p[0] << 8) | p[1]).toString(16) + ":" + ((p[2] << 8) | p[3]).toString(16);
  }
  const halves = s.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const rest = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - rest.length;
  if (halves.length === 1 && head.length !== 8) return null;
  if (missing < 0) return null;
  const groups = head.concat(new Array(missing).fill("0"), rest);
  if (groups.length !== 8) return null;
  const out = [];
  for (const g of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
    out.push(parseInt(g, 16));
  }
  return out;
}

export function ipv6Allowed(ip) {
  const g = expandIpv6(ip);
  if (!g) return { ok: false, reason: "not an IPv6 address" };
  const allZero = g.every((x) => x === 0);
  if (allZero) return { ok: false, reason: "unspecified address" };
  const loopback = g.slice(0, 7).every((x) => x === 0) && g[7] === 1;
  if (loopback) return { ok: false, reason: "loopback" };
  if ((g[0] & 0xfe00) === 0xfc00) return { ok: false, reason: "unique local" };
  if ((g[0] & 0xffc0) === 0xfe80) return { ok: false, reason: "link-local" };
  if ((g[0] & 0xff00) === 0xff00) return { ok: false, reason: "multicast" };
  // IPv4-mapped (::ffff:a.b.c.d) and NAT64 (64:ff9b::/96) keep an IPv4 target.
  const v4Mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
  if (v4Mapped) {
    const v4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
    const inner = ipv4Allowed(v4);
    return inner.ok ? { ok: true, reason: "" } : { ok: false, reason: "mapped " + inner.reason };
  }
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) {
    const v4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
    const inner = ipv4Allowed(v4);
    return inner.ok ? { ok: true, reason: "" } : { ok: false, reason: "NAT64 " + inner.reason };
  }
  return { ok: true, reason: "" };
}

export function ipAllowed(ip) {
  const s = String(ip || "").trim();
  if (s.indexOf(":") !== -1) return ipv6Allowed(s);
  return ipv4Allowed(s);
}

const BAD_HOST_SUFFIX = [".local", ".localdomain", ".internal", ".intranet", ".home.arpa", ".lan", ".test", ".invalid", ".example", ".localhost"];

export function hostnameAllowed(hostname) {
  const h = String(hostname || "").trim().toLowerCase().replace(/\.$/, "");
  if (!h) return { ok: false, reason: "missing host" };
  if (h === "localhost") return { ok: false, reason: "localhost" };
  for (const s of BAD_HOST_SUFFIX) if (h.endsWith(s)) return { ok: false, reason: "reserved host name" };
  if (h.startsWith("[") || h.indexOf(":") !== -1) return ipAllowed(h);
  const literal = ipv4Allowed(h);
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return literal;
  if (!/^[a-z0-9.-]+$/.test(h)) return { ok: false, reason: "invalid characters" };
  if (h.indexOf(".") === -1) return { ok: false, reason: "single-label host names are not checked" };
  // A numeric last label means a malformed or encoded IPv4 address.
  if (/^\d+$/.test(h.split(".").pop())) return { ok: false, reason: "numeric host name" };
  return { ok: true, reason: "" };
}

// Parses what the visitor typed into a URL that is safe to fetch.
export function parseCheckTarget(raw) {
  let input = String(raw || "").trim();
  if (!input) return { ok: false, reason: "missing host" };
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) input = "https://" + input;
  let url;
  try {
    url = new URL(input);
  } catch (e) {
    return { ok: false, reason: "invalid URL" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return { ok: false, reason: "only http and https" };
  if (url.username || url.password) return { ok: false, reason: "credentials in the URL are not allowed" };
  if (url.port && url.port !== "80" && url.port !== "443") return { ok: false, reason: "port not allowed" };
  const host = hostnameAllowed(url.hostname);
  if (!host.ok) return { ok: false, reason: host.reason };
  return { ok: true, url };
}

// Every address the name answers with has to be public, otherwise the check is
// skipped: one private answer is enough for a rebinding attack.
export function answersAllowed(ips) {
  const list = Array.isArray(ips) ? ips : [];
  if (!list.length) return { ok: false, reason: "the name did not resolve" };
  for (const ip of list) {
    const r = ipAllowed(ip);
    if (!r.ok) return { ok: false, reason: "resolves to " + r.reason + " address" };
  }
  return { ok: true, reason: "" };
}

// Reject a state-changing POST that a browser sent from another origin. Local
// dev proxies rewrite Host to loopback while the browser still sends the public
// Origin, so that one case stays open; browsers set Sec-Fetch-Site themselves.
export function crossSite(request) {
  const o = request.headers.get("origin");
  if (!o) return false;
  try {
    const originHost = new URL(o).host.toLowerCase();
    const host = (request.headers.get("host") || new URL(request.url).host).toLowerCase();
    const forwarded = (request.headers.get("x-forwarded-host") || "").split(",")[0].trim().toLowerCase();
    const local = /^(localhost|127\.0\.0\.1|\[::1\]|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/i.test(host);
    const sameOrigin = request.headers.get("sec-fetch-site") === "same-origin";
    return originHost !== host && originHost !== forwarded && !local && !sameOrigin;
  } catch (e) {
    return true;
  }
}
