# Documentation index

Everything in this folder documents the DevParsi site as it exists in this repository. Claims about search rankings or third-party placement are deliberately absent: those cannot be verified from the code.

| File | What it covers |
|---|---|
| [../README.md](../README.md) | Install, configuration, pages, shop, admin, SEO surfaces, what was tested |
| [../README.fa.md](../README.fa.md) | The same guide in Persian |
| [../AGENTS.md](../AGENTS.md) | Repo map and conventions for AI coding tools |
| [keywords.md](keywords.md) | Every keyword group, every term, where it is used, and what was not done |
| [keywords.fa.md](keywords.fa.md) | همان سند کلیدواژه‌ها به فارسی |
| [seo-geo-keywords.md](seo-geo-keywords.md) | SEO/GEO implementation, schemas, page surfaces and the 22 covered categories |
| [seo-geo-keywords.fa.md](seo-geo-keywords.fa.md) | پیاده‌سازی سئو/GEO، اسکیماها، سطح صفحه‌ها و ۲۲ دستهٔ پوشش‌داده‌شده |
| [screenshots.md](screenshots.md) | Curated screenshot gallery and capture method |
| [screenshots.fa.md](screenshots.fa.md) | گالری اسکرین‌شات‌ها به فارسی |
| [production-audit.md](production-audit.md) | Production audit findings, severity, fix, final status |
| [production-test-report.md](production-test-report.md) | Test results, environment, evidence, BLOCKED items |
| [security-audit.md](security-audit.md) | Security findings and fixes |
| [audit-remediation-baseline.md](audit-remediation-baseline.md) | 2026-12 audit: architecture, boundaries, storage and integration inventory, protected fingerprints |
| [security-hardening.md](security-hardening.md) | Threat model, limits, rate limiting layers, SSRF, secrets, remaining gaps |
| [payment-integrity.md](payment-integrity.md) | NOWPayments IPN rules, NoaPay webhook, ledger, proven invariants |
| [concurrency-and-locking.md](concurrency-and-locking.md) | Leases, fencing tokens, lock keys, guarantees and limits |
| [storage-consistency.md](storage-consistency.md) | Which KV write is safe, what moved to Durable Object storage, bounds |
| [release-notes.md](release-notes.md) | Release notes, including features excluded from v1.0.0 |
| [production-readiness.md](production-readiness.md) | Measured evidence, prerequisites, scores, post-deploy checklist |
| [production-readiness-report.md](production-readiness-report.md) | 2026-12-08 activation: real state, defects, fixes, live acceptance, per-task status |
| [remediation-report.md](remediation-report.md) | Findings, changes, test results, remaining work |
| [payment-reliability.md](payment-reliability.md) | Order cycle, webhook, idempotency, retry, recovery |
| [backup-restore.md](backup-restore.md) | Backup format, restore, rollback, recovery tests |
| [deployment.md](deployment.md) | Bindings, secrets, migration, deploy, rollback |
| [../CONTRIBUTING.md](../CONTRIBUTING.md) | How to send a change |
| [../SECURITY.md](../SECURITY.md) | How to report a security problem |

## Where the images are

- `docs/preview-en.png` and `docs/preview-fa.png`: the 1400×640 header image used at the top of the READMEs.
- `screenshots/`: every screenshot of the site, including the current `final-*` set and older audit shots. They are committed so the UI changes and the mobile checks have visible evidence.
- `screenshots/live-2026-11-30/` and `screenshots/local-2026-11-30/`: the post-deploy and admin sets, stored as lossless WebP (`.webp`) instead of PNG; see [`screenshots.md`](screenshots.md).

## Current UI set

The screenshots below were captured on November 30, 2026 from the local Worker, at 320, 390 and 1280 pixels, in Persian and English. They show the same version as the code in this repository.

- Home: `screenshots/final-home-{fa,en}-{320,390,1280}.png`
- Shop: `screenshots/final-shop-{fa,en}-{320,390,1280}.png`
- Pricing: `screenshots/final-pricing-{fa,en}-{320,390,1280}.png`

The local shop is empty because a local KV starts with no products; the shop screenshot shows that empty state, not invented products.
