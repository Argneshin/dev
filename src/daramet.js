// Daramet (daramet.com) read-only integration.
//
// The public embed endpoint returns the raised total and the donation count;
// the profile endpoint returns the campaign goal and title. Everything here is
// pure so the shapes can be tested with mocked responses: a malformed answer
// must never turn into invented money, donors or a completed campaign.

export function dmNum(v) {
  return parseInt(String(v == null ? 0 : v).replace(/[^\d-]/g, ""), 10) || 0;
}

export function parseDarametEmbed(d) {
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  // Daramet's API reports amounts in Rials; the site displays Tomans
  // (1 Toman = 10 Rials), so divide by 10 to match Daramet's own page.
  return {
    total: Math.round(dmNum(d.totalAmountCount) / 10),
    count: dmNum(d.totalDonateCount),
    avatar: /^https:\/\//.test(String(d.avatar || "")) ? String(d.avatar) : "",
    username: String(d.username || ""),
    displayname: String(d.displayname || "")
  };
}

export function parseDarametProfile(pd) {
  const camp = pd && !Array.isArray(pd) && Array.isArray(pd.campaign) ? pd.campaign[0] : null;
  if (!camp || typeof camp !== "object") return { goal: 0, title: "", earn: 0 };
  // Daramet's API reports amounts in Rials; the site displays Tomans
  // (1 Toman = 10 Rials), so divide by 10 to match Daramet's own page.
  return {
    goal: Math.round(dmNum(camp.campaign_goal) / 10),
    title: String(camp.title || "").trim(),
    earn: Math.round(dmNum(camp.campaign_earn) / 10)
  };
}

// Reads both endpoints. Returns null for any failure (HTTP error, timeout,
// invalid JSON, wrong shape) so the caller can fall back to the last good copy.
export async function readDaramet(fetchImpl, o) {
  if (typeof fetchImpl !== "function") return null;
  try {
    const res = await fetchImpl(o.api, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ rule: "embed", data: String(o.id) }),
      signal: AbortSignal.timeout(o.timeoutMs || 8000)
    });
    if (!res || !res.ok) return null;
    let d;
    try {
      d = await res.json();
    } catch (e) {
      return null;
    }
    const e = parseDarametEmbed(d);
    if (!e) return null;
    let prof = { goal: 0, title: "", earn: 0 };
    try {
      const pres = await fetchImpl(o.profileUrl, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ rule: "userdata", user: o.user || e.username, action: "get" }),
        signal: AbortSignal.timeout(o.timeoutMs || 8000)
      });
      if (pres && pres.ok) {
        try {
          prof = parseDarametProfile(await pres.json());
        } catch (err) {}
      }
    } catch (err) {}
    return {
      total: e.total || prof.earn || 0,
      count: e.count,
      goal: prof.goal,
      title: prof.title,
      avatar: e.avatar,
      user: e.username,
      // The configured account is the public identity; an embed response can
      // still echo an old display name after a rename.
      username: o.user || e.username,
      displayname: o.user || e.displayname || e.username || "Daramet"
    };
  } catch (e) {
    return null;
  }
}

function int(v) {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Combines a live reading with the last good one. A failed call keeps the last
// valid totals (stale) instead of zeroing the bar; with no cached copy at all
// the state is explicitly unavailable rather than a made-up 0/100%.
export function mergeDaramet(dm, prev, o) {
  const p = prev && typeof prev === "object" ? prev : {};
  const count = dm ? dm.count : int(p.count);
  const total = dm ? dm.total : int(p.total);
  // The displayed goal comes straight from Daramet when it provides one.
  // Otherwise fall back to an admin-set goal, then the site's configured goal
  // (site.config donate.goal), then the last cached goal on a failed call.
  const dmGoal = dm ? int(dm.goal) : 0;
  const adminGoal = int(o && o.adminGoal);
  const configuredGoal = int(o && o.fallbackGoal);
  const cachedGoal = int(p.goal);
  let goal = 0;
  if (dmGoal > 0) goal = dmGoal;
  else if (adminGoal > 0) goal = adminGoal;
  else if (configuredGoal > 0) goal = configuredGoal;
  else if (cachedGoal > 0) goal = cachedGoal;
  const percent = goal > 0 ? Math.max(0, Math.min(100, Math.round(total / goal * 1000) / 10)) : 0;
  return {
    title: (dm && dm.title) || p.title || o.fallbackTitle || "",
    goal,
    current: total,
    percent,
    updatedAt: dm ? new Date(o.now || Date.now()).toISOString() : String(p.saved || ""),
    stale: !dm && !!p.saved,
    unavailable: !dm && !p.saved,
    top: [],
    last: null,
    lastAt: 0,
    count,
    dm: dm || p.dm || null,
    link: o.link || "",
    source: "daramet"
  };
}
