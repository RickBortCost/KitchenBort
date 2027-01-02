// Ricettari in PDF o Markdown letti sul dispositivo: formato di "Gelato Project" (cucina.li).
// Le ricette restano tra i dati dell'utente: il contenuto del libro non fa parte dell'app.
// Pagine: array di righe { h, cells: [{ x, text }], text } prodotte da pdfplan.js (h = altezza del carattere).
import { parseLine } from "./sweets.js";

const num = (s) => Number(s.replace(/[’'\s]/g, ""));
const NUM = String.raw`\d{1,3}(?:[’']\d{3})*\.\d{1,2}`;
const slug = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const low = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const up = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const SECTION = /^(ingredienti|preparazione|procedimento|ricetta|descrizione|nota)/i;
const VERB = /^(\p{L}+(are|ere|ire|rre|arli|arle)|far|trovi|aggiungi|ci sono|se preferisci|per (il|la|i|le) .*trovi)\b/iu; // passaggio, non ingrediente
const BULLET = /^[•▪‣-]\s/;
const NOT_RECIPES = /^(introduzione|attrezzatura|on the road|open lab|storie di gelato)/i;
export const isCookbook = (pages) => pages.slice(0, 3).some((p) => p.some((l) => /Gelato Project/i.test(l.text)));

export function parseCookbook(pages) {
  const ver = pages.flat().find((l) => /^Gelato Project v[\d.]+/i.test(l.text))?.text.match(/v[\d.]+/)?.[0] ?? "";
  const out = [];
  let cur = null, chapter = "", person = "";
  const close = () => {
    // ricette di solo assemblaggio: niente dosi, ma rimandano ad altre ricette del libro
    if (cur && !NOT_RECIPES.test(cur.cat) && (cur.ingredients.length || cur.steps.some((s) => /trovi .*ricetta/i.test(s)))) { finish(cur); out.push(cur); person = ""; } else if (cur && /autore/i.test(cur.cat)) person = cur.name; // pagina di presentazione dell'autore
    cur = null;
  };
  function finish(r) {
    const { text, head } = r.tmp;
    if (head) text.push(head);
    r.notes = text.join(" ").replace(/\s+/g, " ").trim();
    if (person) r.author = person;
    delete r.tmp;
  }
  pages.forEach((page, pi) => {
    const lines = page.filter((l) => !/^Gelato Project v[\d.]+\s.*cucina\.li$/i.test(l.text));
    if (!lines.length) return;
    let start = 0;
    if (lines[0].h < 18 && lines[0].text.length < 60) { if (lines[0].text !== chapter) { close(); chapter = lines[0].text; } start = 1; }
    const byAuthor = /autore/i.test(chapter), title = (t) => t.replace(/\s*\[(new|update)\]\s*/gi, " ").trim();
    const begin = (t) => { close(); cur = { name: title(t), cat: byAuthor ? chapter : chapter.replace(/^Ricette\s+/i, ""), page: pi + 1, ingredients: [], steps: [], tmp: { mode: "text", text: [], head: "" } }; };
    let table = null;
    for (let k = start; k < lines.length; k++) {
      const l = lines[k], t = l.text.trim(), x = l.cells[0]?.x ?? 0;
      if (l.h >= 28) {
        if (lines[k - 1]?.h >= 28 && k - 1 >= start && cur && !cur.ingredients.length) cur.name = title(`${cur.name} ${t}`);
        else begin(t);
        continue;
      }
      // "Ricette d'Autore": la pagina prima presenta l'autore, il titolo della ricetta è in cima alla sua
      if (byAuthor && l.h >= 18 && k - start < 2 && !SECTION.test(t)) { if (k === start) begin(t); else cur.name += ` ${t}`; continue; }
      if (!cur) continue;
      const T = cur.tmp;
      if (l.h >= 18 || /^(Procedimento|Preparazione)$/.test(t)) { // sezione
        table = null;
        if (T.head) { T.text.push(T.head); T.head = ""; }
        T.mode = /^ingredienti/i.test(t) ? "ing" : /^(preparazione|procedimento|metodo|esecuzione)/i.test(t) ? "steps" : "text";
        T.group = "";
        if (T.mode === "text" && !/^(ricetta|descrizione)/i.test(t)) T.head = `${t}:`;
        else if (T.mode !== "text" && /\s(per|del|della)\s/i.test(t)) T.group = t.replace(/^\S+\s+/, "");
        continue;
      }
      // tabella dei pesi
      const w = t.match(/^Ingredienti\s+(\d.*)$/);
      if (w && /\bg\b/.test(w[1])) {
        const cols = [...w[1].matchAll(/([\d’'.]+)\s*g\b/g)].map((m) => num(m[1]));
        table = { n: cols.length, i: Math.max(cols.lastIndexOf(1000), 0), weight: cols[Math.max(cols.lastIndexOf(1000), 0)] };
        cur.weight = table.weight;
        continue;
      }
      if (/^(Tipo di preparazione|POD|PAC|Temperatura di servizio|Calorie|Peso Miscela)\b/.test(t) && !table && T.mode === "text") {
        cur.type ??= t.match(/^Tipo di preparazione:?\s*(.*?)(?:\s+Zuccheri\b.*)?$/)?.[1];
        cur.serve ??= t.match(/^Temperatura di servizio\s*([-–]?\s?\d+)\s*°/)?.[1]?.replace(/\s/g, "").replace("–", "-");
        cur.kcal ??= Number(t.match(/^Calorie\s*(\d+)/)?.[1]) || undefined;
        continue;
      }
      if (table) {
        const m = t.match(new RegExp(String.raw`^(.*?)\s+((?:${NUM}\s*){${table.n}})$`));
        if (m) {
          const q = num(m[2].trim().split(/\s+/)[table.i]);
          cur.ingredients.push({ food: up(`${table.pre ? `${table.pre} ` : ""}${m[1]}`.replace(/\s*\*+/g, "").trim()), qty: q, unit: "g", note: "" });
          table.pre = "";
          continue;
        }
        // nome su due righe, con i numeri in mezzo
        if (table.pre && new RegExp(String.raw`^(?:${NUM}\s*){${table.n}}$`).test(t)) { cur.ingredients.push({ food: up(table.pre), qty: num(t.split(/\s+/)[table.i]), unit: "g", note: "" }); table.pre = ""; table.split = true; continue; }
        if (table.split && x >= 36 && x < 44 && !/^•/.test(t) && !/\d\.\d/.test(t)) { cur.ingredients.at(-1).food += ` ${t}`; table.split = false; continue; }
        if (x >= 36 && x < 44 && t.length < 45 && !/^•/.test(t)) { // nome su due righe
          const last = cur.ingredients.at(-1);
          if (last && /^[a-z(]/.test(t)) last.food += ` ${t}`; else table.pre = t;
          continue;
        }
        table = null;
      }
      if (/^totale\b/i.test(t)) continue;
      const bullet = BULLET.test(t) || (x > 50 && /^o\s/.test(t)), body = t.replace(/^[•o▪‣-]\s+/, "");
      const nextBullet = BULLET.test(lines[k + 1]?.text ?? "");
      // fuori dalle sezioni: "Per la variegatura • 100 g di …"
      if (T.mode === "text" && !cur.steps.length && !bullet && nextBullet && t.length < 60 && !/[.,;]$/.test(t)) { T.group = t.replace(/:$/, ""); T.mode = VERB.test(lines[k + 1].text.slice(2)) ? "steps" : "ing"; T.last = false; continue; }
      if (T.mode === "text" && !cur.steps.length && bullet) T.mode = VERB.test(body) ? "steps" : "ing";
      if (T.mode === "text") { T.text.push(T.head ? `${T.head} ${t}` : t); T.head = ""; continue; }
      const list = T.mode === "ing" ? (T.items ??= []) : cur.steps;
      if (bullet) { list.push(T.mode === "ing" ? { t: body, g: T.group } : T.group ? `${T.group}: ${low(body)}` : body); if (T.mode === "steps") T.group = ""; T.last = true; continue; }
      if (x > 50 && T.last && list.length) { if (T.mode === "ing") list.at(-1).t += ` ${t}`; else list[list.length - 1] += ` ${t}`; continue; }
      T.last = false;
      const para = k > start && !BULLET.test(lines[k - 1].text) && lines[k - 1].h < 18 && (lines[k - 1].cells[0]?.x ?? 0) < 45; // riga finale di un paragrafo
      if (t.length < 80 && nextBullet && !para && !/\.$/.test(t)) { T.group = t.replace(/:$/, ""); if (!cur.steps.length && VERB.test(lines[k + 1].text.slice(2))) T.mode = "steps"; }
      else T.text.push(t);
    }
    // elenchi di ingredienti senza tabella
    if (cur?.tmp.items) {
      for (const { t, g } of cur.tmp.items) {
        const i = bulletIngredient(t); if (!i) continue;
        const note = [i.note, g && low(g)].filter(Boolean).join("; ");
        cur.ingredients.push({ ...i, note });
      }
      cur.tmp.items = null;
    }
  });
  close();
  return records(out, ver);
}

const records = (rs, ver) => dedupe(rs).map((r) => ({
  id: r.id, kind: "gelato", name: r.name, cat: r.cat, ...(r.author ? { author: r.author } : {}),
  ...(r.weight ? { yield: r.weight, yieldUnit: "g", per: 100 } : { yield: null, yieldUnit: "persone", per: 1 }),
  ...(r.serve ? { serve: r.serve } : {}), ...(r.kcal ? { kcal: r.kcal } : {}),
  ingredients: r.ingredients, baking: [], steps: r.steps.map(up), notes: r.notes,
  src: `Gelato Project ${ver ? `${ver} ` : ""}di Andrea Rapanaro (cucina.li)${r.page ? `, p. ${r.page}` : ""}`, t: 0,
}));

/* ---------- lo stesso ricettario convertito in Markdown ----------
   "# capitolo", "## ricetta (p. 12)", tabella dei pesi, "**Preparazione**", "*gruppo*", elenchi con "- " */
export const isMarkdownBook = (text) => /^# (Ricette )?(Gelat[oi]|Sorbetto|Zero Sbattaz)\b/m.test(text) && /^\|\s*Ingredienti\s*\|/m.test(text);

export function parseMarkdownBook(text) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()), out = [];
  let cat = "", r = null, mode = "text", group = "", table = null, notes = [], meta = "";
  const close = () => {
    if (r && (r.ingredients.length || r.steps.length)) {
      r.serve = meta.match(/Temperatura di servizio:\s*([-–]?\s?\d+)\s*°/)?.[1].replace(/\s/g, "").replace("–", "-");
      r.kcal = Number(meta.match(/Calorie:[^·]*?(\d+)/)?.[1] ?? meta.match(/(\d+)\s*kcal/)?.[1]) || undefined;
      r.notes = notes.join(" ").replace(/\s+/g, " ").trim(); out.push(r);
    }
    r = null; mode = "text"; group = ""; table = null; notes = []; meta = "";
  };
  // titoletto senza stile: riga breve, senza punto finale, seguita da un elenco
  const heads = (k) => lines[k].length < 60 && !/[.,;]$|\.\s/.test(lines[k]) && /^- /.test(lines.slice(k + 1).find(Boolean) ?? "");
  lines.forEach((l, k) => {
    if (!l) return;
    let m;
    if ((m = l.match(/^#\s+(.+)$/))) { close(); cat = m[1].replace(/^Ricette\s+(?!d[’'])/i, "").trim(); return; }
    if ((m = l.match(/^##\s+(.+)$/))) {
      close();
      const pg = m[1].match(/\s*\(p\.\s*(\d+)\)\s*$/);
      r = { name: m[1].slice(0, pg?.index).replace(/\s*\[(new|update)\]\s*/gi, " ").replace(/\s+Descrizione & Disegno$/i, "").trim(), cat, page: pg ? Number(pg[1]) : 0, ingredients: [], steps: [] };
      return;
    }
    if (!r) return;
    if (/^_Tipo di preparazione/.test(l)) { meta = l; return; }
    if (meta && !r.weight && /^(\d{2,3}|kcal|\d{2,3}\s*kcal)$/.test(l)) { meta += ` ${l}`; return; } // calorie finite a capo
    if (l.startsWith("|")) {
      const [cell, ...rest] = l.replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const tail = cell.match(new RegExp(`(?:\\s+(?:${NUM}|1?[’']?\\d{3} g))+$`))?.[0] ?? ""; // le colonne a volte sono unite al nome
      const first = cell.slice(0, cell.length - tail.length).trim(), row = `${tail} ${rest.join(" ")}`;
      if (/^:?-+:?$/.test(first)) return;
      if (/^ingredienti$/i.test(first)) {
        const cols = [...row.matchAll(/([\d’'.]+)\s*g\b/g)].map((x) => num(x[1]));
        table = Math.max(cols.lastIndexOf(1000), 0); r.weight = cols[table]; return;
      }
      const q = [...row.matchAll(new RegExp(NUM, "g"))].map((x) => num(x[0]));
      if (table !== null && first && q[table] !== undefined) r.ingredients.push({ food: up(first.replace(/\s*\*+/g, "")), qty: q[table], unit: "g", note: "" });
      return;
    }
    if ((m = l.match(/^\*\*(.+?)\*\*$/))) {
      mode = /^ingredienti/i.test(m[1]) ? "ing" : "steps"; group = "";
      const x = m[1].match(/^Ingredienti\s*\((.+)\)$/i); if (x) notes.push(`Dosi: ${x[1]}.`);
      return;
    }
    const bullet = /^- /.test(l), body = l.replace(/^- /, "");
    if (!bullet) {
      const h = l.match(/^\*([^*]+)\*$/)?.[1] ?? (heads(k) ? l : null);
      if (h) { group = h.replace(/:$/, ""); return; }
      const prev = lines[k - 1] ?? "", last = r.steps.length - 1;
      if (/^\p{Ll}/u.test(l) && prev && !/^[-*#|_]/.test(prev) && r.steps[last]?.endsWith(prev)) { r.steps[last] += ` ${l}`; return; } // frase spezzata su due righe
      if (mode !== "text" && VERB.test(l) || mode === "text" && r.ingredients.length && /^(\p{L}+(are|ere|ire))\b/iu.test(l)) { // passaggio scritto come paragrafo; in coda può esserci il titoletto di ciò che segue
        const g = l.match(/\.\s+((?:Per (?:il|la|lo|i|le|gli) |Sorbetto|Gelato)[^.]{0,40})$/);
        r.steps.push(g ? l.slice(0, g.index + 1) : l); group = g?.[1] ?? "";
      }
      else notes.push(l);
      return;
    }
    const open = r.steps.at(-1);
    if (/^\p{Ll}/u.test(body) && /\([^)]*$/.test(open ?? "")) { r.steps[r.steps.length - 1] = `${open} o ${body}`; return; } // "(accorciare o allungare": la "o" a capo letta come punto elenco
    if (mode === "steps" || VERB.test(body)) { r.steps.push(group ? `${group}: ${low(body)}` : body); group = ""; return; }
    const i = bulletIngredient(body);
    if (i) r.ingredients.push({ ...i, note: [i.note, group && low(group)].filter(Boolean).join("; ") });
  });
  close();
  return records(out, "");
}

// lo stesso libro importato in due formati: si tiene ciò che manca nel nuovo (introduzioni, autori, dosi)
export function mergeBook(old, fresh) {
  const prev = new Map((old ?? []).map((r) => [r.id, r]));
  return fresh.map((r) => {
    const o = prev.get(r.id); if (!o) return r;
    return { ...o, ...r, notes: (o.notes?.length ?? 0) > r.notes.length ? o.notes : r.notes, ingredients: r.ingredients.length ? r.ingredients : o.ingredients, steps: r.steps.length ? r.steps : o.steps };
  });
}

function bulletIngredient(t) {
  const s = t.replace(/(\d)\s*[–-]\s*(\d+)/, "$1-$2").replace(/^(almeno|circa|ca\.)\s+/i, "").replace(/^n\.?\s?(?=\d)/i, "");
  const egg = s.match(/^(\d+)\s+((?:uov[ao]|stecc(?:a|he))\s+[^(]+?)\s*(?:\((.*)\))?$/i); // "6 uova medie (ca. 300 g)", "1 stecca di cannella (…)"
  if (egg) return { food: up(egg[2]), qty: Number(egg[1]), unit: "pz", note: egg[3] ?? "" };
  const range = s.match(/^(\d+)-(\d+)\s*(g|ml)\b/);
  const long = s.length > 70 ? s.match(/^(.{5,70}?)\s*[(,:]\s*(.+)$/) : null;
  const p = parseLine(long ? long[1] : s) ?? (s ? { food: up(s.slice(0, 90)), qty: null, unit: "", note: "" } : null);
  if (!p) return null;
  return { ...p, note: [p.note, long && (long[2].includes("(") ? long[2] : long[2].replace(/\)$/, "")), range && `${range[1]}–${range[2]} ${range[3]}`].filter(Boolean).join("; ") };
}
// identificativo stabile: reimportare il libro non crea doppioni
function dedupe(rs) {
  const seen = new Map();
  for (const r of rs) {
    const base = `gp-${slug(r.cat)}-${slug(r.name)}`, n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    r.id = n > 1 ? `${base}-${n}` : base;
  }
  return rs;
}
