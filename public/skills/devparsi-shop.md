---
name: devparsi-shop
description: How the shop on arshia.rrast.ir works (products created in the admin panel, invoice or redirect checkout, custom amount) and what an agent may safely do.
---

# Shop — products, invoices and custom amounts

The shop lives at `https://arshia.rrast.ir/shop`. A plain-language summary of what is free, what is paid and how payment works is at `https://arshia.rrast.ir/pricing` (`/pricing.md`). Products are created by the site
owner in `/admin` (not scraped from a third party) and each one has a price in Toman,
an optional description and its own list of checkout fields.

## Two delivery modes per product

1. **Invoice.** The visitor fills the product's fields and the Worker creates a NoaPay
   invoice server-side with keys that never reach the browser, then redirects to NoaPay's
   hosted payment page. The visitor returns to `/shop?ref=…` and the order is reconciled.
2. **Redirect.** The buy button opens the product's own payment page on another store.
   The checkout fields are disabled in this mode.

## Custom amount

When the owner enables it, a corner button on `/shop` opens a dialog where a visitor can
pay any amount above the configured minimum, with the fields the owner chose. It is
closed until clicked.

## What an agent may do

- Read the shop page, or `/shop.md` for the same offers without markup.
- Explain a product, its price and the two delivery modes.
- Help the person write the checkout fields, then let them submit the form themselves.
- Open `https://daramet.com/AsliCode/products` when the person asks about the Daramet shop.

## What an agent must not do

- Do not POST to `/api/shop/order` or `/api/shop/custom` on someone's behalf; those forms
  are tied to the visitor's own browser session, origin and rate limit.
- Do not ask for, store or repeat NoaPay keys, webhook secrets, `invoice_token` values
  or card details.
- Do not claim a payment is confirmed. Only the return page and the owner's admin panel
  show an order as paid, and confirmation arrives by webhook.
- Do not invent products, prices or stock. If a product is not on `/shop`, it is not sold
  here.

## Order states the page shows

`pending` (invoice created), `review` (NoaPay reports paid, awaiting confirmation),
`paid` (confirmed), `failed` (rejected, expired or cancelled).

For everything else about the site, use the `devparsi-site-guide` skill or `/mcp`.
