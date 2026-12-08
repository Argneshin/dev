import test from "node:test";
import assert from "node:assert/strict";
import { readDaramet, mergeDaramet, parseDarametProfile } from "../src/daramet.js";

const API = "https://daramet.example/embed";
const PROFILE = "https://daramet.example/profile";
const OPTS = { api: API, profileUrl: PROFILE, id: "42", user: "arshia", timeoutMs: 50 };

const res = (body, ok = true) => ({ ok, json: async () => body });
const mock = (embed, profile) => async (url) => {
  if (url === API) return typeof embed === "function" ? embed() : res(embed);
  if (url === PROFILE) return typeof profile === "function" ? profile() : res(profile);
  throw new Error("unexpected url " + url);
};

test("a successful response reads the total, count, goal and title", async () => {
  const dm = await readDaramet(
    mock(
      { totalAmountCount: "1,250,000", totalDonateCount: "42", username: "old-name", displayname: "Old" },
      { campaign: [{ campaign_goal: "2000000", title: "DevParsi", campaign_earn: "0" }] }
    ),
    OPTS
  );
  assert.equal(dm.total, 1250000);
  assert.equal(dm.count, 42);
  assert.equal(dm.goal, 2000000);
  assert.equal(dm.title, "DevParsi");
  assert.equal(dm.username, "arshia", "the configured account is the public identity");
});

test("zero donations stay zero and never become a completed campaign", async () => {
  const dm = await readDaramet(mock({ totalAmountCount: "0", totalDonateCount: "0" }, { campaign: [{ campaign_goal: "500000" }] }), OPTS);
  const data = mergeDaramet(dm, null, { fallbackGoal: 900000, fallbackTitle: "x", link: "" });
  assert.equal(data.current, 0);
  assert.equal(data.count, 0);
  assert.equal(data.percent, 0);
  assert.equal(data.goal, 900000);
});

test("missing fields are read as zero instead of inventing numbers", async () => {
  const dm = await readDaramet(mock({}, {}), OPTS);
  assert.equal(dm.total, 0);
  assert.equal(dm.count, 0);
  assert.equal(dm.goal, 0);
  assert.equal(dm.avatar, "");
  const data = mergeDaramet(dm, null, { fallbackGoal: 0, fallbackTitle: "DevParsi", link: "" });
  assert.equal(data.current, 0);
  assert.equal(data.percent, 0);
  assert.equal(data.title, "DevParsi");
});

test("invalid JSON is treated as a failed call", async () => {
  const dm = await readDaramet(mock(() => ({ ok: true, json: async () => { throw new SyntaxError("bad json"); } })), OPTS);
  assert.equal(dm, null);
});

test("an HTTP failure is treated as a failed call", async () => {
  assert.equal(await readDaramet(mock(() => res({}, false)), OPTS), null);
});

test("a timeout or network error is treated as a failed call", async () => {
  const dm = await readDaramet(async () => {
    throw new DOMException("timeout", "AbortError");
  }, OPTS);
  assert.equal(dm, null);
});

test("a failed call keeps the last valid cached reading", async () => {
  const prev = { total: 500000, goal: 1000000, count: 7, title: "DevParsi", saved: "2026-01-02T03:04:05.000Z" };
  const data = mergeDaramet(null, prev, { fallbackGoal: 0, fallbackTitle: "x", link: "" });
  assert.equal(data.current, 500000);
  assert.equal(data.count, 7);
  assert.equal(data.goal, 1000000);
  assert.equal(data.percent, 50);
  assert.equal(data.stale, true);
  assert.equal(data.unavailable, false);
  assert.equal(data.updatedAt, prev.saved);
});

test("with no cache at all a failure is unavailable, not a zeroed or full bar", async () => {
  const data = mergeDaramet(null, null, { fallbackGoal: 1000000, fallbackTitle: "DevParsi", link: "" });
  assert.equal(data.unavailable, true);
  assert.equal(data.stale, false);
  assert.equal(data.current, 0);
  assert.equal(data.percent, 0);
  assert.equal(data.count, 0);
  assert.deepEqual(data.top, []);
  assert.equal(data.last, null);
});

test("the site's configured goal wins over Daramet's and cached goals", async () => {
  const dm = await readDaramet(mock({ totalAmountCount: "250000", totalDonateCount: "3" }, { campaign: [{ campaign_goal: "500000", title: "new goal" }] }), OPTS);
  const prev = { total: 100000, goal: 1000000, count: 1, saved: "2026-01-01T00:00:00.000Z" };
  const data = mergeDaramet(dm, prev, { fallbackGoal: 900000, fallbackTitle: "x", link: "" });
  assert.equal(data.goal, 900000);
  assert.equal(data.current, 250000);
  assert.equal(data.percent, Math.round(250000 / 900000 * 1000) / 10);
  assert.equal(data.stale, false);
});

test("a completed campaign is capped at 100 percent", async () => {
  const dm = await readDaramet(mock({ totalAmountCount: "3000000", totalDonateCount: "9" }, { campaign: [{ campaign_goal: "2000000" }] }), OPTS);
  const data = mergeDaramet(dm, null, { fallbackGoal: 2000000, fallbackTitle: "x", link: "" });
  assert.equal(data.percent, 100);
});

test("an incorrect profile response keeps the embed totals and uses no goal", () => {
  assert.deepEqual(parseDarametProfile([]), { goal: 0, title: "", earn: 0 });
  assert.deepEqual(parseDarametProfile({ campaign: "nope" }), { goal: 0, title: "", earn: 0 });
  assert.deepEqual(parseDarametProfile(null), { goal: 0, title: "", earn: 0 });
});

test("a failing profile endpoint still returns the embed total", async () => {
  const dm = await readDaramet(mock({ totalAmountCount: "70000", totalDonateCount: "5" }, () => res({}, false)), OPTS);
  assert.equal(dm.total, 70000);
  assert.equal(dm.count, 5);
  assert.equal(dm.goal, 0);
});
