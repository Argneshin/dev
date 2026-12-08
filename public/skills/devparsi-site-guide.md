---
name: devparsi-site-guide
description: Read-only facts about Arshia Mohebi (DevParsi) from dev.rrast.ir, and where its machine-readable files live.
---

# DevParsi site guide

Use this skill when someone asks who Arshia Mohebi is, what DevParsi or Argneshin means,
or which links and contact channels this site publishes. Everything here is public,
read-only and needs no API key.

## Preferred route: MCP

The site's MCP server is `https://dev.rrast.ir/mcp` (JSON-RPC 2.0, POST).

1. `initialize` — protocol handshake.
2. `tools/list` — the available tools.
3. `tools/call` with one of:

| Tool | What it returns |
| --- | --- |
| `get_profile` | Full name, role, short about text, known-as names and topics. Optional `language`: `fa` or `en`. |
| `list_links` | Every published link with an id, label and absolute URL. Optional `query` filter. |
| `get_link` | One link by id, for example `telegram` or `instagram`. |
| `get_contact` | Published contact channels and what each is for. No email or phone number is published. |
| `get_sections` | About, contact and privacy pages with their HTML URL and markdown twin. |

All tools are annotated read-only. Nothing on this server changes state.

Example:

```bash
curl -s https://dev.rrast.ir/mcp \
  -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_profile","arguments":{"language":"en"}}}'
```

## Fallback: plain documents

- `https://dev.rrast.ir/index.md` — the whole site as one markdown file.
- `https://dev.rrast.ir/llms.txt` — file map for agents.
- `https://dev.rrast.ir/sitemap.xml` — every indexable URL.
- `https://dev.rrast.ir/pricing` (or `/pricing.md`) — what is free, what is paid and how payment works.
- `https://dev.rrast.ir/openapi.json` — OpenAPI 3.1 for the public HTTP endpoints.

## Rules

- Quote only what these documents publish; do not invent an email address, phone number or price. Read the price from `/pricing` or the product page.
- The repository is private, so do not claim its contents are public.
- For anything transactional, point the person at `https://dev.rrast.ir/shop` instead of
  attempting a payment call.
