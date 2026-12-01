// Lista della spesa condivisa tramite link (https://…/KitchenBort/#lista=CHIAVE).
// La chiave sta dopo "#" e non viene mai inviata al server; il contenuto è cifrato come la sincronizzazione.
// Documento: { title, week, listT, sections: [{ name, items: [{ name, need, buy, note }] }],
//              checked: { nome: { v, t } }, extra: { nome: { name, need, by, t, v } } }
import { derive, seal, unseal, fetchBox, putBox, newKey, normKey, validKey } from "./sync.js";

export { newKey, validKey, normKey };
export const shareUrl = (key, base = location.href) => { const u = new URL(base); u.hash = `lista=${normKey(key)}`; u.search = ""; return u.href; };
export const keyFromHash = (hash = location.hash) => { const m = String(hash).match(/lista=([A-Za-z0-9-]{25,40})/); return m && validKey(m[1]) ? normKey(m[1]) : null; };

export function mergeList(a, b) {
  if (!a) return b; if (!b) return a;
  const base = (b.listT ?? 0) > (a.listT ?? 0) ? b : a;
  const pick = (x, y) => { const out = { ...x }; for (const [k, v] of Object.entries(y ?? {})) if (!out[k] || (v.t ?? 0) > (out[k].t ?? 0)) out[k] = v; return out; };
  return { ...base, checked: pick(a.checked ?? {}, b.checked ?? {}), extra: pick(a.extra ?? {}, b.extra ?? {}) };
}

const creds = new Map();
async function credsFor(key) { if (!creds.has(key)) creds.set(key, await derive(key, "list")); return creds.get(key); }
export async function pull(key) { const c = await credsFor(key); const box = await fetchBox(c.id); return box ? unseal(box, c.key) : null; }
// unisce con la copia sul server e salva; restituisce il documento unito
export async function push(key, doc) {
  const c = await credsFor(key);
  const box = await fetchBox(c.id);
  const merged = mergeList(box ? await unseal(box, c.key) : null, doc);
  await putBox(c.id, await seal(merged, c.key));
  return merged;
}
