// Seeds a local `wrangler dev` KV store with the fixtures
// tests/integration.local.mjs expects. Safe: local persistence only.
// Run: node tests/seed.local.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const ORDER1 = "aaaabbbbccccdddd0000ffff";
const ORDER2 = "111122223333444455556666";
const ORDER3 = "999988887777666655554444";
const LEGACY = "aaaabbbbccccdddd0000eeee";
const now = new Date().toISOString();

const content = {
  projects: [
    {
      id: "prj-site",
      title: { fa: "سایت شخصی", en: "Personal site" },
      desc: { fa: "یک Worker برای همه‌چیز", en: "One Worker for everything" },
      tags: ["Cloudflare", "Go"],
      year: "2026",
      url: "https://github.com/Argneshin/dev",
      status: "published"
    }
  ],
  posts: [
    {
      slug: "hello-devparsi",
      title: { fa: "سلام دِوپارسی", en: "Hello DevParsi" },
      desc: { fa: "اولین نوشته", en: "The first post" },
      body: { fa: "این یک نوشتهٔ آزمایشی است.", en: "This is a test post." },
      date: "2026-01-01",
      status: "published"
    },
    {
      slug: "draft-post",
      title: { fa: "پیش‌نویس", en: "Draft" },
      desc: { fa: "هنوز منتشر نشده", en: "Not published yet" },
      body: { fa: "محرمانه", en: "Secret" },
      date: "2026-01-02",
      status: "draft"
    }
  ]
};

const shop = {
  products: [
    {
      id: "prd-test",
      name: { fa: "محصول آزمایشی", en: "Test product" },
      desc: { fa: "برای تست", en: "For tests" },
      price: 120000,
      mode: "invoice",
      url: "",
      fields: [],
      active: true,
      created: "2026-01-01"
    }
  ],
  custom: { enabled: false, min: 1000, title: { fa: "پرداخت دلخواه", en: "Custom payment" }, desc: { fa: "", en: "" }, fields: [] }
};

const order1 = {
  ref: ORDER1,
  kind: "shop",
  product: "prd-test",
  product_name: "Test product",
  amount: 120000,
  total_toman: 120000,
  currency: "TOMAN",
  status: "pending",
  invoice_token: "tok_aaa111",
  created: "2026-01-01T10:00:00.000Z",
  updated: "2026-01-01T10:00:00.000Z",
  history: [{ at: "2026-01-01T10:00:00.000Z", from: "", to: "pending", event: "order.created" }]
};
const order2 = {
  ref: ORDER2,
  kind: "shop",
  product: "prd-test",
  product_name: "Second product",
  amount: 50000,
  total_toman: 50000,
  currency: "TOMAN",
  status: "pending",
  invoice_token: "tok_bbb222",
  created: "2026-01-01T11:00:00.000Z",
  updated: "2026-01-01T11:00:00.000Z",
  history: [{ at: "2026-01-01T11:00:00.000Z", from: "", to: "pending", event: "order.created" }]
};

const order3 = {
  ref: ORDER3,
  kind: "shop",
  product: "prd-test",
  product_name: "Concurrent product",
  amount: 70000,
  total_toman: 70000,
  currency: "TOMAN",
  status: "pending",
  invoice_token: "tok_ccc333",
  created: "2026-01-01T12:00:00.000Z",
  updated: "2026-01-01T12:00:00.000Z",
  history: [{ at: "2026-01-01T12:00:00.000Z", from: "", to: "pending", event: "order.created" }]
};

const keys = {
  "content:v1": content,
  "shop:v1": shop,
  "noapay:v1": { apiKey: "test-api-key", webhookSecret: "test-webhook-secret" },
  ["noapay:order:" + ORDER1]: order1,
  ["noapay:order:" + ORDER2]: order2,
  ["noapay:order:" + ORDER3]: order3,
  ["noapay:invoice:tok_aaa111"]: ORDER1,
  ["noapay:invoice:tok_bbb222"]: ORDER2,
  ["noapay:invoice:tok_ccc333"]: ORDER3,
  "noapay:orders": {
    [LEGACY]: {
      kind: "shop",
      amount: 50000,
      total_toman: 50000,
      product_name: "Legacy order",
      status: "pending",
      invoice_token: "tok_legacy1",
      created: "2025-12-01T09:00:00.000Z"
    }
  },
  "guestbook:v1": [],
  "snake:v1": { board: [] }
};

mkdirSync(".tmp", { recursive: true });
for (const [key, value] of Object.entries(keys)) {
  const body = typeof value === "string" ? value : JSON.stringify(value);
  writeFileSync(".tmp/" + key.replace(/[^a-z0-9]+/gi, "_") + ".json", body);
  execFileSync("npx", ["wrangler", "kv", "key", "put", "--local", "--persist-to", ".wrangler/state", "--binding", "STATS_KV", key, body], { stdio: "pipe" });
  console.log("seeded " + key);
}
console.log("done — " + now);
