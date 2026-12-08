# Security

Please report security problems privately: repository page → **Security** → **Report a vulnerability**. Do not open a public issue.

If a token or key was committed by mistake, revoke it first. Deleting the commit is not enough.

## `/api/network/checkhost` egress limitation

The checkhost endpoint validates the resolved DNS answers (via Cloudflare DoH) and
every redirect hop before issuing the request, and refuses private, loopback,
link-local, multicast, documentation and metadata addresses. This is a
**defence-in-depth** control, not a guarantee:

* Cloudflare Workers `fetch()` performs its own DNS resolution at connection
  time. There is no supported API to pin the connection to a specific IP, so a
  DNS answer that changes between validation and connection (DNS rebinding)
  cannot be ruled out by this code. The validation and the connection are
  separate events.
* The resolver used for validation (`cloudflare-dns.com`) and the resolver used
  by the Workers runtime may return different answers.
* `cf.cacheTtl` reduces but does not eliminate the window.

Because of this, `/api/network/checkhost` must not be treated as a safe way to
fetch arbitrary attacker-supplied URLs from a trusted network position. It is
intended for public-host reachability checks only. If a stronger guarantee is
required, run the check behind a dedicated egress proxy that performs the DNS
resolution and connection itself, or restrict the feature to an explicit
allowlist of hostnames. No such proxy is currently deployed.

Regression coverage lives in `tests/net.test.mjs`. Every address class listed
above has a test; DNS-rebinding behaviour itself cannot be exercised from unit
tests and is documented here as an accepted limitation.

## Decision on `/api/network/checkhost`

The feature is a developer-facing reachability checker exposed through the
in-browser terminal (`checkhost <url>`). It is not part of the core product
functionality (donations, shop, content, auth).

Threat model:
- An attacker can supply an arbitrary hostname. The endpoint resolves it and
  connects from the Worker's egress, which is a trusted network position.
- Mitigations in place: input validation, DNS-answer validation against all
  private/reserved ranges, per-IP rate limiting (10 req / 60 s), manual redirect
  handling with per-hop revalidation, short timeouts.
- Residual risk: DNS rebinding between validation and connection (TOCTOU),
  because Cloudflare Workers `fetch()` performs its own DNS resolution and no
  IP-pinning API exists. This cannot be eliminated in the current runtime.

Decision: keep the feature enabled for development convenience, with the above
mitigations and this documented residual risk. No external egress dependency is
introduced. If a stronger guarantee is later required, the feature must be moved
behind a dedicated egress proxy or restricted to an explicit hostname allowlist,
and this document updated accordingly.