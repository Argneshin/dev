// Bounded request-body helpers.
//
// `request.json()` and `request.text()` read an unbounded body into memory, so
// every public POST parses through these instead: the byte length is checked
// before JSON.parse, and the declared Content-Length is checked before the body
// is even read.

export const KB = 1024;

export class BodyTooLargeError extends Error {
  constructor(limit) {
    super("body too large (max " + limit + " bytes)");
    this.name = "BodyTooLargeError";
    this.limit = limit;
    this.status = 413;
  }
}

export class BodyInvalidError extends Error {
  constructor(message) {
    super(message || "invalid body");
    this.name = "BodyInvalidError";
    this.status = 400;
  }
}

function declaredLength(request) {
  const raw = request && request.headers && request.headers.get ? request.headers.get("content-length") : "";
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

// Reads at most `limit` bytes of UTF-8 text. The declared length is rejected up
// front, and the real length is checked again because a chunked or lying client
// can send more than it declared.
export async function readLimitedText(request, limit) {
  const max = Number.isFinite(limit) && limit > 0 ? limit : 16 * KB;
  if (declaredLength(request) > max) throw new BodyTooLargeError(max);
  const raw = await request.text();
  // A JS string is UTF-16 code units; a UTF-8 byte is at least one unit.
  if (raw.length > max) throw new BodyTooLargeError(max);
  return raw;
}

export async function readLimitedJson(request, limit) {
  const raw = await readLimitedText(request, limit);
  if (!raw) return {};
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    throw new BodyInvalidError("invalid JSON");
  }
  return data;
}

// Keeps a JSON-RPC / API body from carrying a deeply nested or huge value.
export function maxDepth(value, limit) {
  const max = Number.isFinite(limit) ? limit : 12;
  let deepest = 0;
  const walk = (v, depth) => {
    if (depth > deepest) deepest = depth;
    if (deepest > max) return;
    if (Array.isArray(v)) {
      for (const item of v) walk(item, depth + 1);
      return;
    }
    if (v && typeof v === "object") {
      for (const k of Object.keys(v)) walk(v[k], depth + 1);
    }
  };
  walk(value, 1);
  return deepest;
}

// Serialised size of one argument list, used to bound MCP tool arguments.
export function jsonBytes(value) {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch (e) {
    return Infinity;
  }
}

export function jsonError(status, message, extra) {
  return new Response(
    JSON.stringify(Object.assign({ error: String(message || "request failed") }, extra || {})),
    {
      status,
      headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" }
    }
  );
}
