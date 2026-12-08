// One primary address, one permanent redirect.
//
// `dev.rrast.ir` is the canonical production host. `arshia.rrast.ir` stays
// attached to the Worker only to move visitors to the matching URL on the new
// host, so an old link (or a provider callback URL the owner has not updated
// yet) never lands on a dead end.
//
// Only navigations are redirected. A method-bearing request (the NOWPayments
// IPN, the NoaPay webhook, a shop order) is answered where it arrives: turning
// a POST into a browser GET would drop the body and break verification.

export const LEGACY_HOSTS = ["arshia.rrast.ir", "www.arshia.rrast.ir"];

// Used only when site.config.js has no usable seo.siteUrl.
export const FALLBACK_ORIGIN = "https://dev.rrast.ir";

function bareHost(value) {
  return String(value || "").trim().toLowerCase().replace(/\.$/, "");
}

function cleanOrigin(value) {
  const raw = String(value || "").trim().replace(/\/+$/, "");
  if (!/^https?:\/\/[^\s/]+$/i.test(raw)) return "";
  try {
    return new URL(raw).origin === raw ? raw : "";
  } catch (e) {
    return "";
  }
}

// Returns the absolute target for a legacy-host navigation, or "" when the
// request must be served as it is (any other host, a non-GET method, or a
// primary origin that would point back at the legacy host and loop).
export function legacyRedirectTarget(input, method, primaryOrigin) {
  let url;
  try {
    url = input instanceof URL ? input : new URL(String(input));
  } catch (e) {
    return "";
  }
  const host = bareHost(url.hostname);
  if (LEGACY_HOSTS.indexOf(host) === -1) return "";
  const m = String(method || "GET").toUpperCase();
  if (m !== "GET" && m !== "HEAD") return "";
  const origin = cleanOrigin(primaryOrigin) || FALLBACK_ORIGIN;
  try {
    if (bareHost(new URL(origin).hostname) === host) return "";
  } catch (e) {
    return "";
  }
  return origin + url.pathname + url.search;
}

// The host the site says it lives on, without the scheme. Used in the text and
// identifiers that describe the site itself, so they follow seo.siteUrl.
export function primaryHost(primaryOrigin) {
  const origin = cleanOrigin(primaryOrigin) || FALLBACK_ORIGIN;
  try {
    return new URL(origin).host;
  } catch (e) {
    return bareHost(FALLBACK_ORIGIN.replace(/^https?:\/\//, ""));
  }
}
