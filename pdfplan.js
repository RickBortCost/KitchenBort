// Lettura del piano dieta da PDF o immagini interamente sul dispositivo, senza AI:
// 1. pdf.js estrae il testo con le posizioni (righe e celle di tabella); per foto e pagine scansionate
//    Tesseract.js (OCR in WebAssembly, lingua italiana, servito dal sito) riconosce il testo
// 2. regole riconoscono giorni, pasti, opzioni, alimenti, grammature, alternative, equivalenze e indicazioni
// Il risultato ha la stessa struttura usata dal resto dell'app e si può correggere nell'editor del piano.

import { findFood } from "./foods.js";
// ---------------------------------------------------------------- estrazione del testo (browser)
// onProgress({ phase, page, pages, progress }) per mostrare l'avanzamento
export async function extractLines(data, onProgress) {
  const pdfjs = await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true, disableFontFace: true }).promise;
  const lines = [];
  let ocrPages = 0;
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p);
      const tc = await page.getTextContent();
      const items = tc.items.filter((i) => i.str?.trim());
      if (items.length >= 3) {
        lines.push(...groupLines(items.map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 10 })), p));
        continue;
      }
      // pagina senza testo (scansione o foto): la disegno e applico l'OCR
      const vp1 = page.getViewport({ scale: 1 });
      const vp = page.getViewport({ scale: Math.min(4, 2200 / Math.max(vp1.width, vp1.height)) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(vp.width); canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp }).promise;
      lines.push(...await ocrLines(canvas, p, (m) => onProgress?.({ ...m, page: p, pages: doc.numPages })));
      ocrPages++;
    }
  } finally { await doc.destroy(); await ocrDone(); }
  return { lines, ocrPages };
}

// Righe di testo pagina per pagina, senza OCR (ricettari): onProgress(pagina, pagine)
export async function extractPages(data, onProgress, wanted = () => true) {
  const pdfjs = await import("./vendor/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;
  const doc = await pdfjs.getDocument({ data, isEvalSupported: false, useSystemFonts: true, disableFontFace: true }).promise;
  const pages = [];
  try {
    for (let p = 1; p <= doc.numPages; p++) {
      const page = await doc.getPage(p), tc = await page.getTextContent();
      pages.push(groupLines(tc.items.filter((i) => i.str?.trim()).map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: Math.abs(i.transform[3]) || i.height || 10 })), p).map(({ h, cells, text }) => ({ h, cells: cells.map((c) => ({ x: c.x, text: c.text })), text })));
      page.cleanup();
      if (p === Math.min(3, doc.numPages) && !wanted(pages)) return null;
      if (p % 10 === 0) onProgress?.(p, doc.numPages);
    }
  } finally { await doc.destroy(); }
  return pages;
}

// Foto o immagini del piano (una o più pagine)
export async function extractImageLines(files, onProgress) {
  const lines = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const canvas = await imageToCanvas(files[i]);
      lines.push(...await ocrLines(canvas, i + 1, (m) => onProgress?.({ ...m, page: i + 1, pages: files.length })));
    }
  } finally { await ocrDone(); }
  return { lines, ocrPages: files.length };
}

// Immagine → canvas orientato (EXIF), a una risoluzione adatta all'OCR, in scala di grigi
async function imageToCanvas(file) {
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
  catch { throw new Error(`Formato immagine non supportato da questo browser (${file.name}). Usa JPEG o PNG.`); }
  const big = Math.max(bmp.width, bmp.height);
  const scale = big > 3000 ? 3000 / big : big < 2400 ? 2400 / big : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.filter = "grayscale(1) contrast(1.15)";
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  return canvas;
}

let ocrWorker = null, ocrLogger = null;
// parole delle intestazioni (giorni, pasti, attività) da recuperare con il secondo passaggio
const HEAD_WORD = /^(luned[iì]|marted[iì]|mercoled[iì]|gioved[iì]|venerd[iì]|sabato|domenica|prima|di|del|della|colazione|spuntino|pranzo|merenda|cena|dopocena|attivit[aà]|fisica|snack)[.:]*$/i;
const HEAD_THRESHOLD = Number(globalThis.KB_OCR_THRESHOLD ?? 110);
async function ocrWords(image, opts) {
  const { data } = await ocrWorker.recognize(image, {}, { blocks: true, text: false });
  const out = [];
  for (const b of data.blocks ?? []) for (const par of b.paragraphs ?? []) for (const l of par.lines ?? []) {
    const lh = Math.max(8, l.bbox.y1 - l.bbox.y0);
    const words = l.words ?? [];
    words.forEach((w, wi) => out.push({ w, line: l, lh, next: words[wi + 1]?.text ?? "", ...opts }));
  }
  return out;
}
function binarize(canvas, thr) {
  const c = document.createElement("canvas"); c.width = canvas.width; c.height = canvas.height;
  const x = c.getContext("2d"); x.drawImage(canvas, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) { const v = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) < thr ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; }
  x.putImageData(d, 0, 0);
  return c;
}
async function ocrLines(image, page, onProgress) {
  ocrLogger = onProgress;
  if (!ocrWorker) {
    const T = (await import("./vendor/tesseract/tesseract.esm.min.js")).default;
    const base = new URL("./vendor/tesseract/", import.meta.url).href;
    ocrWorker = await T.createWorker("ita", 1 /* OEM LSTM */, {
      workerPath: `${base}worker.min.js`, corePath: base, langPath: `${base}tessdata`, workerBlobURL: false, gzip: true,
      logger: (m) => ocrLogger?.({ phase: m.status, progress: m.progress }),
      errorHandler: () => {},
    });
    await ocrWorker.setParameters({ preserve_interword_spaces: "1", user_defined_dpi: "300" });
  }
  // 1° passaggio (scala di grigi): alimenti e quantità; 2° (bianco e nero): intestazioni su sfondo colorato
  const main = await ocrWords(image, { pass: 1 });
  const items = [];
  const push = (w, l, lh) => items.push({ str: fixOcr(w.text), x: w.bbox.x0, y: -l.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: Math.min(lh, Math.max(8, w.bbox.y1 - w.bbox.y0)) });
  for (const { w, line: l, lh, next } of main) {
    if (!w.text?.trim()) continue;
    // parole poco sicure scartate, salvo le quantità ("100g")
    if (w.confidence < 30 && !(w.confidence >= 10 && /^\d+[.,]?\d*\s*(g|gr|ml|kg|%)?\.?$/i.test(fixOcr(w.text)))) continue;
    // triangolini/elenchi puntati letti come lettere ("PD", "Pb", "»") davanti a un nome che inizia con maiuscola
    if (/^[PDBbpIl|>»›▶)(\]\[]{1,2}$/.test(w.text) && /^[A-ZÀ-Ü]/.test(next)) continue;
    push(w, l, lh);
  }
  if (typeof document !== "undefined" && image.getContext) {
    const box = (w) => w.bbox;
    const overlaps = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    const taken = main.filter(({ w }) => w.text?.trim() && w.confidence >= 30).map(({ w }) => box(w));
    for (const { w, line: l, lh } of await ocrWords(binarize(image, HEAD_THRESHOLD), { pass: 2 })) {
      if (w.confidence < 40 || taken.some((b) => overlaps(b, box(w)))) continue;
      const q = fixOcr(w.text ?? "");
      // quantità non lette nel primo passaggio ("200g")
      if (/^\d{1,4}(g|ml|kg)\.?$/i.test(q) && w.confidence >= 55) { push({ ...w, text: q }, l, lh); continue; }
      const t = w.text?.replace(/^[^a-zà-ü]+|[^a-zà-ü.:]+$/gi, "");
      if (!t || !HEAD_WORD.test(t)) continue;
      push({ ...w, text: t }, l, lh);
    }
  }
  return groupLines(items, page);
}
// Errori tipici dell'OCR nei numeri: "8O g" → "80 g", "l50" → "150"
export function fixOcr(t) {
  // "408" → "40g", "1008" → "100g", "78" → "7g": unità "g" letta come "8" in fondo a una quantità
  const g8 = t.match(/^(\d{1,3})[89]\.?$/);
  if (g8 && t.length >= 2) { const r = Number(g8[1]); if (r > 0 && (r % 5 === 0 || r < 10)) return `${r}g`; }
  const g8g = t.match(/^(\d{2,3})[89]g\.?$/); // "1009g" → "100g"
  if (g8g) { const r = Number(g8g[1]); if (r >= 10 && r % 5 === 0) return `${r}g`; }
  return /\d/.test(t) && /^[0-9OoIl|,.]+(g|gr|ml|kg|cl|dl|l)?\.?$/.test(t) ? t.replace(/[Oo](?=[0-9OoIl|,.]*(g|gr|ml|kg|cl|dl|l)?\.?$)/g, "0").replace(/[Il|](?=.*\d|[0-9])/g, "1") : t;
}
async function ocrDone() { const w = ocrWorker; ocrWorker = null; ocrLogger = null; await w?.terminate().catch(() => {}); }

// Raggruppa i frammenti di testo in righe (stessa altezza) e celle (separate da spazi ampi)
export function groupLines(items, page = 1) {
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const rows = [];
  for (const it of sorted) {
    const r = rows.at(-1);
    if (r && Math.abs(r.y - it.y) <= Math.max(2, Math.min(r.h, it.h) * 0.45)) { r.items.push(it); r.h = Math.max(r.h, it.h); }
    else rows.push({ y: it.y, h: it.h, items: [it] });
  }
  return rows.map((r) => {
    const its = r.items.sort((a, b) => a.x - b.x);
    const cells = [];
    let prevEnd = null;
    for (const it of its) {
      const gap = prevEnd == null ? Infinity : it.x - prevEnd;
      const cell = cells.at(-1);
      const end = it.x + (it.w || it.str.length * r.h * 0.5);
      if (cell && gap < r.h * 1.6) { cell.text += (gap > r.h * 0.12 && !cell.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str; cell.x2 = end; }
      else cells.push({ x: it.x, x2: end, text: it.str });
      prevEnd = end;
    }
    for (const c of cells) c.text = c.text.replace(/\s+/g, " ").trim();
    return { page, y: r.y, h: r.h, items: its, cells: cells.filter((c) => c.text), text: cells.map((c) => c.text).join("  ").replace(/\s+/g, " ").trim() };
  }).filter((l) => l.text);
}

// ---------------------------------------------------------------- vocabolario
const DAY_RE = [[/^luned[iì]/i, 1], [/^marted[iì]/i, 2], [/^mercoled[iì]/i, 3], [/^gioved[iì]/i, 4], [/^venerd[iì]/i, 5], [/^sabato/i, 6], [/^domenica/i, 7]];
export const SLOTS = [
  { key: "pre_colazione", name: "Prima di colazione", time: "07:00" },
  { key: "colazione", name: "Colazione", time: "07:30" },
  { key: "spuntino_mattina", name: "Spuntino mattina", time: "10:30" },
  { key: "pre_pranzo", name: "Prima di pranzo", time: "12:45" },
  { key: "pranzo", name: "Pranzo", time: "13:00" },
  { key: "merenda", name: "Merenda", time: "16:30" },
  { key: "pre_cena", name: "Prima di cena", time: "19:45" },
  { key: "cena", name: "Cena", time: "20:00" },
  { key: "dopocena", name: "Dopocena", time: "22:00" },
];
const SLOT_ORDER = SLOTS.map((s) => s.key);
const MEAL_RE = [
  ["pre_colazione", /^prima\s*(di|della|del)\s*colazione\b|^pre[\s-]?colazione\b|^di\s+colazione\b/i],
  ["pre_pranzo", /^prima\s*(di|del)\s*pranzo\b|^pre[\s-]?pranzo\b|^di\s+pranzo\b/i],
  ["pre_cena", /^prima\s*(di|della)\s*cena\b|^pre[\s-]?cena\b|^di\s+cena\b/i],
  ["dopocena", /^dopo[\s-]?cena\b/i],
  ["colazione", /^(prima\s+)?co[l1t]azione\b/i],
  ["spuntino_mattina", /^(spuntino|snack)\s+(di\s+|del(la)?\s+)?(met[aà]['’\s]*)?mattin[ao]|^(spuntino|snack)\s+mattutino|^met[aà]\s+mattina/i],
  ["merenda", /^merenda\b|^(spuntino|snack)\s+(di\s+|del\s+)?(met[aà]['’\s]*)?pomerig|^(spuntino|snack)\s+pomeridiano|^met[aà]\s+pomeriggio/i],
  ["pranzo", /^pranzo\b/i],
  ["cena", /^cena\b/i],
  ["spuntino", /^(spuntino|snack|spezza[\s-]?fame)\b/i],
];
const BULLET = /^[\s•●◦▪■□\-–—*·>»›▶►▸▹▷➤✓✔]+|^\d{1,2}[.)]\s+(?=\D)/;
const ACT_RE = /^(attivit[aà]\s+fisica|attivit[aà]\s+motoria|allenamento|esercizio\s+fisico|sport)\b[\s.:\-–]*/i;
const OPTION_RE = /^(opzione|alternativa|menu|menù|variante|proposta|scelta)\s*(n[°.]?\s*)?([0-9]+|[a-e]\b|uno|due|tre|quattro)\b[\s:.)-]*/i;
const EQ_RE = /^(tabella\s+(delle\s+)?)?(equivalenz|sostituzion|scambi|alternative\s+alimentari|gruppi\s+(alimentari|di\s+alimenti)|lista\s+(di\s+)?sostituzion)/i;
const RULES_RE = /^(indicazioni|consigli|note|raccomandazion|regole|avvertenz|norme|suggeriment|informazioni|istruzioni)/i;
const TIME_RE = /(?:ore\s*)?\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/;

const QTY = String.raw`(\d+(?:[.,]\d+)?)(?:\s*[-–/]\s*\d+(?:[.,]\d+)?)?`;
const UNIT = String.raw`(kg|gr?|grammi|grammo|mg|ml|cl|dl|lt?|litr[oi]|pz|pezz[io]|n[°r]?\.?|nr\.?|fett[ae]|cucchiain[oi]|cucchiai[o]?|vasett[oi]|bicchier[ei]|tazz[ae]|tazzin[ae]|scatolett[ae]|confezion[ei]|porzion[ei]|manciat[ae]|uov[ao]|frutt[oi])`;
const UNIT_NORM = [
  [/^kg$/, "g", 1000], [/^(g|gr|grammi|grammo)$/, "g", 1], [/^mg$/, "mg", 1], [/^ml$/, "ml", 1], [/^cl$/, "ml", 10], [/^dl$/, "ml", 100],
  [/^(l|lt|litr[oi])$/, "ml", 1000], [/^(pz|pezz[io]|n[°r]?\.?|nr\.?)$/, "pz", 1], [/^fett[ae]$/, "fetta", 1],
  [/^cucchiain[oi]$/, "cucchiaino", 1], [/^cucchiai[o]?$/, "cucchiaio", 1], [/^vasett[oi]$/, "vasetto", 1], [/^bicchier[ei]$/, "bicchiere", 1],
  [/^tazz[ae]$/, "tazza", 1], [/^tazzin[ae]$/, "tazzina", 1], [/^scatolett[ae]$/, "scatoletta", 1], [/^confezion[ei]$/, "confezione", 1],
  [/^porzion[ei]$/, "porzione", 1], [/^manciat[ae]$/, "manciata", 1],
];
const num = (s) => Number(String(s).replace(",", "."));
const QB_RE = /(?<![\wà-ü])(q\.?\s?b\.?|quanto basta|a piacere|a volont[aà]|libera?)(?![\wà-ü])/i;
export const hasQty = (t) => new RegExp(`(^|[^\\d])${QTY}\\s*${UNIT}\\b|^\\s*\\d+\\s+\\D`, "i").test(t);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const dayOf = (t) => { const s = t.replace(BULLET, "").trim(); for (const [re, n] of DAY_RE) if (re.test(s)) return n; const g = s.match(/^(?:giorno\s*(\d)|(\d)\s*°?\s*giorno)\b/i); return g ? Number(g[1] ?? g[2]) : null; };
export function mealOf(t) {
  const s = t.replace(BULLET, "").replace(/^[^a-zà-ü]+/i, "").trim();
  if (/^prima\s*di\b[\s.]*$/i.test(s)) return { key: "pre", rest: "" };
  for (const [k, re] of MEAL_RE) { const m = s.match(re); if (m) return { key: k, rest: s.slice(m[0].length) }; }
  return null;
}

// ---------------------------------------------------------------- alimenti
function normUnit(u) {
  const x = u.toLowerCase().replace(/\.$/, "");
  for (const [re, unit, f] of UNIT_NORM) if (re.test(x)) return [unit, f];
  return [x, 1];
}
function cleanFood(s) {
  return s.replace(BULLET, "").replace(/^(di|d['’]|del|della|dei|delle)\s+/i, "").replace(/[\s:;,.\-–=]+$/, "").replace(/^[\s:;,.\-–=]+/, "").replace(/\s+/g, " ").trim();
}

export function parseItem(seg) {
  let s = seg.replace(BULLET, "").trim();
  if (!s) return null;
  let note = "";
  s = s.replace(/\(([^)]*)\)/g, (m, inner) => {
    if (new RegExp(`^\\s*${QTY}\\s*${UNIT}\\b`, "i").test(inner)) return ` ${inner} `; // "(80 g)" → quantità
    note = note ? `${note}; ${inner.trim()}` : inner.trim(); return " ";
  }).replace(/\s+/g, " ").trim();
  const qb = /(?<![\wà-ü])(q\.?\s?b\.?|quanto basta|a piacere|a volont[aà]|libera?)(?![\wà-ü])/i;
  let food, qty = null, unit = "";
  let m = s.match(new RegExp(`^${QTY}\\s*${UNIT}\\b\\.?\\s*(?:di\\s+|d['’]\\s*)?(.+)$`, "i"));
  if (m && !/^\d/.test(m[3])) { qty = num(m[1]); [unit] = normUnit(m[2]); qty *= normUnit(m[2])[1]; food = m[3]; }
  else if ((m = s.match(new RegExp(`^(.*?\\D)[\\s:=\\-–]*${QTY}\\s*${UNIT}\\b\\.?\\s*(.*)$`, "i")))) {
    food = m[1]; qty = num(m[2]); const [u, f] = normUnit(m[3]); unit = u; qty *= f;
    const tail = cleanFood(m[4]); if (tail) note = note ? `${note}; ${tail}` : tail;
  } else if ((m = s.match(/^(\d+(?:[.,]\d+)?|mezz[oa]|un[oa]?|due|tre)\s+(.+)$/i))) {
    const words = { mezzo: 0.5, mezza: 0.5, un: 1, uno: 1, una: 1, due: 2, tre: 3 };
    qty = words[m[1].toLowerCase()] ?? num(m[1]); unit = "pz"; food = m[2];
  } else if ((m = s.match(new RegExp(`^(.*?)[\\s:=\\-–]*${QTY}\\s*$`)))) {
    food = m[1]; qty = num(m[2]); unit = "g";
  } else food = s;
  if (qb.test(food)) { food = food.replace(qb, " "); if (qty == null) note = note || "a piacere"; }
  food = cleanFood(food);
  if (!food || !/[a-zà-ü]{2}/i.test(food) || food.length < 3 || food.length > 90) return null;
  if (unit === "pz" && /^(uov[ao]|frutt[oi])$/i.test(food)) unit = "pz";
  return { food: cap(food), qty: qty != null && isFinite(qty) ? Math.round(qty * 100) / 100 : null, unit: qty == null ? "" : unit, note, alternatives: [] };
}

// Una riga può contenere più alimenti ("pasta 80 g + zucchine 200 g") e alternative ("oppure", "o", "/")
export function parseItems(text) {
  let s = text.replace(BULLET, "").replace(/^(PD|PB|Pb|pb|Db|DB|BP|bP|DP|P|D|b|I|l|\|)\s+(?=[A-ZÀ-Üa-zà-ü][a-zà-ü])/, "").trim();
  let isAlt = false;
  const altStart = s.match(/^(oppure|in\s+alternativa(\s+a)?|alternativa|o\s+(?=\d)|o\s+(?=[a-zà-ü]))[\s:,]*/i);
  if (altStart) { isAlt = true; s = s.slice(altStart[0].length); }
  const raw = s.split(/\s+\+\s+|\s*;\s*|\s*,\s*(?=[^,]*\d)(?![^()]*\))|\s+e\s+(?=\d)|\s+più\s+(?=\d)/i).filter((x) => x.trim());
  // un pezzo senza quantità si unisce al successivo ("Tonno sott'olio, sgocciolato 100 g")
  const segs = [];
  let carry = "";
  for (const x of raw) { const t = carry ? `${carry}, ${x}` : x; if (!hasQty(t) && !QB_RE.test(t) && raw.indexOf(x) < raw.length - 1) carry = t; else { segs.push(t); carry = ""; } }
  if (carry) segs.push(carry);
  const items = [];
  for (const seg of segs) {
    let alts = seg.split(/\s+oppure\s+|\s+o\s+(?=\d)|\s+o\s+(?=[a-zà-ü][^\d]*\d)|\s+\/\s+(?=[a-zà-ü])/i).map(parseItem).filter(Boolean);
    // "Sgombro o maccarello in scatola 100 g": la prima parte senza quantità fa parte del nome
    if (alts.length > 1 && alts[0].qty == null && alts.some((a) => a.qty != null)) alts = [parseItem(seg)].filter(Boolean);
    if (!alts.length) continue;
    const [main, ...rest] = alts;
    main.alternatives = rest.map(({ food, qty, unit }) => ({ food, qty, unit }));
    items.push(main);
  }
  return { isAlt, items };
}

function parseEquivalence(text, n) {
  let group = `Gruppo ${n}`, body = text.replace(BULLET, "").trim();
  const c = body.match(/^([^:=\d]{3,40}):\s*(.+)$/);
  if (c) { group = cap(c[1].trim()); body = c[2]; }
  const options = body.split(/\s*=\s*|\s+oppure\s+|\s*;\s*|\s*,\s*(?=[^,]*\d)|\s+o\s+(?=\d)/i).map(parseItem).filter((x) => x && x.qty != null).map(({ food, qty, unit }) => ({ food, qty, unit }));
  return options.length >= 2 ? { group, options } : null;
}

// ---------------------------------------------------------------- interpretazione
export function parsePlanLines(lines, fileName = "") {
  const generic = new Map(); // slot → [opzioni (array di item)]
  const byDay = new Map(); // giorno → Map(slot → item[])
  const times = {};
  const equivalences = [], rules = [], unparsed = [];
  let day = null, slot = null, mode = "menu", items = null, lastSlotKey = null, title = "", kcal = null;
  let table = null; // { kind: "days" | "meals", cols: [{x, key}] , labelX }

  const genericOpts = (k) => { if (!generic.has(k)) generic.set(k, []); return generic.get(k); };
  const target = (k, newOption = false) => {
    if (day) {
      if (!byDay.has(day)) byDay.set(day, new Map());
      const m = byDay.get(day); if (!m.has(k)) m.set(k, []);
      return m.get(k);
    }
    const opts = genericOpts(k);
    if (newOption || !opts.length) opts.push([]);
    return opts.at(-1);
  };
  const resolveSpuntino = (k) => {
    const li = lastSlotKey ? SLOT_ORDER.indexOf(lastSlotKey) : -1;
    if (k === "pre") return li < 0 ? "pre_colazione" : li < SLOT_ORDER.indexOf("pranzo") ? "pre_pranzo" : "pre_cena";
    return k !== "spuntino" ? k : (li < SLOT_ORDER.indexOf("pranzo") ? "spuntino_mattina" : "merenda");
  };
  const addItems = (list, text, raw) => {
    const r = parseItems(text);
    if (!r.items.length) return false;
    const prev = list.at(-1);
    if (r.isAlt && prev) prev.alternatives.push(...r.items.flatMap((i) => [{ food: i.food, qty: i.qty, unit: i.unit }, ...i.alternatives]));
    else list.push(...r.items);
    void raw;
    return true;
  };
  const openSlot = (k, time) => {
    k = resolveSpuntino(k);
    // senza giorni, lo stesso pasto ripetuto è un'altra opzione
    const repeat = !day && generic.has(k);
    items = target(k, repeat);
    slot = k; lastSlotKey = k;
    if (time && !times[k]) times[k] = time;
  };

  // ---- tabelle: colonne ricavate dai centri delle intestazioni; ogni frammento di testo va nella colonna in cui cade
  const activities = {};
  function makeTable(kind, heads) {
    let cols = heads.map((c) => ({ key: c.key, c: (c.x + c.x2) / 2 })).sort((a, b) => a.c - b.c);
    // giorni non letti nell'intestazione (es. Mercoledì): colonne ricostruite dalla spaziatura delle altre
    if (kind === "days" && cols.length >= 3 && cols.every((c, i) => !i || c.key > cols[i - 1].key)) {
      const n = cols.length, mk = cols.reduce((a, c) => a + c.key, 0) / n, mc = cols.reduce((a, c) => a + c.c, 0) / n;
      const b = cols.reduce((a, c) => a + (c.key - mk) * (c.c - mc), 0) / cols.reduce((a, c) => a + (c.key - mk) ** 2, 0);
      const lo = cols[0].key, hi = cols.at(-1).key;
      if (b > 0 && hi - lo + 1 > n) cols = Array.from({ length: hi - lo + 1 }, (_, i) => cols.find((c) => c.key === lo + i) ?? { key: lo + i, c: mc + b * (lo + i - mk) });
    }
    const w = cols.length > 1 ? (cols.at(-1).c - cols[0].c) / (cols.length - 1) : 200;
    const bounds = cols.map((c, i) => i ? (cols[i - 1].c + c.c) / 2 : c.c - w / 2);
    return { kind, cols, bounds, w, colSlot: {}, slot: null, day: null, pending: {} };
  }
  function splitRow(L) {
    const label = [], body = new Map();
    for (const it of L.items ?? []) {
      const cx = it.x + (it.w || it.str.length * (L.h || 10) * 0.5) / 2;
      let i = -1;
      for (let k = 0; k < table.bounds.length; k++) if (cx >= table.bounds[k]) i = k;
      const arr = i < 0 ? label : (body.get(i) ?? body.set(i, []).get(i));
      arr.push(it);
    }
    const join = (its) => { let t = "", end = null; for (const it of its.sort((a, b) => a.x - b.x)) { const gap = end == null ? 0 : it.x - end; t += (t && gap > (it.h || 10) * 0.12 && !t.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str; end = it.x + (it.w || 0); } return t.replace(/\s+/g, " ").trim(); };
    return { label: join(label), cols: [...body].map(([i, its]) => [i, join(its)]).filter(([, t]) => t) };
  }
  const listFor = (d, k) => { if (!byDay.has(d)) byDay.set(d, new Map()); const m = byDay.get(d); if (!m.has(k)) m.set(k, []); return m.get(k); };
  const JOINS = /(\b(di|del|della|dei|delle|e|o|con|in|al|alla|allo|ai|alle|da|su|per)|[,(/\-])\s*$/i;
  function flushCol(i) {
    const p = table?.pending[i]; if (!p) return;
    table.pending[i] = null;
    addItems(listFor(p.d, p.k), p.t);
  }
  function flushTable() { if (table) for (const i of Object.keys(table.pending)) flushCol(i); }
  function cellItem(i, d, k, t) {
    if (k === "attivita") { activities[d] = activities[d] ? `${activities[d]} ${t}` : t.replace(BULLET, ""); return; }
    const p = table.pending[i];
    if (p && p.d === d && p.k === k) {
      // riga che continua quella sopra nella stessa cella (nome lungo andato a capo)
      // si unisce se la riga sotto inizia con quantità, parentesi o minuscola, se quella sopra finisce con "di", "in", ","…
      // o se la riga sotto, da sola, non è il nome di un alimento conosciuto ("Integrali 30g", "In Scatola 100g")
      const nt = t.replace(BULLET, "");
      const alone = parseItem(nt);
      if (/^\s*[\d(]/.test(nt) || JOINS.test(p.t) || /^[a-zà-ü]/.test(nt) || !alone || !findFood(alone.food)) t = `${p.t} ${nt}`;
      else flushCol(i);
      table.pending[i] = null;
    } else if (p) flushCol(i);
    if (!hasQty(t) && !QB_RE.test(t)) { table.pending[i] = { d, k, t }; return; }
    addItems(listFor(d, k), t);
  }
  function tableRow(L) {
    const { label, cols } = splitRow(L);
    if (!label && !cols.length) return false;
    if (label) {
      if (table.kind === "days") {
        const m = mealOf(label), a = ACT_RE.test(label);
        if (m || a) { flushTable(); table.slot = a ? "attivita" : resolveSpuntino(m.key); table.colSlot = {}; lastSlotKey = table.slot; const t = label.match(TIME_RE); if (m && t && !times[table.slot]) times[table.slot] = `${t[1].padStart(2, "0")}:${t[2]}`; }
      } else { const d = dayOf(label); if (d) { flushTable(); table.day = d; } }
    }
    // riga di intestazioni dentro le colonne ("Colazione" in ogni giorno, "Attività fisica")
    const heads = cols.map(([i, t]) => [i, ACT_RE.test(t) && t.replace(ACT_RE, "").length < 3 ? "attivita" : (() => { const m = mealOf(t); return m && m.rest.replace(/[.\s:]/g, "").length < 3 ? m.key : null; })()]);
    const nHeads = heads.filter(([, k]) => k).length;
    if (table.kind === "days" && nHeads && nHeads >= Math.max(1, cols.length / 2)) {
      const resolved = [];
      for (const [i, k] of heads) if (k) {
        flushCol(i);
        const prev = table.colSlot[i], pi = prev ? SLOT_ORDER.indexOf(prev) : -1;
        table.colSlot[i] = k === "attivita" ? k : k === "spuntino" ? (pi < SLOT_ORDER.indexOf("pranzo") ? "spuntino_mattina" : "merenda")
          : k === "pre" ? (pi < 0 ? "pre_colazione" : pi < SLOT_ORDER.indexOf("pranzo") ? "pre_pranzo" : "pre_cena") : k;
        resolved.push(table.colSlot[i]);
      }
      // la tabella è allineata: le colonne senza intestazione in questa riga passano allo stesso pasto
      const count = {}; for (const k of resolved) count[k] = (count[k] ?? 0) + 1;
      const dom = Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0];
      const di = dom === "attivita" ? 99 : SLOT_ORDER.indexOf(dom);
      if (dom && count[dom] >= 2) for (let i = 0; i < table.cols.length; i++) {
        if (heads.some(([j, k]) => j === i && k)) continue;
        const cur = table.colSlot[i], ci = cur === "attivita" ? 99 : cur ? SLOT_ORDER.indexOf(cur) : -1;
        if (ci < di) { flushCol(i); table.colSlot[i] = dom; }
      }
      return true;
    }
    let used = !!label;
    for (const [i, t] of cols) {
      const d = table.kind === "days" ? table.cols[i].key : table.day;
      const k = table.kind === "days" ? (table.colSlot[i] ?? table.slot) : table.cols[i].key;
      if (!d || !k) continue;
      cellItem(i, d, k, t);
      used = true;
    }
    return used;
  }

  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
    const text = L.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (kcal == null) { const k = text.match(/(\d{3,4}(?:[.,]\d)?)\s*(kcal|calorie|cal)\b/i); if (k) kcal = Math.round(num(k[1])); }

    // intestazione di tabella: almeno 3 celle con nomi di giorno (o di pasto)
    // giorni cercati parola per parola: l'OCR può unire due intestazioni vicine in una cella ("Lunedì Martedì")
    const words = (L.items ?? []).map((w) => ({ x: w.x, x2: w.x + (w.w || 0), t: w.str.replace(/^[^a-zà-ü]+|[^a-zà-ü]+$/gi, "") })).filter((w) => w.t);
    const dayWords = words.map((w) => ({ ...w, key: /^(luned|marted|mercoled|gioved|venerd|sabato|domenica)/i.test(w.t) ? dayOf(w.t) : null })).filter((w) => w.key);
    const dayCells = dayWords.length >= 3 && words.length - dayWords.length <= 2 ? dayWords
      : L.cells.map((c) => ({ x: c.x, x2: c.x2 ?? c.x, key: dayOf(c.text), short: c.text.replace(BULLET, "").length < 25 })).filter((c) => c.key && c.short);
    const mealCells = L.cells.map((c) => ({ x: c.x, x2: c.x2 ?? c.x, key: mealOf(c.text)?.key })).filter((c) => c.key);
    if (dayCells.length >= 3 && (dayCells === dayWords || dayCells.length >= L.cells.length - 1)) {
      flushTable(); table = makeTable("days", dayCells); mode = "menu"; slot = null; continue;
    }
    if (mealCells.length >= 3 && mealCells.length >= L.cells.length - 1 && !(table?.kind === "days")) {
      flushTable(); table = makeTable("meals", mealCells.map((c) => ({ ...c, key: resolveSpuntinoTable(c.key, mealCells) }))); mode = "menu"; continue;
    }
    if (!table && mealCells.length >= 3 && mealCells.length >= L.cells.length - 1 && new Set(mealCells.map((c) => c.key)).size === 1) {
      table = makeTable("days", mealCells.slice(0, 7).map((c, i) => ({ ...c, key: i + 1 })));
    }
    if (table) {
      if (EQ_RE.test(text) || RULES_RE.test(text)) { flushTable(); table = null; }
      else if (tableRow(L)) continue;
    }

    const d = dayOf(text);
    if (d && text.replace(BULLET, "").length < 40) {
      day = d; slot = null; items = null; mode = "menu"; lastSlotKey = null;
      const rest = text.replace(BULLET, "").replace(/^\S+\s*[:\-–]?\s*/, "");
      const m = rest && mealOf(rest); if (m) { openSlot(m.key); addItems(items, m.rest); }
      continue;
    }
    if (ACT_RE.test(text) && text.length < 80) {
      const rest = text.replace(ACT_RE, "").trim();
      if (rest && day) activities[day] = rest;
      mode = rest ? mode : "act"; slot = null; items = null;
      continue;
    }
    if (mode === "act" && day && !mealOf(text) && !dayOf(text)) { activities[day] = activities[day] ? `${activities[day]} ${text}` : text; continue; }
    const meal = mealOf(text);
    if (meal && (meal.rest.length < 3 || /^[\s(]*(ore|h\.?|\d{1,2}[:.]\d{2})|^\s*[:\-–(]/i.test(meal.rest) || parseItems(meal.rest).items.some((i) => i.qty != null))) {
      const t = text.match(TIME_RE);
      mode = "menu";
      openSlot(meal.key, t ? `${t[1].padStart(2, "0")}:${t[2]}` : null);
      const rest = meal.rest.replace(/^[\s(]*(ore|h\.?)?\s*\d{1,2}[:.]\d{2}\)?/i, "").replace(/^[\s:\-–)]+/, "");
      if (rest) addItems(items, rest);
      continue;
    }
    if (EQ_RE.test(text)) { mode = "eq"; slot = null; items = null; continue; }
    if (RULES_RE.test(text) && text.length < 60) { mode = "rules"; slot = null; items = null; continue; }
    const opt = text.match(OPTION_RE);
    if (opt && slot && mode === "menu") {
      if (!day) { genericOpts(slot).push([]); items = genericOpts(slot).at(-1); }
      const rest = text.slice(opt[0].length); if (rest) addItems(items, rest);
      continue;
    }
    if (mode === "eq") { const e = parseEquivalence(text, equivalences.length + 1); if (e) equivalences.push(e); else if (text.length > 3) rules.push(text); continue; }
    if (mode === "rules") { rules.push(text.replace(BULLET, "")); continue; }
    if (items && addItems(items, text)) continue;
    // continuazione di una nota dell'alimento precedente ("a crudo", "cotto al vapore")
    if (items?.length && /^[a-zà-ü(]/.test(text) && text.length < 60) { const p = items.at(-1); p.note = p.note ? `${p.note} ${text}` : text; continue; }
    if (text.length < 90 && /\b(piano|schema|dieta|alimentare|menu|menù|programma)\b/i.test(text) && !/^(piano|schema|dieta|programma)\b/i.test(title)) { if (title) unparsed.push(title); title = text.replace(/\s*\d{1,2}[/.]\d{1,2}[/.]\d{2,4}\s*/, " ").trim(); continue; }
    if (!title && text.length < 90 && !/\d{2}[/.]\d{2}[/.]\d{2,4}/.test(text)) { title = text; continue; }
    unparsed.push(text);
  }

  flushTable();
  // slot presenti, nell'ordine standard
  const used = new Set([...generic.keys(), ...[...byDay.values()].flatMap((m) => [...m.keys()])]);
  const slots = SLOTS.filter((s) => used.has(s.key)).map((s) => ({ ...s, time: times[s.key] ?? s.time }));
  const days = [];
  for (let wd = 1; wd <= 7; wd++) {
    const meals = [];
    for (const s of slots) {
      const own = byDay.get(wd)?.get(s.key);
      const opts = (generic.get(s.key) ?? []).filter((o) => o.length);
      const list = own?.length ? own : opts.length ? opts[(wd - 1) % opts.length] : null;
      if (list?.length) meals.push({ slot: s.key, note: !own?.length && opts.length > 1 ? `Opzione ${((wd - 1) % opts.length) + 1} di ${opts.length}` : "", items: structuredClone(list) });
    }
    days.push({ weekday: wd, meals });
  }
  const nItems = days.reduce((a, d) => a + d.meals.reduce((b, m) => b + m.items.length, 0), 0);
  // quantità non lette (OCR): segnalate, con il valore dello stesso alimento negli altri giorni come promemoria
  const norm = (f) => f.toLowerCase().replace(/[^a-zà-ü]+/g, " ").trim();
  let missingQty = 0;
  for (const d of days) for (const m of d.meals) for (const it of m.items) {
    if (it.qty != null || /piacere|q\.?b|volont/i.test(it.note)) continue;
    const same = days.flatMap((x) => x.meals.filter((y) => y.slot === m.slot).flatMap((y) => y.items)).filter((y) => y.qty != null && norm(y.food) === norm(it.food));
    if (!same.length) continue;
    const vals = [...new Set(same.map((y) => `${y.qty} ${y.unit}`))].join(" o ");
    it.note = `quantità non letta: controlla (negli altri giorni ${vals})${it.note ? `; ${it.note}` : ""}`;
    missingQty++;
  }
  return {
    title: title || fileName.replace(/\.pdf$/i, "") || "Piano dieta",
    summary: byDay.size ? `Piano con menu per giorno della settimana (${byDay.size} giorni nel documento).` : slots.length ? "Piano con lo stesso schema ogni giorno; le opzioni alternative sono distribuite sulla settimana." : "",
    kcal, slots, days, equivalences, rules, unparsed, activities,
    stats: { days: byDay.size, slots: slots.length, items: nItems, missingQty },
  };
}
function resolveSpuntinoTable(k, cells) {
  if (k !== "spuntino") return k;
  const pr = cells.find((c) => c.key === "pranzo");
  return pr && cells.find((c) => c.key === "spuntino")?.x < pr.x ? "spuntino_mattina" : "merenda";
}

// Piano vuoto da compilare a mano
export function emptyPlan() {
  const slots = SLOTS.filter((s) => ["colazione", "spuntino_mattina", "pranzo", "merenda", "cena"].includes(s.key));
  return { title: "Il mio piano", summary: "", kcal: null, slots, days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, meals: slots.map((s) => ({ slot: s.key, note: "", items: [] })) })), equivalences: [], rules: [], unparsed: [], stats: { days: 0, slots: slots.length, items: 0 } };
}

// Testo (righe) → righe per i test e per incollare un testo
export const textToLines = (text) => text.split(/\r?\n/).map((t) => {
  const cells = t.split(/\s{3,}|\t+/).map((c, i) => ({ x: i * 200, x2: i * 200 + c.trim().length * 5, text: c.trim() })).filter((c) => c.text);
  return { page: 1, y: 0, h: 10, text: t.trim(), cells, items: cells.map((c) => ({ str: c.text, x: c.x, w: c.x2 - c.x, h: 10 })) };
}).filter((l) => l.text);
