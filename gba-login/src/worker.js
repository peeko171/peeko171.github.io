var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/worker.js
var ORIGIN = "https://peeko171.github.io";
var TTL = 43200;
var enc = new TextEncoder();
function cors(extra = {}) {
  return { "Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type, Authorization", "Access-Control-Max-Age": "86400", "Vary": "Origin", ...extra };
}
__name(cors, "cors");
function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: cors({ "Content-Type": "application/json", "Cache-Control": "no-store" }) });
}
__name(json, "json");
function b64u(bytes) {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
__name(b64u, "b64u");
function unb64(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const x = atob(s + "=".repeat((4 - s.length % 4) % 4));
  return Uint8Array.from(x, (c) => c.charCodeAt(0));
}
__name(unb64, "unb64");
async function sign(payload, secret) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const d = b64u(enc.encode(JSON.stringify(payload)));
  const sig = await crypto.subtle.sign("HMAC", k, enc.encode(d));
  return d + "." + b64u(new Uint8Array(sig));
}
__name(sign, "sign");
async function verify(token, secret) {
  if (typeof token !== "string" || token.length > 2048) return null;
  const p = token.split(".");
  if (p.length !== 2) return null;
  try {
    const k = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
    if (!await crypto.subtle.verify("HMAC", k, unb64(p[1]), enc.encode(p[0]))) return null;
    const v = JSON.parse(new TextDecoder().decode(unb64(p[0])));
    return ["peeko", "peeki"].includes(v.account) && v.exp > Math.floor(Date.now() / 1e3) ? v : null;
  } catch {
    return null;
  }
}
__name(verify, "verify");
function ownsFile(id, a) {
  return typeof id === "string" && new RegExp("(?:^|_)" + a + "(?:_auto)?_\\d+_[a-f0-9-]+$", "i").test(id);
}
__name(ownsFile, "ownsFile");
function onlyAccount(record, a) {
  const out = {};
  for (const k of [a, a + "_auto", a + "_history", a + "_auto_history"]) if (Object.prototype.hasOwnProperty.call(record || {}, k)) out[k] = record[k];
  return out;
}
__name(onlyAccount, "onlyAccount");
function rewrite(v, origin) {
  if (typeof v === "string") return v.replace(/https:\/\/(?:gba\.peeko171\.workers\.dev|gba\.internal)/gi, origin);
  if (Array.isArray(v)) return v.map((x) => rewrite(x, origin));
  if (v && typeof v === "object") {
    const o = {};
    for (const [k, x] of Object.entries(v)) o[k] = rewrite(x, origin);
    return o;
  }
  return v;
}
__name(rewrite, "rewrite");
async function corsResponse(r) {
  const h = new Headers(r.headers);
  for (const [k, v] of Object.entries(cors())) h.set(k, v);
  h.set("Cache-Control", "no-store");
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
}
__name(corsResponse, "corsResponse");
var worker_default = { async fetch(req, env) {
  const u = new URL(req.url);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors() });
  if (u.pathname === "/health") return json({ ok: true, service: "gba-login" });
  if (u.pathname === "/login" && req.method === "POST") {
    let b;
    try {
      b = await req.json();
    } catch {
      return json({ error: "Invalid login request." }, 400);
    }
    const a = b?.account, p = b?.password;
    if (!["peeko", "peeki"].includes(a) || typeof p !== "string" || !p || p.length > 256) return json({ error: "Invalid account or password." }, 400);
    const expected = a === "peeko" ? env.PWD_PEEKO : env.PWD_PEEKI;
    if (!expected || p !== expected) return json({ error: "Incorrect account or password." }, 401);
    if (typeof env.SESSION_SECRET !== "string" || env.SESSION_SECRET.length < 32) return json({ error: "Login service is not configured." }, 503);
    const now = Math.floor(Date.now() / 1e3);
    return json({ token: await sign({ account: a, iat: now, exp: now + TTL }, env.SESSION_SECRET), account: a, expiresAt: now + TTL });
  }
  const auth = req.headers.get("Authorization") || "", session = await verify(auth.startsWith("Bearer ") ? auth.slice(7) : "", env.SESSION_SECRET || "");
  if (!session) return json({ error: "Please log in again." }, 401);
  const account = session.account, backend = new URL(u.pathname + u.search, "https://gba.internal");
  if (u.pathname === "/api/chat" && req.method === "POST") {
    if (!env.GBA_AI) return json({ error: "AI service binding is missing." }, 503);
    const h = new Headers(req.headers);
    h.delete("Authorization");
    h.set("Origin", ORIGIN);
    return corsResponse(await env.GBA_AI.fetch(new Request(backend, { method: "POST", headers: h, body: req.body, duplex: "half" })));
  }
  if (!env.GBA) return json({ error: "Save service binding is missing." }, 503);
  if (u.pathname === "/saves" && req.method === "GET") {
    const r = await env.GBA.fetch(new Request(backend, { method: "GET", headers: { Origin: ORIGIN } }));
    if (!r.ok) return corsResponse(r);
    let d;
    try {
      d = await r.json();
    } catch {
      return json({ error: "Invalid save metadata." }, 502);
    }
    return json(rewrite(onlyAccount(d, account), u.origin));
  }
  if (u.pathname.startsWith("/file/") && req.method === "GET") {
    const id = decodeURIComponent(u.pathname.slice(6));
    if (!ownsFile(id, account)) return json({ error: "Save file not found." }, 404);
    return corsResponse(await env.GBA.fetch(new Request(backend, { method: "GET", headers: { Origin: ORIGIN } })));
  }
  if (u.pathname === "/save" && req.method === "POST") {
    const f = await req.formData();
    if (!(f.get("file") instanceof File)) return json({ error: "Missing save file." }, 400);
    f.set("slot", account);
    f.set("password", account === "peeko" ? env.PWD_PEEKO || "" : env.PWD_PEEKI || "");
    f.delete("master");
    const r = await env.GBA.fetch(new Request(backend, { method: "POST", headers: { Origin: ORIGIN }, body: f }));
    if (!r.ok) return corsResponse(r);
    let d;
    try {
      d = await r.json();
    } catch {
      return json({ error: "Invalid save response." }, 502);
    }
    return json(rewrite(d, u.origin));
  }
  if (u.pathname === "/delete" && req.method === "POST") {
    const f = await req.formData(), slot = f.get("slot"), id = f.get("file_id");
    if (![account, account + "_auto"].includes(slot) || !ownsFile(id, account)) return json({ error: "Save file not found." }, 404);
    return corsResponse(await env.GBA.fetch(new Request(backend, { method: "POST", headers: { Origin: ORIGIN }, body: f })));
  }
  return json({ error: "Not found." }, 404);
} };
export {
  worker_default as default
};
//# sourceMappingURL=worker.js.map

