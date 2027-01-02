// Sincronizzazione tra dispositivi, cifrata end-to-end.
// - Una "chiave di sincronizzazione" casuale (125 bit, es. ABCDE-FGHJK-…) generata sul primo dispositivo e inserita sugli altri.
//   Dalla chiave si derivano l'identificativo sul server (SHA-256) e la chiave di cifratura (PBKDF2 → AES-256-GCM):
//   il server riceve solo dati compressi e cifrati e non può leggerli.
// - Server: lo stesso contenitore cifrato usato da BortEconomy (Cloudflare, /api/sync/<id>, massimo 512 KB).
// - Unione: diario giorno per giorno, menu settimana per settimana, dolci ricetta per ricetta, il resto per sezione; vince la modifica più recente.

export const SYNC_URL = "https://borteconomy.pages.dev/api/sync/";
export const SECTIONS = ["plan", "weeks", "shop", "pantry", "diary", "sweets", "book", "bimby", "settings"];
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const enc = new TextEncoder(), dec = new TextDecoder();
const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// ---------------------------------------------------------------- chiave e crittografia
export function newKey() {
  const r = crypto.getRandomValues(new Uint8Array(25));
  return [...r].map((x) => ALPHA[x & 31]).join("").match(/.{5}/g).join("-");
}
export const normKey = (k) => String(k ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const validKey = (k) => normKey(k).length === 25 && [...normKey(k)].every((c) => ALPHA.includes(c));
export const prettyKey = (k) => normKey(k).match(/.{1,5}/g)?.join("-") ?? "";
export async function derive(key, purpose = "sync") {
  const n = normKey(key);
  const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(`kitchenbort-${purpose}-id:${n}`)))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const base = await crypto.subtle.importKey("raw", enc.encode(n), "PBKDF2", false, ["deriveKey"]);
  const k = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(`kitchenbort-${purpose}-enc-v1`), iterations: 200000 }, base,
    { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  return { id, key: k };
}
async function gzip(u8, mode) {
  if (typeof CompressionStream === "undefined") return null;
  const s = new Blob([u8]).stream().pipeThrough(mode === "c" ? new CompressionStream("gzip") : new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function seal(obj, key) {
  const raw = enc.encode(JSON.stringify(obj));
  const z = await gzip(raw, "c");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, z ?? raw));
  return { v: 1, iv: b64(iv), ct: (z ? "z:" : "") + b64(ct) };
}
export async function unseal(box, key) {
  const z = box.ct.startsWith("z:");
  const pt = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(box.iv) }, key, unb64(z ? box.ct.slice(2) : box.ct)));
  return JSON.parse(dec.decode(z ? await gzip(pt, "d") : pt));
}

// ---------------------------------------------------------------- unione
// documento: { sezione: { t, v } }
const weekStamp = (w) => w?.changedAt ?? w?.createdAt ?? "";
export function merge(local, remote) {
  const out = {};
  for (const k of new Set([...Object.keys(local ?? {}), ...Object.keys(remote ?? {})])) {
    const L = local?.[k], R = remote?.[k];
    if (!L || !R) { out[k] = L ?? R; continue; }
    if ((k === "weeks" || k === "diary" || k === "sweets" || k === "bimby") && L.v && R.v) {
      const v = {};
      for (const sub of new Set([...Object.keys(L.v), ...Object.keys(R.v)])) {
        const a = L.v[sub], b = R.v[sub];
        if (!a || !b) { v[sub] = a ?? b; continue; }
        v[sub] = k === "weeks" ? (weekStamp(b) > weekStamp(a) ? b : a) : ((b.t ?? 0) > (a.t ?? 0) ? b : a);
      }
      out[k] = { t: Math.max(L.t ?? 0, R.t ?? 0), v };
    } else out[k] = (R.t ?? 0) > (L.t ?? 0) ? R : L;
  }
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  return { doc: out, pull: !same(out, local), push: !same(out, remote) };
}

// ---------------------------------------------------------------- server
export async function fetchBox(id) {
  const r = await fetch(SYNC_URL + id, { cache: "no-store" });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Errore del server (${r.status})`);
  return (await r.json()).box;
}
export async function putBox(id, box) {
  const r = await fetch(SYNC_URL + id, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ box }) });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? `Errore del server (${r.status})`);
  return (await r.json()).updated;
}
export async function deleteBox(id) { await fetch(SYNC_URL + id, { method: "DELETE" }).catch(() => {}); }
