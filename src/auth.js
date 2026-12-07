// Constant-time helpers for password and signature checks.
//
// `safeEqual` compares every position up to the longer input and folds the
// length difference into the result, so a wrong-length secret costs the same
// loop as a wrong-value one instead of returning early.

export function safeEqual(a, b) {
  const x = String(a == null ? "" : a);
  const y = String(b == null ? "" : b);
  const n = Math.max(x.length, y.length);
  let r = x.length ^ y.length;
  for (let i = 0; i < n; i++) r |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0);
  return r === 0;
}

// Basic credentials are `base64(user:password)`; only the password part is
// compared. Malformed headers return an empty string, which never matches a
// configured password because the caller checks that a password exists.
export function basicPassword(header) {
  const h = String(header || "");
  if (!/^basic /i.test(h)) return "";
  try {
    const bin = atob(h.slice(6).trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const decoded = new TextDecoder().decode(bytes);
    const i = decoded.indexOf(":");
    return i === -1 ? "" : decoded.slice(i + 1);
  } catch (e) {
    return "";
  }
}
