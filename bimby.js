// Esportazione per Bimby TM7: traduce i passaggi di una ricetta in impostazioni del robot (tempo, temperatura, velocità, senso delle lame).
// Tutto a regole, senza AI. Limiti dal manuale Vorwerk TM7 (V2.0 IT): boccale 2,2 l, cestello 350 g di riso, farfalla fino a velocità 4 e 100°,
// zuppe e confetture fino a 100° e velocità 2. Dal supporto Vorwerk: nessun riscaldamento oltre la velocità 6.
// I valori che la ricetta non indica sono stime (est) e l'interfaccia lo dichiara.
import { stepInfo, mentioned, foodIcon } from "./cook.js";
import { findFood } from "./foods.js";

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const num = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("it-IT");

export const BOWL = 2200, RICE = 350;
export const TEMPS = [37, ...Array.from({ length: 17 }, (_, i) => 40 + i * 5)]; // 37, 40, 45 … 120
export const SPEEDS = ["Soft", ...Array.from({ length: 19 }, (_, i) => 1 + i / 2)]; // Soft, 1, 1,5 … 10
const speedN = (s) => s === "Soft" ? 0.5 : Number(s);

// riporta un'impostazione entro i limiti dell'apparecchio
export function clamp(s) {
  const o = { ...s };
  if (o.temp != null) o.temp = TEMPS.reduce((a, b) => Math.abs(b - o.temp) < Math.abs(a - o.temp) ? b : a);
  if (o.acc === "Farfalla") { if (speedN(o.speed) > 4) o.speed = 4; if (o.temp > 100) o.temp = 100; }
  if (o.temp != null && speedN(o.speed) > 6) o.speed = 6;
  if (o.time != null) o.time = Math.max(1, Math.min(Math.round(o.time), 99 * 60));
  return o;
}
export const timeText = (s) => { const m = Math.floor(s / 60), x = Math.round(s % 60); return [m && `${m} min`, x && `${x} sec`].filter(Boolean).join(" ") || "0 sec"; };
export const speedText = (s) => s === "Soft" ? "Soft" : num(s);
// notazione usata nei ricettari: 7 min/85°C/vel. 3
export const setText = (s) => s.mode ? `${s.mode}${s.time ? ` ${timeText(s.time)}` : ""}`
  : [s.time != null ? timeText(s.time) : "tempo della confezione", s.temp != null && `${s.temp}°C`, s.reverse && "antiorario", `vel. ${speedText(s.speed)}`].filter(Boolean).join("/");

// ---------------------------------------------------------------- quantità
function grams(i) {
  if (i.qty == null) return null;
  const n = plain(i.food);
  if (i.unit === "g" || i.unit === "ml") return i.qty;
  if (i.unit === "cucchiaio") return i.qty * 13;
  if (i.unit === "cucchiaino") return i.qty * 5;
  return /tuorl/.test(n) ? i.qty * 18 : /album/.test(n) ? i.qty * 32 : /\buov/.test(n) ? i.qty * 50 : null;
}
const POWDER = /zuccher|saccaros|destros|glucos|trealos|maltodestr|eritrit|fruttos|isomalt|maltitol|xilitol|in polvere|neutro|inulina|\bsale\b|farina|fecola|amido|agar|gomma|proteine|\bfos\b|lievito|cacao(?! .*burro)/;
const LIQUID = /latte(?! in polvere)|panna|acqua|succo|bevanda|vino|liquore|brodo|passata|birra|caffe/;
const EGG = /\buov|tuorl|album/, FLOUR = /farina|semola/, FRUIT = "🍋🍊🍓🫐🍒🍌🥭🍉🍈🍍🥝🍑🍎🍐🍇🟣🔴🍏";
const isPiece = (f) => /^(legumi|verdur|pesce|molluschi|carne)/.test(findFood(f)?.group ?? "") && !/passata|purea|succo/.test(plain(f)); // pezzi da non tritare: lame in antiorario
const isFruit = (f) => { const e = foodIcon(f); return !!e && FRUIT.includes(e) && !/succo|scorza|liquor|vino/.test(plain(f)); };

const icon = (e) => (f) => foodIcon(f) === e, word = (re) => (f) => re.test(plain(f));
const KINDS = [[/\bzucchero\b/, word(/^saccaros/)], [/\bfrutt[ao]\b|\bpolpa\b|\bpurea\b/, isFruit], [/formaggi/, icon("🧀")], [/alcol|liquore|distillat/, icon("🥃")], [/\bolio\b/, word(/^olio/)], [/\bsucc[oh]i?\b/, word(/^succ/)], [/\bliquidi\b/, (f) => LIQUID.test(plain(f))], [/\bagrumi\b/, (f) => "🍋🍊".includes(foodIcon(f) || "-")]];

// ---------------------------------------------------------------- frasi
// "Scaldare il latte e aggiungere la panna a 40°C" → due azioni; il testo tra parentesi non si divide
const INF = "(?!polver)(?:[a-zà-ù]{2,}(?:[aei]re|[aei]rl[aoie]|[aei]rvi)|fare?|lasciar|aggiungi|unisci|versa|scalda|frulla|cuoci|mescola|copri|scolal[ao]|scolali|condisci|completa|servi|tosta|cuocile)";
const LEAD = /^(?:senza|per|dopo|prima|quando|durante|se|una volta|appena|continuando|togliere dal fuoco|spegnere)\b/i;
export function clauses(step) {
  step = String(step).replace(/\bvel\.\s*(?=soft|\d)/gi, "velocità "); // il punto dell'abbreviazione non chiude la frase
  const hold = [], t = String(step).replace(/^\s*[-•]\s*/, "").replace(/\bca\.\s*/gi, "circa ").replace(/(\d)\s?gradi\b/gi, "$1°C").replace(/\([^)]*\)/g, (m) => `\u0001${hold.push(m) - 1}\u0002`);
  const parts = t.split(new RegExp(`(?<=[a-zà-ù\\u0002°C\\d])[.;]\\s+|,?\\s+(?:e\\s+)?(?:poi|quindi|infine|dopodich[eé])\\s+(?=${INF}\\b)|,?\\s+e\\s+(?=${INF}\\b)|,\\s+(?=${INF}\\b)`, "i"))
    .map((s) => s.trim().replace(/[.,;:]+$/, "")).filter(Boolean);
  const out = [];
  let lead = "";
  for (const p of parts) { if (LEAD.test(plain(p)) && p !== parts.at(-1) && p.length < 90) { lead += `${p}, `; continue; } out.push(lead + p); lead = ""; }
  return out.map((s) => cap(s.replace(/\u0001(\d+)\u0002/g, (_, k) => hold[k])));
}

// ---------------------------------------------------------------- regole
const NOTE = /^(consiglio|e possibile|e consiglia|se |opzion|nota\b|usare |utilizzare |scegliere |la granita|trovi|in alternativa|per chi|attenzione|questa|questo|al posto|volendo|a piacere|quando si|ottimo|abbinare|una versione|sostituire|il risultato|procedere|\d)/;
const OUT = /gelatiera|pacoj|pacoss|abbatt|frigo|matur|freezer|congel|surgel|\bforno|inforn|sforn|frigg|piastra|grigl|teglia|sifone|stamp[oi]\b|microonde|cartoccio|carta forno|essicc|sottovuoto|sac a poche|affumic|caramellare|\btostar|bruschett|mattarello|\bbrace|doratur|^serv|^guarn|^decor|^spennell/;
const HAND = /\b(lava|taglia|pela|sbuccia|snocciol|spella|setacci|filtra|scola|cola[r ]|dispo|servi|decora|guarni|spolver|cosparg|ricopr|inting|riempi|conserv|riposa|raffredd|intiepid|stend|modella|forma|arrotol|spalma|variega|pesa|estra|marina|asciug|adagi|avvolg|chiud|spezz|farci|bucherell|srotol|elimina|rimuov|togli|trasfer|condisci|completa|immerg|infusione|ammoll|idrata|sciacqu|reidrat|sgran|copri|prepara|sgocciol|disponi|metti|inserire in|ritagli|tener|lasci|passare|mantec|inzupp|distribu|fermare)/;
const GONE = /gelatiera|mantec|pacoj|pacoss|\bforno|inforn|frigg|teglia|stamp[oi]\b|sac a poche|^serv/; // da qui il composto non torna nel boccale
const SUGAR = /zuccher|saccaros|destros|trealos|glucos|fruttos/;
const cookable = /mestolo d.acqua|passata|\bsugo|pomodor/; // cotture "in padella" con liquido: nel boccale vengono uguali
export const HOW = {
  polveri: "Mescola le polveri", scalda: "Scalda", cuoci: "Cuoci", mantieni: "Porta in temperatura e mantieni", unisci: "Aggiungi e mescola", frulla: "Frulla", trita: "Trita", monta: "Monta", impasta: "Impasta", sciogli: "Fai sciogliere",
  soffriggi: "Insaporisci", acqua: "Porta a bollore l'acqua", fuori: "Fuori dal Bimby", nota: "Da sapere", libero: "A mano o a tua scelta",
};
// tempo per scaldare: calore da fornire diviso la potenza utile media (stima: circa 11 minuti per portare 1 litro da frigo a 85°)
const heatTime = (g, from, to) => Math.max(60, Math.ceil(Math.max(0, to - from) * (g || 500) * 4 / 500 / 30) * 30);
const hash = (s) => { let h = 5381; for (const c of String(s)) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };

// recipe: { items: [{ food, qty, unit, text, note }], steps, baking, scaled } — fixes: correzioni dell'utente { chiave: {time,temp,speed,reverse} }
export function plan(recipe, fixes = {}) {
  const items = recipe.items, own = recipe.steps?.length ? recipe.steps : null, sug = own ? null : dough(items, recipe.baking ?? []);
  const cards = [], warn = [], used = new Set(), st = { bowl: 0, temp: 8, out: false, aside: null, peak: 0, gone: false, split: new Set(), pieces: false, cut: [], in: [], kept: null };
  const G = (ks) => ks.reduce((a, k) => a + (grams(items[k]) ?? 0), 0);
  const line = (k) => ({ food: items[k].food, qty: items[k].text ?? "", k });
  const later = (list, j) => { for (const c of list.slice(j + 1, j + 3)) { const T = c.temps.find((x) => x >= 30 && x <= 100); if (T) return T; } return null; };
  const push = (c) => { cards.push(c); return c; };

  const all = (sug ? [] : own ?? []).flatMap((s, i) => clauses(s).map((text, j) => {
    const info = stepInfo(text), temps = info.temps.map((x) => { const m = x.replace("−", "-").match(/^\+?(-?\d+)(?:–(\d+))?/); return m ? Number(m[2] ?? m[1]) : NaN; }).filter((x) => !Number.isNaN(x));
    return { text, step: i, j, t: plain(text).replace(/\s*\([^)]*\)/g, "").replace(/^[^:]{2,45}:\s*/, "").replace(/^(togliere dal fuoco|spegnere( il fuoco)?|a fuoco spento|fuori dal fuoco),? /, ""), temps, times: info.times.map((x) => x.sec) };
  }));

  all.forEach((c, n) => {
    const { t } = c, T = c.temps.find((x) => x >= 30) ?? null, sec = c.times[0] ?? null;
    const base = { step: c.step, key: `${hash(own[c.step])}.${c.j}`, text: c.text, add: [], tips: [], est: [] };
    // ingredienti che entrano ora: citati e non ancora usati
    // "metà dello zucchero": riguarda solo gli ingredienti citati subito dopo
    const seg = t.replace(/(?:da|a) parte/g, "").match(/\b(?:meta|(?:una )?parte|un po'?|un terzo|un quarto)\b [^,.;]*?(?= in | con | e |[,.;]|$)/)?.[0] ?? "";
    const partial = new Set(seg ? [...mentioned(seg, items), ...(/zucchero/.test(seg) ? items.map((i, k) => SUGAR.test(plain(i.food)) ? k : -1).filter((k) => k >= 0) : [])] : []), rest = /\brestant|\brimanent|il resto|rimast/.test(t);
    let cited = mentioned(c.text, items);
    // nomi generici ("la frutta", "il formaggio", "l'alcol"): l'ingrediente di quel tipo non ancora usato
    for (const [re, is] of KINDS) if (re.test(t)) items.forEach((i, k) => { if (is(i.food) && !used.has(k) && !cited.includes(k)) cited.push(k); });
    const take = () => {
      if (st.out && st.bowl > 0) { base.add.push({ food: "Composto preparato prima", qty: st.bowl ? `circa ${num(st.bowl, 0)} g` : "" }); st.out = false; }
      const aside = (st.aside && /polver|a pioggia|ingredienti secchi|\bzuccheri\b|\bneutro\b/.test(t)) ? st.aside : null;
      const fresh = cited.filter((k) => !used.has(k)).sort((a, b) => LIQUID.test(plain(items[b].food)) - LIQUID.test(plain(items[a].food)));
      if (!fresh.length && st.cut.step === c.step) fresh.push(...st.cut.filter((k) => !used.has(k))); // "lava e taglia le zucchine; cuoci…"
      if (st.kept && cited.some((k) => st.kept.in.includes(k) && !POWDER.test(plain(items[k].food)))) { base.add.push({ food: "Preparazione tenuta da parte", qty: `circa ${num(st.kept.g, 0)} g` }); st.bowl += st.kept.g; st.kept = null; }
      st.in.push(...fresh);
      if (fresh.some((k) => isPiece(items[k].food))) st.pieces = true;
      for (const k of fresh) { const l = line(k), part = partial.has(k); if (st.split.has(k)) l.qty += " in tutto, meno la parte già usata"; if (part) l.qty = `parte di ${l.qty || "q.b."}`; base.add.push(l); if (!part) used.add(k); }
      if (aside) { base.add.push({ food: "Polveri già mescolate", qty: `${num(G(aside), G(aside) < 20 ? 1 : 0)} g`, late: true }); st.aside = null; }
      if (/tenut\w* (da|a) parte/.test(t)) base.add.push({ food: "Zucchero tenuto da parte", qty: "" });
      if (rest && !fresh.length) base.add.push({ food: "La parte rimasta", qty: "" });
      const g = fresh.reduce((a, k) => a + G([k]) / (partial.has(k) ? 2 : 1), 0) + (aside ? G(aside) : 0);
      st.bowl += g; st.peak = Math.max(st.peak, st.bowl);
      return g;
    };
    const cook = (how, s, est = []) => push({ ...base, how, where: "bimby", set: s, est: [...new Set([...base.est, ...est])] });
    const outside = (how = "fuori") => {
      const last = cards.at(-1);
      partial.forEach((k) => st.split.add(k));
      st.cut = Object.assign([...(st.cut.step === c.step ? st.cut : []), ...cited], { step: c.step });
      if (GONE.test(t)) { st.gone = true; st.bowl = 0; st.out = false; st.temp = 18; st.in = []; }
      else if (/(tener|metter|lasciar)\w* (da|a) parte/.test(t) && st.bowl > 0) { st.kept = { in: st.in, g: st.bowl }; st.in = []; st.bowl = 0; st.out = false; st.temp = 18; base.tips.push("Svuota e sciacqua il boccale."); }
      if (/abbatt|frigo|matur|raffredd|intiepid|freezer/.test(t)) { st.temp = 8; if (st.bowl) st.out = /abbatt|frigo|matur|freezer/.test(t) || st.out; }
      // gli ingredienti lavorati a parte (tagliati, tostati…) entrano nel boccale più avanti: non si segnano come usati
      if (last && last.how === how && last.step === c.step) { last.text += `, ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}`; return last; }
      return push({ ...base, how, where: "fuori" });
    };
    // porta il composto alla temperatura che questa azione richiede
    const reach = (to) => {
      if (!st.bowl || to <= st.temp + 2 || to < 30) return;
      const s = clamp({ time: heatTime(st.bowl, st.temp, to), temp: to, speed: 2 });
      push({ step: c.step, key: `${base.key}h`, text: `Scalda il composto fino a ${to} °C prima di proseguire`, add: [], tips: [], est: ["time", "speed"], how: "scalda", where: "bimby", set: s }); st.temp = to;
    };
    const hot = (s) => { if (st.temp >= 60 && speedN(s.speed) > 4) base.tips.push("Composto caldo: tappo del coperchio chiuso e velocità aumentata poco alla volta."); return s; };

    // "continuare a mescolare", "mantenere la temperatura per 10 minuti": riguardano l'azione precedente
    const prev = cards.at(-1);
    if (/^(continua|rimest|(sempre )?mescoland)/.test(t) && prev?.where === "bimby" && !c.temps.length && !cited.some((k) => !used.has(k))) {
      if (sec && prev.set.time != null) { prev.set = clamp({ ...prev.set, time: sec }); prev.est = prev.est.filter((e) => e !== "time"); }
      prev.text += `. ${c.text}`; return;
    }
    if (/copri(re)? (d|con l?).acqua/.test(t) && prev?.where === "bimby") { prev.add.push({ food: "Acqua", qty: "fino a coprire" }); prev.text += `, ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}`; st.bowl += 500; return; }
    if (/^manten.*temperatura/.test(t) && st.bowl) return cook("mantieni", clamp({ time: sec ?? 120, temp: T ?? st.temp, speed: 2 }), [!sec && "time", "speed"].filter(Boolean));
    if (NOTE.test(t) && !/^se (?!si)/.test(t)) return push({ ...base, how: "nota", where: "nota" });
    const wet = /in padella/.test(t) && cookable.test(t);
    if (/togliere dal fuoco|a fuoco spento/.test(t) && t.length < 22) return;
    if (/caramell/.test(t) && !/salsa|unir|aggiung|frull/.test(t)) return outside();
    if ((OUT.test(t) || (/padella/.test(t) && !wet)) && !/tagliat[oaie] .*frull/.test(t)) return outside();
    if (Math.max(0, ...c.temps) > 120) return outside();
    if (st.gone && !cited.some((k) => !used.has(k)) && !/frull|unir|aggiung|scalda/.test(t)) return outside();

    // pasta, riso e cereali in acqua
    if (/acqua (di cottura )?salata|abbondante acqua/.test(t) && /cuoc/.test(t)) {
      const k = cited[0], g = k != null ? grams(items[k]) ?? 0 : 0, grain = /riso|farro|orzo|quinoa|chicch|miglio|grano|cereal|avena/.test(plain(items[k]?.food ?? t)) && !/pasta/.test(plain(items[k]?.food));
      if (st.bowl) base.tips.push("Svuota e sciacqua il boccale prima di iniziare.");
      const water = g > 320 ? 1500 : 1000;
      push({ ...base, key: `${base.key}w`, text: "Porta a bollore l'acqua", add: [{ food: "Acqua", qty: `${water} g` }, { food: "Sale grosso", qty: `${water / 100} g` }], how: "acqua", where: "bimby", set: clamp({ time: heatTime(water, 18, 100), temp: 100, speed: 1 }), est: ["time", "speed", "add"] });
      base.tips = grain ? [`Metti ${items[k]?.food?.toLowerCase() ?? "il cereale"} nel cestello, sciacqualo e bagnalo versando l'acqua dal coperchio.${g > RICE ? ` Il cestello tiene fino a ${RICE} g di riso: dividi in più volte.` : ""}`] : ["Versa dal foro del coperchio, poi scola. Se è lunga, spingila giù con la spatola."];
      if (k != null) { base.add.push(line(k)); used.add(k); }
      cook("cuoci", clamp({ time: sec, temp: 100, speed: grain ? 4 : "Soft", reverse: !grain, ...(grain ? { acc: "Cestello" } : {}) }), ["speed"]);
      st.bowl = 0; st.temp = 18; return;
    }
    // preparazione delle polveri a secco
    if (/polver/.test(t) && /^(unire|mescolare|miscelare|pesare|unisci|mescola)/.test(t) && !/pioggia|frull|quando|°|versand/.test(t)) {
      const ks = cited.filter((k) => !used.has(k) && !LIQUID.test(plain(items[k].food)));
      if (ks.length) {
        ks.forEach((k) => { base.add.push(line(k)); used.add(k); }); st.aside = ks;
        if (st.bowl) return push({ ...base, how: "fuori", where: "fuori", tips: ["Pesale e mescolale in una ciotola: il boccale è già occupato."] });
        base.tips.push("Poi versa tutto in una ciotola: servono tra poco.");
        if (ks.some((k) => grams(items[k]) > 0 && grams(items[k]) < 5)) base.tips.push("Dosi sotto i 5 g: pesale con un bilancino di precisione.");
        return cook("polveri", { time: 10, speed: 4 }, ["time", "speed"]);
      }
    }
    if (/\bmont(are|a|ata|ate|ati|ando)\b|a neve/.test(t) && !/panna montata/.test(t)) {
      take(); const cream = base.add.some((a) => /panna/i.test(a.food)), white = /album|neve/.test(t);
      base.tips.push(cream ? "Panna e boccale ben freddi. Guarda spesso dal foro: pochi secondi in più la fanno diventare burro." : white ? "Boccale e farfalla puliti e asciutti." : "Finché il composto è chiaro e gonfio.");
      return cook("monta", clamp({ time: sec ?? (cream ? 90 : 240), temp: cream ? null : T ?? (white ? null : 37), speed: cream ? 3 : 4, acc: "Farfalla" }), [!sec && "time", T == null && "temp", "speed"].filter(Boolean));
    }
    if (/\b(re)?impast(are|a|ando)\b|planetaria/.test(t)) {
      take(); const yeast = items.some((i, k) => used.has(k) && /lievito (di birra|madre)|lievito fresco/.test(plain(i.food)));
      return cook("impasta", yeast || /elastic|incord|10 min/.test(t) ? { mode: "Modalità Impasto", time: sec ?? 180 } : clamp({ time: sec ?? 25, speed: 5 }), [!sec && "time", "speed"].filter(Boolean));
    }
    if (/soffrig|insaporir|rosola|appassir/.test(t)) {
      take(); return cook("soffriggi", clamp({ time: sec ?? 180, temp: 120, speed: 1, reverse: /carne|pollo|pesce/.test(t) }), [!sec && "time", "temp", "speed"].filter(Boolean));
    }
    if (/sciogli|\bfonder|\bfondi\b/.test(t) && !/finche|fino a/.test(t)) {
      if (st.bowl && !st.out && /pentolin|a parte|bagnomaria/.test(t)) { return outside(); }
      take(); return cook("sciogli", clamp({ time: sec ?? 180 + Math.min(240, st.bowl / 4), temp: T ?? 50, speed: 2 }), [!sec && "time", T == null && "temp", "speed"].filter(Boolean));
    }
    const tv = t.replace(/^(quando|una volta|appena|(solo )?a(lla)? fine|verso|a freddo|a caldo|a \d+ ?°c?|dopo|infine|poi)\b[^,]{0,60}?,? (?=(aggiung|unir|versa|incorpor|inserir))/, "");
    if (/^vers\w+ (.{0,30} )?(in|nel|nell[aoe']|nei|negli|su|sul|sull[aoe'])\b/.test(tv) && !/frull|mescol|pioggia|polver/.test(t) && !cited.some((k) => !used.has(k))) return outside();
    if (st.gone && /gelato|mantec|\bpale\b/.test(t)) return outside();
    const addVerb = /^(aggiung|unir|unisc|versa|incorpor|inserir|emulsion|mescol|miscel|amalgam|diluir|stemper|combin|aromatizz|lavorar)/.test(tv);
    // cotture e riscaldamenti
    if (/pentolin|casseruol|\ba parte\b/.test(t) && st.bowl && !st.out) return outside();
    if (!addVerb && /pastorizz|scalda|\bport(are|a|arl[aoie])\b.*(°|bollor|ebolliz|temperatura)|infond.*°|cuoc|cucin|boll(ire|i|ore)|sobboll|addens|riscald|ridurre|\btirare\b/.test(t)) {
      take();
      const soup = /boll|brodo|zuppa|confettur|marmellat|copri d.acqua|sobboll/.test(t), egg = [...used].some((k) => EGG.test(plain(items[k].food)));
      const next = T == null && !soup && !wet && !/cuoc/.test(t) ? later(all, n) : null, to = Math.min(T ?? (soup ? 100 : next ?? (wet || /cuoc|addens/.test(t) ? (egg ? 80 : 100) : st.pieces ? 100 : Math.max(60, Math.round(st.temp)))), 120);
      const up = heatTime(st.bowl, st.temp, to), hold = sec ?? (/pastorizz/.test(t) ? 120 : 0), whole = sec != null && sec > 300 || /cuoc/.test(t) && sec != null;
      const time = whole ? sec : /cuoc|addens|ridurre/.test(t) && sec == null ? Math.max(up, 0) + (wet ? 480 : 300) : up + hold;
      const s = clamp({ time, temp: to, speed: egg ? 4 : wet || /cuoc/.test(t) || soup ? (soup && !wet ? 2 : 1) : /pastorizz|port/.test(t) ? 3 : 2, reverse: wet || st.pieces || /pezz|legum|fagiol|ceci|lenticch|verdur|carne/.test(t) || undefined });
      if (T != null && s.temp !== T) base.tips.push(`La ricetta indica ${T}°: sul Bimby si imposta ${s.temp}°.`);
      if (T == null && next != null && next !== s.temp) base.tips.push(`La ricetta indica ${next}°: sul Bimby si parte da ${s.temp}°.`);
      if (!whole && hold) base.tips.push(`Comprende circa ${timeText(up)} per arrivare a ${s.temp}° e ${timeText(hold)} di mantenimento.`);
      else if (!whole && to > st.temp) base.tips.push(`Fermati appena il display indica ${s.temp}°.`);
      if (s.temp > 90 && st.bowl > 1500) base.tips.push("Boccale molto pieno: il liquido può salire, resta vicino.");
      st.temp = Math.max(st.temp, s.temp);
      return cook(hold && T ? "mantieni" : /cuoc|addens|ridurre/.test(t) || wet ? "cuoci" : "scalda", s, [!whole && "time", T == null && next == null && "temp", "speed"].filter(Boolean));
    }
    if (/\b(trit|polverizz|grattugi|sminuzz|macin|pest|sbriciol)(are|a|i|arl[aoie])\b/.test(t) && !addVerb) {
      if (st.bowl && !st.out && !cited.some((k) => used.has(k))) return outside();
      take(); const fine = /polver|finement|farina/.test(t);
      return cook("trita", { time: sec ?? (fine ? 20 : 8), speed: fine ? 10 : 7 }, [!sec && "time", "speed"].filter(Boolean));
    }
    const blend = /frull|mixer|mixare|minipimer|emulsionar|omogeneizz/.test(t), strong = /\b(frulla|frullare|frullarl\w|mixare)\b/.test(t);
    if (addVerb || blend) {
      if (/montat[aei]|a neve|delicat|dal basso|spatola|a mano/.test(t)) return outside().tips.push("Con la spatola, a mano: le lame smonterebbero il composto."), undefined;
      if (/filo|pioggia/.test(t)) base.tips.push("Dal foro del coperchio, a lame in movimento, poco alla volta.");
      if (T != null) reach(Math.min(T, 100));
      const g = take(), pow = base.add.some((a) => a.late || POWDER.test(plain(a.food))), pour = /filo|pioggia/.test(t) || !strong, egg = base.add.some((a) => EGG.test(plain(a.food)));
      if (strong) st.pieces = false;
      const s = !blend && st.pieces ? { time: sec ?? 20, speed: 1, reverse: true } : blend && !pour ? { time: sec ?? 60, speed: st.temp >= 60 && st.bowl > 1500 ? 6 : 8 } : blend ? { time: sec ?? (pow ? 40 : 30), speed: pow ? 5 : 4 } : { time: sec ?? (pow ? 30 : 20), speed: pow || egg ? 4 : 3 };
      if (!blend && !base.add.length && prev?.where === "bimby" && prev.step === c.step && T == null) { prev.text += `, ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}`; return; }
      // "aggiungere la frutta e frullare": un'azione sola
      if (blend && prev?.where === "bimby" && prev.step === c.step && prev.how === "unisci" && T == null) {
        const extra = base.add.map((a) => ({ ...a, late: true })), tips = hot(s) && base.tips;
        Object.assign(prev, { how: "frulla", text: `${prev.text}, ${c.text.charAt(0).toLowerCase()}${c.text.slice(1)}`, add: [...prev.add, ...extra], set: s, tips: [...prev.tips, ...tips], est: [!sec && "time", "speed"].filter(Boolean) });
        return;
      }
      if (st.bowl > 0 && st.bowl < 200 && blend) base.tips.push("Quantità piccola: raccogli sul fondo con la spatola e ripeti.");
      if (g && st.temp > 30) st.temp = Math.max(20, (st.temp * (st.bowl - g) + 15 * g) / Math.max(1, st.bowl));
      return cook(blend ? "frulla" : "unisci", hot(s), [!sec && "time", "speed"].filter(Boolean));
    }
    if (HAND.test(t)) return outside();
    push(new RegExp(`^${INF}\\b`).test(t) ? { ...base, how: "libero", where: "fuori" } : { ...base, how: "nota", where: "nota" });
  });

  if (sug) {
    cards.push(...sug.cards); sug.used.forEach((k) => used.add(k)); st.peak = 0;
    if (sug.times > 1) warn.push(`Impasto abbondante: fallo in ${sug.times} volte. Le dosi del passaggio 1 sono già divise.`);
  }
  // cotture in forno della ricetta non raccontate nei passaggi
  if (own && recipe.baking?.length && !cards.some((c) => /\bforno|inforn/i.test(c.text))) recipe.baking.forEach((b, i) => cards.push({ step: own.length, key: `b${i}`, how: "fuori", where: "fuori", text: bakeLine(b), add: [], tips: [], est: [] }));
  const missing = cards.length ? items.map((_, k) => k).filter((k) => !used.has(k) && !cards.some((c) => c.where !== "bimby" && mentioned(c.text, items).includes(k))) : [];
  if (missing.length) warn.push(`Non citati nella preparazione: ${missing.map((k) => `${items[k].food}${items[k].text ? ` ${items[k].text}` : ""}`).join(", ").replace(/\.$/, "")}. Decidi tu quando aggiungerli.`);
  // oltre la capienza si ripete tutto più volte, con dosi già divise
  if (st.peak > BOWL && !recipe.batches) {
    const v = Math.ceil(st.peak / 2000), msg = `Le dosi (circa ${num(st.peak / 1000)} kg) superano i 2,2 litri del boccale: `;
    if (!recipe.split) warn.unshift(`${msg}dividi in ${v} volte.`);
    else { const p = plan({ ...recipe, items: recipe.split(v), batches: v }, fixes); p.warn.unshift(`${msg}ripeti tutto ${v} volte. Le dosi qui sotto sono già divise per ${v}.`); return p; }
  }

  let n = 0;
  for (const c of cards) {
    if (c.where !== "nota") c.n = ++n;
    // velocità e senso delle lame scritti nella ricetta: valgono più della stima
    if (c.set && !c.set.mode) {
      const v = plain(c.text).match(/\bvel(?:ocita|\.)?\s*(soft|\d+(?:[.,]\d)?)/)?.[1], sp = v === "soft" ? "Soft" : v ? Number(v.replace(",", ".")) : null, rev = /\bantiorari[oa]\b|\bsenso inverso\b/.test(plain(c.text));
      if (sp != null && SPEEDS.includes(sp)) { c.set = clamp({ ...c.set, speed: sp }); c.est = c.est.filter((e) => e !== "speed"); }
      if (rev) c.set = { ...c.set, reverse: true };
    }
    const fx = fixes[c.key];
    if (c.set && fx) { c.auto = c.set; c.set = clamp({ ...(c.set.mode ? { mode: fx.speed == null ? c.set.mode : undefined } : { acc: c.set.acc }), time: fx.time, temp: fx.temp ?? null, speed: fx.speed, reverse: fx.reverse || undefined }); c.est = c.est.filter((e) => e === "add"); c.fixed = true; }
  }
  return { cards, warn, batches: recipe.batches ?? 1, suggested: !!sug, empty: !cards.some((c) => c.set) };
}
const bakeLine = (b) => `Cuoci in forno${b.temp ? ` a ${b.temp} °C` : ""}${b.time ? ` per ${b.time} minuti` : ""}`;

// ricette senza preparazione ma con farina e burro: impasto tipo frolla, dichiarato come suggerimento
const EXTRA = /mirtill|mandorl|pinol|uva pass|uvetta|nocciol|\bnoci|gocce|pistacch|canditi/;
function dough(items, baking) {
  const fl = items.reduce((a, i) => a + (FLOUR.test(plain(i.food)) ? grams(i) ?? 0 : 0), 0);
  if (!fl || !baking.length || !items.some((i) => /burro|margarina|olio/.test(plain(i.food)))) return null;
  const times = Math.max(1, Math.ceil(fl / 500)), used = items.map((_, k) => k);
  const line = (i, k) => { const g = i.qty != null && times > 1 && (i.unit === "g" || i.unit === "ml"); return { k, food: i.food, qty: g ? `${num(i.qty / times, i.qty / times < 20 ? 1 : 0)} ${i.unit}` : times > 1 && i.qty ? `${i.text} in ${times} volte` : i.text ?? "" }; };
  const lines = items.map(line), extra = lines.filter((l) => EXTRA.test(plain(l.food))), main = lines.filter((l) => !extra.includes(l));
  const card = (key, o) => ({ step: 0, key, add: [], tips: [], est: [], where: "fuori", how: "fuori", ...o });
  return { times, used, cards: [
    card("d1", { how: "impasta", where: "bimby", text: "Metti nel boccale tutti gli ingredienti dell'impasto", add: main, set: { time: 25, speed: 5 }, est: ["time", "speed"], tips: ["Burro freddo a pezzetti. Fermati appena l'impasto si compatta: lavorandolo di più si scalda."] }),
    ...(extra.length ? [card("d2", { how: "unisci", where: "bimby", text: "Aggiungi per ultimi, senza tritarli", add: extra, set: { time: 15, speed: 3, reverse: true }, est: ["time", "speed"] })] : []),
    card("d3", { text: `Compatta l'impasto${times > 1 ? " (ripeti per le altre volte)" : ""}, avvolgilo e lascialo in frigorifero circa 30 minuti, poi forma i biscotti` }),
    ...baking.map((b, i) => card(`b${i}`, { text: baking.length > 1 ? `${i + 1}ª cottura: ${bakeLine(b).replace(/^C/, "c")}` : bakeLine(b) })),
  ] };
}

// ---------------------------------------------------------------- testo da condividere o incollare
export const itemsText = (items) => items.map((i) => `${i.text ? `${i.text} ` : ""}${i.food}`).join("\n");
export function stepLine(c) {
  const add = c.add.length ? ` [${c.add.map((a) => `${a.food}${a.qty ? ` ${a.qty}` : ""}`).join(", ")}]` : "";
  const acc = c.set?.acc ? `${c.set.acc === "Farfalla" ? "Inserisci la farfalla. " : "Usa il cestello. "}` : "";
  return `${c.where === "fuori" ? "Fuori dal Bimby: " : ""}${acc}${c.text}${add}${c.set ? `: ${setText(c.set)}` : ""}`;
}
// un passaggio pronto da incollare in Cookidoo: testo, ingredienti con la dose, impostazioni in fondo
export function stepCopy(c) {
  // "225 g zucchero", "vaniglia q.b.", "uova (3 in 2 volte)"
  const add = c.add.map((a) => { const f = `${a.food.charAt(0).toLowerCase()}${a.food.slice(1)}`, q = a.qty; return !q ? f : /volte|parte|tutto|circa/.test(q) ? `${f} (${q})` : /^(q\.b|fino)/.test(q) ? `${f} ${q}` : `${q} ${f}`; }).join(", ");
  const acc = c.set?.acc === "Farfalla" ? "Inserire la farfalla." : c.set?.acc ? "Usare il cestello." : "";
  return [acc, `${c.text.replace(/[.\s]+$/, "")}.`, add && `Aggiungere: ${add}${add.endsWith(".") ? "" : "."}`, c.set && setText(c.set)].filter(Boolean).join(" ");
}
export const stepsText = (p) => p.cards.filter((c) => c.where !== "nota").map(stepCopy).join("\n");
export function shareText(title, note, items, p) {
  const tips = p.cards.map((c) => c.where === "nota" ? `Nota: ${c.text}` : `${c.n}. ${stepLine(c)}${c.est.length && c.set ? " (valori in parte stimati)" : ""}${c.tips.map((x) => `\n   ${x}`).join("")}`);
  return [`${title} · Bimby TM7`, note, "", "INGREDIENTI", itemsText(items), "", "PASSAGGI", ...tips, ...(p.warn.length ? ["", "ATTENZIONE", ...p.warn] : [])].filter((x) => x != null).join("\n");
}
