// Ricette (dolci, salati e menù): ricette di partenza, calcolo delle dosi e importazione (Excel o testo). Tutto locale, senza AI.
// Ricetta: { id, name, yield, yieldUnit, per, ingredients: [{ food, qty, unit, note }], baking: [{ temp, time }], steps: [], notes, t }
// - yield/yieldUnit: quanto viene con le dosi salvate (es. 120 biscotti); per: pezzi a persona
// - yield null: non si sa per quante persone o pezzi sono le dosi, quindi si possono solo moltiplicare o dividere
// - kind: "dolce" (o assente), "salato", "gelato", "menu"; un menù ha anche dishes: [{ name, id }] con le ricette collegate
// - qty null = quanto basta: non cambia con le dosi
import { parseItem } from "./pdfplan.js";

const I = (food, qty = null, unit = qty == null ? "" : "g", note = "") => ({ food, qty, unit, note });
const B = (id, name, pieces, ingredients, baking) => ({ id: `base-${id}`, name, yield: pieces, yieldUnit: "biscotti", per: 4, ingredients, baking: baking.map(([temp, time]) => ({ temp, time })), steps: [], notes: "", t: 0 });

// foglio "Menù" e lista "Salato" dello stesso file. La lista è unica per tutto il menù: nelle ricette dei piatti ci sono
// solo le dosi attribuibili a un piatto; quelle in comune sono q.b. con una nota
function menu2026() {
  const note = "Dosi ricavate dalla lista unica del menù: controlla la divisione tra i piatti.";
  const P = (id, name, ingredients, kind = "salato") => ({ id: `base-${id}`, kind, name, yield: null, yieldUnit: "persone", per: 1, ingredients, baking: [], steps: [], notes: note, t: 0 });
  const sfoglia = I("Sfoglia", null, "", "4 in tutto, tra le due sfoglie"), pane = I("Pane", null, "", "2 in tutto, tra crostini e tagliere");
  const dishes = [
    P("crostini", "Crostini di pane, stracchino, acciughe e limone", [pane, I("Stracchino"), I("Acciughe", 1, "pz"), I("Limone", 1, "pz")]),
    P("sfoglia-salsiccia", "Sfoglia stracchino e salsiccia", [sfoglia, I("Stracchino", 300), I("Salsiccia", 600)]),
    P("sfoglia-salmone", "Sfoglia salmone", [sfoglia, I("Salmone", 1, "pz")]),
    P("tagliere", "Salame, formaggio e pane", [I("Salame", 2, "pz"), I("Formaggio", 2, "pz"), pane, I("Marmellatine", 2, "pz")]),
    P("girelle", "Girelle zucchine e philadelphia", [I("Pane tramezzini", 1, "pz"), I("Zucchine", 4, "pz"), I("Philadelphia", 150)]),
    P("lasagne", "Lasagne radicchio e provola", [I("Sfoglia lasagne", 2, "pz"), I("Radicchio"), I("Provola", 3, "pz"), I("Latte", 2000, "ml", "besciamella"), I("Burro", 160, "g", "besciamella")]),
    P("cinghiale", "Cinghiale, polenta e purè", [I("Cinghiale"), I("Polenta"), I("Patate", 1200, "g", "purè"), I("Latte", 360, "ml", "purè"), I("Burro", null, "", "purè")]),
    P("gelato-panettone", "Gelato panettone", [I("Latte", 1160, "ml"), I("Zucchero", 170), I("Panna", 120, "ml"), I("Panettone", 260)], "dolce"),
  ];
  const menu = { ...P("menu-2026", "Menù 2026", [I("Sfoglia", 4, "pz"), I("Stracchino", 300, "g", "più q.b."), I("Salsiccia", 600), I("Salmone", 1, "pz"), I("Pane", 2, "pz"), I("Acciughe", 1, "pz"), I("Limone", 1, "pz"),
    I("Salame", 2, "pz"), I("Formaggio", 2, "pz"), I("Marmellatine", 2, "pz"), I("Pane tramezzini", 1, "pz"), I("Zucchine", 4, "pz"), I("Philadelphia", 150), I("Sfoglia lasagne", 2, "pz"), I("Radicchio"), I("Provola", 3, "pz"),
    I("Patate", 1200), I("Burro", 245), I("Zucchero", 170), I("Latte", 3520, "ml"), I("Panna", 120, "ml"), I("Panettone", 260), I("Uova", 2, "pz")], "menu"),
    notes: "", dishes: dishes.map((d) => ({ name: d.name, id: d.id })) };
  return [...dishes, menu];
}

// dal foglio "Dosi" di biscotti_2026.xlsx
export const BASE = [
  B("cantucci", "Cantucci", 120, [I("Zucchero", 450), I("Uova", 3, "pz"), I("Limone", 1, "pz"), I("Burro", 120), I("Vaniglia"), I("Lievito", 12), I("Sale"), I("Liquore", 3, "cucchiaio"),
    I("Farina", 637.5), I("Mandorle", 60), I("Pinoli", 30), I("Uva passa", 45)], [["175", "20"], ["160", "12"]]),
  B("cacao", "Biscotti al cacao", 80, [I("Burro", 250), I("Cacao", 60), I("Zucchero a velo", 140), I("Sale"), I("Tuorli", 4, "pz"), I("Farina", 320), I("Zucchero di canna")], [["170", "12"]]),
  B("frolla", "Frolla", 40, [I("Farina", 600), I("Burro", 400), I("Zucchero a velo", 160), I("Tuorli", 4, "pz"), I("Vaniglia"), I("Sale")], [["180", "12"]]),
  B("sugar-cookies", "Sugar cookies", 120, [I("Farina", 480), I("Sale", 0.25, "cucchiaino"), I("Lievito", 0.25, "cucchiaino"), I("Burro", 227), I("Zucchero", 200), I("Uova", 2, "pz"), I("Spezie")], [["190", "12"]]),
  B("mirtilli", "Biscotti ai mirtilli rossi", 80, [I("Burro", 550), I("Zucchero", 250), I("Arancia", 2, "pz"), I("Sale"), I("Cannella"), I("Farina", 750), I("Mirtilli rossi", 125)], [["150", "20"]]),
  B("cocco-lime", "Biscotti cocco e lime", 80, [I("Farina", 400), I("Lievito"), I("Amido di mais", 60), I("Burro", 260), I("Zucchero", 200), I("Latte", 80, "ml"), I("Sale"), I("Lime", 6, "pz"), I("Cocco", 40)], [["180", "15/18"]]),
  ...menu2026(),
];
export const isBase = (id, book = []) => [...BASE, ...book].some((r) => r.id === id);

// ricette visibili: quelle di partenza (salvo modifiche o eliminazioni) + quelle dell'utente
// book: ricettario importato; le ricette salvate con lo stesso id lo personalizzano
export function allRecipes(saved = {}, book = []) {
  const map = new Map([...BASE, ...book].map((r) => [r.id, r]));
  for (const r of Object.values(saved ?? {})) if (r?.id) map.set(r.id, r);
  return [...map.values()].filter((r) => !r.deleted).map((r) => structuredClone(r)).sort((a, b) => a.name.localeCompare(b.name, "it"));
}
export function findRecipe(id, saved = {}, book = []) {
  const r = saved?.[id] ?? book.find((x) => x.id === id) ?? BASE.find((x) => x.id === id);
  return r && !r.deleted ? structuredClone(r) : undefined;
}
// ricerca per nome, categoria o ingrediente (tutte le parole); prima chi ha le parole nel nome
const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function search(recipes, q) {
  const words = plain(q).split(/[^a-z0-9]+/).filter(Boolean); if (!words.length) return [];
  const has = (text) => words.every((w) => text.includes(w)), A = [], B = [];
  for (const r of recipes) {
    const n = plain(r.name);
    if (has(n)) A.push(r); else if (has(`${n} ${plain(r.cat)} ${plain(r.author)} ${plain(r.ingredients.map((i) => i.food).join(" "))} ${plain((r.dishes ?? []).map((d) => d.name).join(" "))}`)) B.push(r);
  }
  const rank = (r) => { const n = plain(r.name), w = words.join(" "); return n === w ? 0 : n.startsWith(w) ? 1 : 2; };
  return [...A.sort((a, b) => rank(a) - rank(b)), ...B];
}
export const newId = () => `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
export const kindOf = (r) => r.kind ?? "dolce";
export const blankRecipe = (kind = "dolce") => ({ id: newId(), kind, name: "", ...(kind === "dolce" ? { yield: 40, yieldUnit: "biscotti", per: 4 } : kind === "gelato" ? { yield: 1000, yieldUnit: "g", per: 100 } : { yield: 4, yieldUnit: "persone", per: 1 }),
  ingredients: [], baking: [], steps: [], notes: "", ...(kind === "menu" ? { dishes: [] } : {}), t: 0 });
// somma degli ingredienti di più ricette (stesso nome e unità); q.b. resta tale se nessuna ha una dose
export function sumIngredients(recipes) {
  const m = new Map();
  for (const i of recipes.flatMap((r) => r.ingredients)) {
    const n = i.food.toLowerCase(), k = `${n}|${i.unit}`, c = m.get(k);
    if (i.qty == null) { if (![...m.keys()].some((x) => x.startsWith(`${n}|`))) m.set(`${n}|`, { ...i, note: "" }); continue; }
    m.delete(`${n}|`);
    m.set(k, c ? { ...c, qty: c.qty + i.qty } : { ...i, note: "" });
  }
  return [...m.values()];
}

// ---------------------------------------------------------------- dosi
export const num = (s) => { const n = Number(String(s ?? "").trim().replace(",", ".")); return String(s ?? "").trim() !== "" && Number.isFinite(n) ? n : null; };
export const forPeople = (r) => r.yieldUnit === "persone";
export const basePeople = (r) => forPeople(r) ? r.yield : r.yield / (r.per || 1);
// scelta delle dosi: { mode: "people" | "pieces" | "mult", people, per, pieces, op: "x" | "/", n }
export function factorOf(r, v = {}) {
  let f = 1;
  if (!(r.yield > 0) && v.mode !== "mult") return 1;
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
  if (unit === "g" || unit === "ml") return `${it(qty, qty < 1 ? 2 : qty < 10 ? 1 : 0)} ${unit}`;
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

const firstUp = (s) => s.toLowerCase().replace(/^\p{L}/u, (x) => x.toUpperCase());
const PIECES = /^(uov|tuorl|album|limon|aranc|lime|mel[ae]\b|per[ae]\b|banan)/i;
function cellIngredient(food, v) {
  if (typeof v === "number") return { food, qty: v, unit: PIECES.test(food) ? "pz" : /^(latte|panna|acqua)\b/i.test(food) ? "ml" : "g", note: "" };
  if (/^q\.?\s?b\.?$/i.test(v)) return { food, qty: null, unit: "", note: "" };
  const plus = v.match(/^(\d+(?:[.,]\d+)?)\s*\+\s*q\.?\s?b\.?$/i); // "300 + qb"
  if (plus) return { ...cellIngredient(food, num(plus[1])), note: "più q.b." };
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
    const name = firstUp(head.replace(/\s*\(\d+\)\s*$/, ""));
    const y = at(top, c + 2);
    out.push({ ...blankRecipe(), name, yield: typeof y === "number" && y > 0 ? y : 40, ingredients, baking });
  }
  return out;
}
// Menù: un foglio con soli testi, un piatto per riga; la lista "SALATO" (in qualsiasi foglio) contiene gli ingredienti
// di tutto il menù. I numeri piccoli e interi sono pezzi o confezioni ("Pane 2"), gli altri grammi o ml.
export function menuFromSheets(sheets) {
  const rows = (cells) => [...cells].map(([k, v]) => [...k.split(",").map(Number), v]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const dishes = sheets.map(rows).find((r) => r.length >= 2 && r.every(([, c, v]) => typeof v === "string" && c === r[0][1]))?.map(([, , v]) => ({ name: v.replace(/\s*\+\s*/g, " + ") })) ?? [];
  const ingredients = [];
  for (const cells of sheets) {
    const h = rows(cells).find(([, , v]) => /^salat[oi]$/i.test(String(v).trim())); if (!h) continue;
    for (let r = h[0] + 1, blank = 0; blank < 3; r++) {
      const a = cells.get(`${r},${h[1]}`), b = cells.get(`${r},${h[1] + 1}`);
      if (a == null && b == null) { blank++; continue; }
      blank = 0;
      if (typeof a !== "string" || b == null) continue;
      const i = cellIngredient(a, b);
      ingredients.push(typeof b === "number" && Number.isInteger(b) && b < 10 ? { ...i, unit: "pz" } : i);
    }
  }
  return dishes.length || ingredients.length ? { ...blankRecipe("menu"), name: "Menù", yield: null, dishes, ingredients } : null;
}
// stessa ricetta anche con un altro nome: confronto su ingredienti e dosi
export const signature = (r) => r.ingredients.map((i) => `${i.food.toLowerCase()}|${i.qty == null ? "" : Math.round(i.qty * 100) / 100}|${i.unit}`).sort().join(";");
export async function importXlsx(buf, existing = []) {
  const sheets = await readXlsx(buf), menu = menuFromSheets(sheets);
  const found = [...sheets.flatMap(recipesFromSheet), ...(menu ? [menu] : [])], have = new Set(existing.map(signature));
  const recipes = found.filter((r) => !have.has(signature(r)));
  return { recipes, skipped: found.length - recipes.length };
}
