// Ricette di dolci: ricette di partenza, calcolo delle dosi e importazione (Excel o testo). Tutto locale, senza AI.
// Ricetta: { id, name, yield, yieldUnit, per, ingredients: [{ food, qty, unit, note }], baking: [{ temp, time }], steps: [], notes, t }
// - yield/yieldUnit: quanto viene con le dosi salvate (es. 120 biscotti); per: pezzi a persona
// - qty null = quanto basta: non cambia con le dosi
import { parseItem } from "./pdfplan.js";

const I = (food, qty = null, unit = qty == null ? "" : "g", note = "") => ({ food, qty, unit, note });
const B = (id, name, pieces, ingredients, baking) => ({ id: `base-${id}`, name, yield: pieces, yieldUnit: "biscotti", per: 4, ingredients, baking: baking.map(([temp, time]) => ({ temp, time })), steps: [], notes: "", t: 0 });

// dal foglio "Dosi" di biscotti_2026.xlsx
export const BASE = [
  B("cantucci", "Cantucci", 120, [I("Zucchero", 450), I("Uova", 3, "pz"), I("Limone", 1, "pz"), I("Burro", 120), I("Vaniglia"), I("Lievito", 12), I("Sale"), I("Liquore", 3, "cucchiaio"),
    I("Farina", 637.5), I("Mandorle", 60), I("Pinoli", 30), I("Uva passa", 45)], [["175", "20"], ["160", "12"]]),
  B("cacao", "Biscotti al cacao", 80, [I("Burro", 250), I("Cacao", 60), I("Zucchero a velo", 140), I("Sale"), I("Tuorli", 4, "pz"), I("Farina", 320), I("Zucchero di canna")], [["170", "12"]]),
  B("frolla", "Frolla", 40, [I("Farina", 600), I("Burro", 400), I("Zucchero a velo", 160), I("Tuorli", 4, "pz"), I("Vaniglia"), I("Sale")], [["180", "12"]]),
  B("sugar-cookies", "Sugar cookies", 120, [I("Farina", 480), I("Sale", 0.25, "cucchiaino"), I("Lievito", 0.25, "cucchiaino"), I("Burro", 227), I("Zucchero", 200), I("Uova", 2, "pz"), I("Spezie")], [["190", "12"]]),
  B("mirtilli", "Biscotti ai mirtilli rossi", 80, [I("Burro", 550), I("Zucchero", 250), I("Arancia", 2, "pz"), I("Sale"), I("Cannella"), I("Farina", 750), I("Mirtilli rossi", 125)], [["150", "20"]]),
  B("cocco-lime", "Biscotti cocco e lime", 80, [I("Farina", 400), I("Lievito"), I("Amido di mais", 60), I("Burro", 260), I("Zucchero", 200), I("Latte", 80, "ml"), I("Sale"), I("Lime", 6, "pz"), I("Cocco", 40)], [["180", "15/18"]]),
];
export const isBase = (id) => BASE.some((r) => r.id === id);

// ricette visibili: quelle di partenza (salvo modifiche o eliminazioni) + quelle dell'utente
export function allRecipes(saved = {}) {
  const map = new Map(BASE.map((r) => [r.id, r]));
  for (const r of Object.values(saved ?? {})) if (r?.id) map.set(r.id, r);
  return [...map.values()].filter((r) => !r.deleted).map((r) => structuredClone(r)).sort((a, b) => a.name.localeCompare(b.name, "it"));
}
export const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const blankRecipe = () => ({ id: newId(), name: "", yield: 40, yieldUnit: "biscotti", per: 4, ingredients: [], baking: [], steps: [], notes: "", t: 0 });

// ---------------------------------------------------------------- dosi
export const num = (s) => { const n = Number(String(s ?? "").trim().replace(",", ".")); return String(s ?? "").trim() !== "" && Number.isFinite(n) ? n : null; };
export const forPeople = (r) => r.yieldUnit === "persone";
export const basePeople = (r) => forPeople(r) ? r.yield : r.yield / (r.per || 1);
// scelta delle dosi: { mode: "people" | "pieces" | "mult", people, per, pieces, op: "x" | "/", n }
export function factorOf(r, v = {}) {
  let f = 1;
  if (v.mode === "people" && v.people > 0) f = v.people * (forPeople(r) ? 1 : (v.per > 0 ? v.per : r.per || 1)) / r.yield;
  else if (v.mode === "pieces" && v.pieces > 0) f = v.pieces / r.yield;
  else if (v.mode === "mult" && v.n > 0) f = v.op === "/" ? 1 / v.n : v.n;
  return Number.isFinite(f) && f > 0 ? Math.min(f, 1000) : 1;
}
export const scale = (r, f) => r.ingredients.map((i) => ({ ...i, qty: i.qty == null ? null : i.qty * f }));

const it = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("it-IT");
const FR = [[0, ""], [1 / 4, "¼"], [1 / 3, "⅓"], [1 / 2, "½"], [2 / 3, "⅔"], [3 / 4, "¾"], [1, ""]];
export function fraction(q) {
  if (q < 0.19) return q < 0.1 ? null : "⅛";
  let w = Math.floor(q + 1e-9); const rest = q - w;
  const [v, s] = FR.reduce((a, b) => Math.abs(b[0] - rest) < Math.abs(a[0] - rest) - 1e-9 ? b : a);
  if (v === 1) w++;
  return `${w || ""}${s}` || "¼";
}
const PLURAL = { cucchiaio: "cucchiai", cucchiaino: "cucchiaini", bustina: "bustine", fetta: "fette", tazza: "tazze", bicchiere: "bicchieri", vasetto: "vasetti", confezione: "confezioni" };
export function qtyText({ qty, unit }) {
  if (qty == null) return "q.b.";
  if (unit === "g" || unit === "ml") return `${it(qty, qty < 10 ? 1 : 0)} ${unit}`;
  const f = fraction(qty);
  if (f == null) return unit === "pz" ? it(qty, 2) : "un pizzico";
  return unit === "pz" ? f : `${f} ${qty > 1.1 ? PLURAL[unit] ?? unit : unit}`;
}
// uova non intere: peso equivalente (uovo medio sgusciato ≈ 50 g, tuorlo ≈ 18 g, albume ≈ 32 g)
export function eggHint({ food, qty, unit }) {
  if (unit !== "pz" || qty == null || Math.abs(qty - Math.round(qty)) < 0.05) return "";
  const e = [[/\btuorl/i, 18, "di tuorlo"], [/\balbum/i, 32, "di albume"], [/\buov/i, 50, "di uovo sbattuto"]].find(([re]) => re.test(food));
  return e ? `≈ ${it(qty * e[1], 0)} g ${e[2]}` : "";
}

// ---------------------------------------------------------------- importazione da testo ("Farina 300 g", "2 uova", "sale q.b.")
const EN = { tsp: "cucchiaino", tbsp: "cucchiaio" };
export function parseLine(line) {
  const s = String(line ?? "").replace(/½/g, "1/2").replace(/¼/g, "1/4").replace(/¾/g, "3/4")
    .replace(/(?:(\d+)\s+)?(\d+)\/(\d+)/g, (m, w, a, b) => Number(b) ? String(Math.round((Number(w ?? 0) + a / b) * 1000) / 1000) : m)
    .replace(/\b(tsp|tbsp)\b/gi, (m) => EN[m.toLowerCase()]).replace(/^\s*[-•*]\s*/, "").trim();
  const p = s && parseItem(s);
  return p ? { food: p.food, qty: p.qty, unit: p.unit, note: /^a piacere$/.test(p.note) ? "" : p.note } : null;
}
export const parseText = (text) => String(text ?? "").split(/\r?\n/).map(parseLine).filter(Boolean);

// ---------------------------------------------------------------- importazione da Excel (.xlsx)
const td = new TextDecoder();
async function unzip(buf) {
  const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("Il file non è un Excel .xlsx valido.");
  const files = {};
  let p = dv.getUint32(e + 16, true);
  for (let n = dv.getUint16(e + 10, true); n > 0; n--) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), size = dv.getUint32(p + 24, true);
    const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
    const name = td.decode(u8.subarray(p + 46, p + 46 + nl));
    p += 46 + nl + xl + cl;
    if (!/^xl\/(sharedStrings|worksheets\/[^/]+)\.xml$/.test(name)) continue;
    if (size > 20e6) throw new Error("Foglio troppo grande.");
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = u8.subarray(start, start + csize);
    files[name] = method === 0 ? td.decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text();
  }
  return files;
}
const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(x?)([0-9a-f]+);/gi, (m, x, c) => String.fromCodePoint(parseInt(c, x ? 16 : 10))).replace(/&amp;/g, "&");
const texts = (x) => unxml([...x.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(""));
// formule aritmetiche senza valore salvato ("300*1.5+20")
export function arith(f) {
  if (!/^[\d\s.+*/-]+$/.test(f)) return null;
  const v = f.replace(/\s/g, "").replace(/-/g, "+-").split("+").filter(Boolean).reduce((sum, t) => sum + t.split(/(?=[*/])/).reduce((a, x) => x[0] === "*" ? a * x.slice(1) : x[0] === "/" ? a / x.slice(1) : Number(x), 0), 0);
  return Number.isFinite(v) ? v : null;
}
// fogli come Map "riga,colonna" → testo o numero (indici da 1)
export async function readXlsx(buf) {
  const files = await unzip(buf);
  const shared = [...(files["xl/sharedStrings.xml"] ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  return Object.keys(files).filter((n) => n.includes("worksheets/")).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).map((n) => {
    const cells = new Map();
    for (const m of files[n].matchAll(/<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = m[1].match(/\br="([A-Z]+)(\d+)"/); if (!ref || !m[2]) continue;
      const t = m[1].match(/\bt="(\w+)"/)?.[1], v = m[2].match(/<v>([\s\S]*?)<\/v>/)?.[1], f = m[2].match(/<f[^>]*>([\s\S]*?)<\/f>/)?.[1];
      const val = t === "s" ? shared[Number(v)] : t === "inlineStr" ? texts(m[2]) : t === "str" ? unxml(v ?? "") : t === "e" ? null : v ? Number(v) : f ? arith(unxml(f)) : null;
      if (val == null || val === "") continue;
      cells.set(`${ref[2]},${[...ref[1]].reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0)}`, typeof val === "string" ? val.trim() : val);
    }
    return cells;
  });
}

const PIECES = /^(uov|tuorl|album|limon|aranc|lime|mel[ae]\b|per[ae]\b|banan)/i;
function cellIngredient(food, v) {
  if (typeof v === "number") return { food, qty: v, unit: PIECES.test(food) ? "pz" : /^(latte|panna|acqua)\b/i.test(food) ? "ml" : "g", note: "" };
  if (/^q\.?\s?b\.?$/i.test(v)) return { food, qty: null, unit: "", note: "" };
  const p = parseLine(`${food} ${v}`);
  return p ? { ...p, food } : { food, qty: null, unit: "", note: String(v) };
}
// Un blocco per ricetta: nome nella prima riga (e pezzi due colonne più a destra), sotto "ingrediente | dose",
// poi righe "170° | 12 min" per la cottura. Il blocco finisce dopo tre righe vuote.
export function recipesFromSheet(cells) {
  const at = (r, c) => cells.get(`${r},${c}`);
  const keys = [...cells.keys()].map((k) => k.split(",").map(Number));
  if (!keys.length) return [];
  const top = Math.min(...keys.map((k) => k[0])), last = Math.max(...keys.map((k) => k[0])), cols = Math.max(...keys.map((k) => k[1]));
  const out = [];
  for (let c = 1; c <= cols; c++) {
    const head = at(top, c);
    if (typeof head !== "string") continue;
    const ingredients = [], baking = [];
    for (let r = top + 1, blank = 0; r <= last && blank < 3; r++) {
      const a = at(r, c), b = at(r, c + 1);
      if (a == null && b == null) { blank++; continue; }
      blank = 0;
      const temp = String(a ?? "").match(/^(\d{2,3})\s*°/);
      if (temp) baking.push({ temp: temp[1], time: String(b ?? "").replace(/\s*min.*$/i, "").trim() });
      else if (typeof a === "string" && b != null) ingredients.push(cellIngredient(a, b));
    }
    if (ingredients.filter((i) => i.qty != null).length < 2) continue;
    const name = head.replace(/\s*\(\d+\)\s*$/, "").toLowerCase().replace(/^\p{L}/u, (x) => x.toUpperCase());
    const y = at(top, c + 2);
    out.push({ ...blankRecipe(), name, yield: typeof y === "number" && y > 0 ? y : 40, ingredients, baking });
  }
  return out;
}
// stessa ricetta anche con un altro nome: confronto su ingredienti e dosi
export const signature = (r) => r.ingredients.map((i) => `${i.food.toLowerCase()}|${i.qty == null ? "" : Math.round(i.qty * 100) / 100}|${i.unit}`).sort().join(";");
export async function importXlsx(buf, existing = []) {
  const found = (await readXlsx(buf)).flatMap(recipesFromSheet), have = new Set(existing.map(signature));
  const recipes = found.filter((r) => !have.has(signature(r)));
  return { recipes, skipped: found.length - recipes.length };
}
