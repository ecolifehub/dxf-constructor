// Session cookie (HMAC-SHA256) and Google ID token verification (RS256 against Google JWKS).

const enc = new TextEncoder();
export const COOKIE = "og_session";
export const SESSION_DAYS = 30;
export const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = new Set(["accounts.google.com", "https://accounts.google.com"]);

export function b64url(bytes){
  let s = ""; const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  for(let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function unb64url(s){
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while(s.length % 4) s += "=";
  const bin = atob(s), out = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
const jsonB64 = o => b64url(enc.encode(JSON.stringify(o)));
const parseB64Json = s => JSON.parse(new TextDecoder().decode(unb64url(s)));

async function hmacKey(secret){
  return crypto.subtle.importKey("raw", enc.encode(secret), {name: "HMAC", hash: "SHA-256"}, false, ["sign", "verify"]);
}

export async function signSession(sub, secret, now = Date.now()){
  const body = jsonB64({sub, exp: Math.floor(now / 1000) + SESSION_DAYS * 86400});
  const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(body));
  return body + "." + b64url(sig);
}

export async function verifySession(value, secret, now = Date.now()){
  try {
    const [body, sig] = String(value || "").split(".");
    if(!body || !sig) return null;
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), unb64url(sig), enc.encode(body));
    if(!ok) return null;
    const p = parseB64Json(body);
    if(typeof p.sub !== "string" || !p.sub || !(p.exp * 1000 > now)) return null;
    return p;
  } catch { return null; }
}

export function sessionCookie(value, basePath){
  return `${COOKIE}=${value}; Path=${basePath || "/"}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
}
export function clearCookie(basePath){
  return `${COOKIE}=; Path=${basePath || "/"}; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
}
export function readCookie(req, name = COOKIE){
  const h = req.headers.get("cookie") || "";
  for(const part of h.split(";")){
    const i = part.indexOf("=");
    if(i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

// Constant-time string comparison (compares SHA-256 digests byte by byte).
export async function safeEqual(a, b){
  const [x, y] = await Promise.all([a, b].map(v => crypto.subtle.digest("SHA-256", enc.encode(String(v)))));
  const u = new Uint8Array(x), v = new Uint8Array(y);
  let d = 0; for(let i = 0; i < u.length; i++) d |= u[i] ^ v[i];
  return d === 0 && typeof a === "string" && typeof b === "string" && a.length > 0;
}

/* ---------- Google ID token ---------- */
let jwksCache = null; // {keys, exp}
export function resetJwksCache(){ jwksCache = null; }

async function loadJwks(force = false){
  if(!force && jwksCache && jwksCache.exp > Date.now()) return jwksCache.keys;
  const r = await fetch(JWKS_URL);
  if(!r.ok) throw new Error("jwks_fetch_" + r.status);
  const j = await r.json();
  const m = /max-age=(\d+)/.exec(r.headers.get("cache-control") || "");
  const ttl = Math.min(Math.max(m ? +m[1] : 3600, 60), 6 * 3600);
  jwksCache = {keys: Array.isArray(j.keys) ? j.keys : [], exp: Date.now() + ttl * 1000};
  return jwksCache.keys;
}

// Returns the verified payload or throws Error(reason).
export async function verifyGoogleIdToken(token, clientId, now = Date.now()){
  if(!clientId) throw new Error("no_client_id");
  const parts = String(token || "").split(".");
  if(parts.length !== 3) throw new Error("malformed");
  let header, payload;
  try { header = parseB64Json(parts[0]); payload = parseB64Json(parts[1]); } catch { throw new Error("malformed"); }
  if(header.alg !== "RS256" || !header.kid) throw new Error("bad_alg");
  let keys = await loadJwks();
  let jwk = keys.find(k => k.kid === header.kid);
  if(!jwk){ keys = await loadJwks(true); jwk = keys.find(k => k.kid === header.kid); }
  if(!jwk) throw new Error("unknown_kid");
  const key = await crypto.subtle.importKey("jwk", {kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true},
    {name: "RSASSA-PKCS1-v1_5", hash: "SHA-256"}, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, unb64url(parts[2]), enc.encode(parts[0] + "." + parts[1]));
  if(!ok) throw new Error("bad_signature");
  if(!ISSUERS.has(payload.iss)) throw new Error("bad_iss");
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if(!aud.includes(clientId)) throw new Error("bad_aud");
  if(!(typeof payload.exp === "number" && payload.exp * 1000 > now)) throw new Error("expired");
  if(payload.email_verified !== true && payload.email_verified !== "true") throw new Error("email_not_verified");
  if(typeof payload.sub !== "string" || !payload.sub || typeof payload.email !== "string") throw new Error("no_sub");
  return payload;
}
