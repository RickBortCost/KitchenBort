// Lettura del piano dieta da PDF o immagini interamente sul dispositivo, senza AI:
// 1. pdf.js estrae il testo con le posizioni (righe e celle di tabella); per foto e pagine scansionate
//    Tesseract.js (OCR in WebAssembly, lingua italiana, servito dal sito) riconosce il testo
// 2. regole riconoscono giorni, pasti, opzioni, alimenti, grammature, alternative, equivalenze e indicazioni
// Il risultato ha la stessa struttura usata dal resto dell'app e si può correggere nell'editor del piano.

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
  const scale = big > 2600 ? 2600 / big : big < 1400 ? 1400 / big : 1;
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
  const { data } = await ocrWorker.recognize(image, {}, { blocks: true, text: false });
  const items = [];
  for (const b of data.blocks ?? []) for (const par of b.paragraphs ?? []) for (const l of par.lines ?? []) {
    const lh = Math.max(8, l.bbox.y1 - l.bbox.y0);
    for (const w of l.words ?? []) {
      if (!w.text?.trim() || w.confidence < 30) continue;
      items.push({ str: fixOcr(w.text), x: w.bbox.x0, y: -l.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: Math.min(lh, Math.max(8, w.bbox.y1 - w.bbox.y0)) });
    }
  }
  return groupLines(items, page);
}
// Errori tipici dell'OCR nei numeri: "8O g" → "80 g", "l50" → "150"
export function fixOcr(t) {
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
      if (cell && gap < r.h * 1.6) cell.text += (gap > r.h * 0.12 && !cell.text.endsWith(" ") && !it.str.startsWith(" ") ? " " : "") + it.str;
      else cells.push({ x: it.x, text: it.str });
      prevEnd = it.x + (it.w || it.str.length * r.h * 0.5);
    }
    for (const c of cells) c.text = c.text.replace(/\s+/g, " ").trim();
    return { page, y: r.y, cells: cells.filter((c) => c.text), text: cells.map((c) => c.text).join("  ").replace(/\s+/g, " ").trim() };
  }).filter((l) => l.text);
}

// ---------------------------------------------------------------- vocabolario
const DAY_RE = [[/^luned[iì]/i, 1], [/^marted[iì]/i, 2], [/^mercoled[iì]/i, 3], [/^gioved[iì]/i, 4], [/^venerd[iì]/i, 5], [/^sabato/i, 6], [/^domenica/i, 7]];
export const SLOTS = [
  { key: "colazione", name: "Colazione", time: "07:30" },
  { key: "spuntino_mattina", name: "Spuntino mattina", time: "10:30" },
  { key: "pranzo", name: "Pranzo", time: "13:00" },
  { key: "merenda", name: "Merenda", time: "16:30" },
  { key: "cena", name: "Cena", time: "20:00" },
  { key: "dopocena", name: "Dopocena", time: "22:00" },
];
const SLOT_ORDER = SLOTS.map((s) => s.key);
const MEAL_RE = [
  ["dopocena", /^dopo[\s-]?cena\b/i],
  ["colazione", /^(prima\s+)?colazione\b/i],
  ["spuntino_mattina", /^(spuntino|snack)\s+(di\s+|del(la)?\s+)?(met[aà]['’\s]*)?mattin[ao]|^(spuntino|snack)\s+mattutino|^met[aà]\s+mattina/i],
  ["merenda", /^merenda\b|^(spuntino|snack)\s+(di\s+|del\s+)?(met[aà]['’\s]*)?pomerig|^(spuntino|snack)\s+pomeridiano|^met[aà]\s+pomeriggio/i],
  ["pranzo", /^pranzo\b/i],
  ["cena", /^cena\b/i],
  ["spuntino", /^(spuntino|snack|spezza[\s-]?fame)\b/i],
];
const BULLET = /^[\s•●◦▪■□\-–—*·>]+|^\d{1,2}[.)]\s+(?=\D)/;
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
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export const dayOf = (t) => { const s = t.replace(BULLET, "").trim(); for (const [re, n] of DAY_RE) if (re.test(s)) return n; const g = s.match(/^(?:giorno\s*(\d)|(\d)\s*°?\s*giorno)\b/i); return g ? Number(g[1] ?? g[2]) : null; };
export function mealOf(t) {
  const s = t.replace(BULLET, "").trim();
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
  if (!food || !/[a-zà-ü]/i.test(food) || food.length > 90) return null;
  if (unit === "pz" && /^(uov[ao]|frutt[oi])$/i.test(food)) unit = "pz";
  return { food: cap(food), qty: qty != null && isFinite(qty) ? Math.round(qty * 100) / 100 : null, unit: qty == null ? "" : unit, note, alternatives: [] };
}

// Una riga può contenere più alimenti ("pasta 80 g + zucchine 200 g") e alternative ("oppure", "o", "/")
export function parseItems(text) {
  let s = text.replace(BULLET, "").trim();
  let isAlt = false;
  const altStart = s.match(/^(oppure|in\s+alternativa(\s+a)?|alternativa|o\s+(?=\d)|o\s+(?=[a-zà-ü]))[\s:,]*/i);
  if (altStart) { isAlt = true; s = s.slice(altStart[0].length); }
  const segs = s.split(/\s+\+\s+|\s*;\s*|\s*,\s*(?=[^,]*\d)(?![^()]*\))|\s+e\s+(?=\d)|\s+più\s+(?=\d)/i).filter((x) => x.trim());
  const items = [];
  for (const seg of segs) {
    const alts = seg.split(/\s+oppure\s+|\s+o\s+(?=\d)|\s+o\s+(?=[a-zà-ü][^\d]*\d)|\s*\/\s*(?=[a-zà-ü])/i).map(parseItem).filter(Boolean);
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
  const resolveSpuntino = (k) => k !== "spuntino" ? k : (!lastSlotKey || SLOT_ORDER.indexOf(lastSlotKey) < SLOT_ORDER.indexOf("pranzo") ? "spuntino_mattina" : "merenda");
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

  for (let li = 0; li < lines.length; li++) {
    const L = lines[li];
    const text = L.text.replace(/\s+/g, " ").trim();
    if (!text) continue;
    if (kcal == null) { const k = text.match(/(\d{3,4}(?:[.,]\d)?)\s*(kcal|calorie|cal)\b/i); if (k) kcal = Math.round(num(k[1])); }

    // intestazione di tabella: almeno 3 celle con nomi di giorno (o di pasto)
    const dayCells = L.cells.map((c) => ({ x: c.x, key: dayOf(c.text) })).filter((c) => c.key);
    const mealCells = L.cells.map((c) => ({ x: c.x, key: mealOf(c.text)?.key })).filter((c) => c.key);
    if (dayCells.length >= 3 && dayCells.length >= L.cells.length - 1) {
      table = { kind: "days", cols: dayCells, labelX: Math.min(...dayCells.map((c) => c.x)) }; mode = "menu"; slot = null; continue;
    }
    if (mealCells.length >= 3 && mealCells.length >= L.cells.length - 1) {
      table = { kind: "meals", cols: mealCells.map((c) => ({ ...c, key: resolveSpuntinoTable(c.key, mealCells) })), labelX: Math.min(...mealCells.map((c) => c.x)) }; mode = "menu"; continue;
    }
    if (table) {
      const colOf = (x) => table.cols.reduce((best, c) => Math.abs(c.x - x) < Math.abs(best.x - x) ? c : best);
      const width = (table.cols.at(-1).x - table.cols[0].x) / Math.max(1, table.cols.length - 1);
      const label = L.cells.filter((c) => c.x < table.labelX - width * 0.5);
      const body = L.cells.filter((c) => c.x >= table.labelX - width * 0.5);
      if (EQ_RE.test(text) || RULES_RE.test(text)) table = null;
      else if (body.length || label.length) {
        if (label.length) {
          const lt = label.map((c) => c.text).join(" ");
          if (table.kind === "days") { const m = mealOf(lt); if (m) { slot = resolveSpuntino(m.key); lastSlotKey = slot; const t = lt.match(TIME_RE); if (t && !times[slot]) times[slot] = `${t[1].padStart(2, "0")}:${t[2]}`; } }
          else { const d = dayOf(lt); if (d) day = d; }
        }
        let used = false;
        for (const c of body) {
          const col = colOf(c.x);
          const d = table.kind === "days" ? col.key : day;
          const k = table.kind === "days" ? slot : col.key;
          if (!d || !k) continue;
          if (!byDay.has(d)) byDay.set(d, new Map());
          const m = byDay.get(d); if (!m.has(k)) m.set(k, []);
          used = addItems(m.get(k), c.text) || used;
        }
        if (used || label.length) continue;
      }
    }

    const d = dayOf(text);
    if (d && text.replace(BULLET, "").length < 40) {
      day = d; slot = null; items = null; mode = "menu"; lastSlotKey = null;
      const rest = text.replace(BULLET, "").replace(/^\S+\s*[:\-–]?\s*/, "");
      const m = rest && mealOf(rest); if (m) { openSlot(m.key); addItems(items, m.rest); }
      continue;
    }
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
    if (!title && text.length < 90 && !/\d{2}[/.]\d{2}[/.]\d{2,4}/.test(text)) { title = text; continue; }
    unparsed.push(text);
  }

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
  return {
    title: title || fileName.replace(/\.pdf$/i, "") || "Piano dieta",
    summary: byDay.size ? `Piano con menu per giorno della settimana (${byDay.size} giorni nel documento).` : slots.length ? "Piano con lo stesso schema ogni giorno; le opzioni alternative sono distribuite sulla settimana." : "",
    kcal, slots, days, equivalences, rules, unparsed,
    stats: { days: byDay.size, slots: slots.length, items: nItems },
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
export const textToLines = (text) => text.split(/\r?\n/).map((t) => ({ page: 1, y: 0, text: t.trim(), cells: t.split(/\s{3,}|\t+/).map((c, i) => ({ x: i * 100, text: c.trim() })).filter((c) => c.text) })).filter((l) => l.text);
