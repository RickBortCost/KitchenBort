// Test della logica senza browser. Uso: node tests/unit.mjs
import assert from "node:assert/strict";
import { mondayOf, weekDates, weekdayOf, basicWeek, aggregate, prettyQty, buildIcs, gcalUrl, normFood, remindersFor } from "../site/logic.js";
import { extractJson } from "../site/ai.js";
import { PLAN, weekFor } from "./fixtures.mjs";
import { parsePlanLines, textToLines, parseItem, groupLines } from "../site/pdfplan.js";
import { findFood, nutrients, FOODS, GROUPS } from "../site/foods.js";
import * as Diary from "../site/diary.js";
import * as Sync from "../site/sync.js";
import { mergeList, keyFromHash, shareUrl } from "../site/sharelist.js";
import { readFile } from "node:fs/promises";
import * as Sweets from "../site/sweets.js";
import * as Time from "../site/time.js";
import * as Cook from "../site/cook.js";
import * as Bimby from "../site/bimby.js";
import { isCookbook, parseCookbook, isMarkdownBook, parseMarkdownBook, mergeBook } from "../site/cookbook.js";
import { TIPS, tipOfDay } from "../site/tips.js";
import { parseFeed, pick } from "../scripts/fetch-news.mjs";
import { swapOptions, dishesFor, similarDishes, localWeek, organizeLocal, applyPantry, prepPlan } from "../site/chef.js";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log(`✓ ${name}`); };

t("settimana da lunedì a domenica", () => {
  const m = mondayOf(new Date(2026, 11, 3)); // giovedì 3 dicembre 2026
  assert.deepEqual(weekDates(m), ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  assert.equal(weekdayOf("2026-11-30"), 1);
  assert.equal(weekdayOf("2026-12-06"), 7);
});

t("menu di base dal piano: alimenti e dosi per giorno", () => {
  const w = basicWeek(PLAN, weekDates(mondayOf(new Date(2026, 11, 3))));
  assert.equal(w.days.length, 7);
  assert.equal(w.days[0].meals.length, 3);
  assert.equal(w.days[0].meals[2].items[0].food, "Petto di pollo");
  assert.equal(w.days[1].meals[2].items[0].food, "Merluzzo");
  assert.match(w.days[0].meals[1].tips, /Riso basmati/);
});

t("lista della spesa: somma per alimento e persone, q.b. separato", () => {
  const w = weekFor(weekDates(mondayOf(new Date(2026, 11, 3))));
  const items = aggregate(w, 2);
  const zuc = items.find((i) => i.food === "Zucchine");
  assert.equal(zuc.qty, 200 * 7 * 2);
  assert.equal(prettyQty(zuc.qty, zuc.unit), "2,8 kg");
  assert.equal(items.find((i) => i.food === "Insalata mista").qty, null);
  assert.equal(items.find((i) => i.food === "Petto di pollo").qty, 150 * 4 * 2);
  assert.equal(normFood("Pasta (peso a crudo)"), "pasta");
});

t("calendario .ics valido con righe ripiegate", () => {
  const w = weekFor(weekDates(mondayOf(new Date(2026, 11, 3))));
  const ics = buildIcs(PLAN, w);
  assert.equal((ics.match(/BEGIN:VEVENT/g) ?? []).length, 21);
  assert.match(ics, /DTSTART;TZID=[^:]+:20261130T073000/);
  assert.ok(ics.split("\r\n").every((l) => new TextEncoder().encode(l).length <= 75), "riga oltre 75 byte");
  assert.match(ics, /SUMMARY:Pranzo: Pasta integrale con zucchine/);
});

t("link Google Calendar", () => {
  const w = weekFor(["2026-11-30"]);
  const u = new URL(gcalUrl(PLAN, "2026-11-30", w.days[0].meals[1]));
  assert.equal(u.hostname, "calendar.google.com");
  assert.equal(u.searchParams.get("dates"), "20261130T130000/20261130T133000");
  assert.match(u.searchParams.get("details"), /Pasta integrale: 80 g/);
});

t("JSON estratto dal testo", () => {
  assert.deepEqual(extractJson("Ecco:\n```json\n{\"a\":1}\n```"), { a: 1 });
  assert.deepEqual(extractJson("testo {\"b\":2} fine"), { b: 2 });
  assert.throws(() => extractJson("niente"));
});

t("alimento: nome, quantità, unità, note", () => {
  assert.deepEqual(parseItem("Pasta integrale 80 g (peso a crudo)"), { food: "Pasta integrale", qty: 80, unit: "g", note: "peso a crudo", alternatives: [] });
  assert.equal(parseItem("200 ml di latte").food, "Latte");
  assert.equal(parseItem("Olio evo 1 cucchiaio").unit, "cucchiaio");
  assert.deepEqual([parseItem("2 uova").qty, parseItem("2 uova").unit], [2, "pz"]);
  assert.equal(parseItem("Acqua 1,5 l").qty, 1500);
  const v = parseItem("Verdura a volontà"); assert.equal(v.food, "Verdura"); assert.equal(v.qty, null);
});

t("piano per giorni: pasti, orari, alternative, regole, equivalenze", () => {
  const p = parsePlanLines(textToLines(`Piano alimentare
1800 kcal
LUNEDÌ
Colazione (ore 7:30)
- Latte 200 ml
- Fette biscottate 30 g oppure pane 40 g
Spuntino
Mela 150 g
Pranzo
Pasta 80 g + zucchine 200 g
Merenda: yogurt 125 g
Cena ore 20:15
Pollo 150 g
MARTEDÌ
Pranzo
Riso 70 g, piselli 100 g
Indicazioni generali
Bere 2 litri di acqua.
Tabella delle equivalenze
Carboidrati: pasta 80 g = riso 80 g`));
  assert.equal(p.kcal, 1800);
  assert.deepEqual(p.slots.map((s) => s.key), ["colazione", "spuntino_mattina", "pranzo", "merenda", "cena"]);
  assert.equal(p.slots.find((s) => s.key === "cena").time, "20:15");
  const lun = p.days[0].meals;
  assert.equal(lun.find((m) => m.slot === "colazione").items[1].alternatives[0].food, "Pane");
  assert.deepEqual(lun.find((m) => m.slot === "pranzo").items.map((i) => i.food), ["Pasta", "Zucchine"]);
  assert.equal(lun.find((m) => m.slot === "merenda").items[0].qty, 125);
  assert.deepEqual(p.days[1].meals.find((m) => m.slot === "pranzo").items.map((i) => i.qty), [70, 100]);
  assert.equal(p.days[2].meals.length, 0);
  assert.deepEqual(p.rules, ["Bere 2 litri di acqua."]);
  assert.equal(p.equivalences[0].options.length, 2);
});

t("piano uguale ogni giorno con opzioni ruotate sulla settimana", () => {
  const p = parsePlanLines(textToLines(`COLAZIONE
Opzione 1: latte 200 ml + biscotti 30 g
Opzione 2: yogurt 125 g + muesli 30 g
PRANZO
Pasta 70 g
CENA
Pesce 200 g`));
  assert.equal(p.days[0].meals[0].items[0].food, "Latte");
  assert.equal(p.days[1].meals[0].items[0].food, "Yogurt");
  assert.equal(p.days[2].meals[0].items[0].food, "Latte");
  assert.equal(p.days[6].meals[2].items[0].qty, 200);
});

t("tabella settimanale (giorni in colonna)", () => {
  const xs = [0, 100, 200, 300, 400, 500, 600, 700];
  const row = (cells, y) => cells.map((t, i) => t && { str: t, x: xs[i], y, w: 60, h: 9 }).filter(Boolean);
  const lines = groupLines([
    ...row(["", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"], 700),
    ...row(["Pranzo", "Pasta 80 g", "Riso 80 g", "Pasta 80 g", "Riso 80 g", "Pasta 80 g", "Riso 80 g", "Pasta 80 g"], 680),
    ...row(["Cena", "Pollo 150 g", "Pesce 200 g", "Uova 2 pz", "", "", "", ""], 660),
  ]);
  const p = parsePlanLines(lines);
  assert.equal(p.days[1].meals.find((m) => m.slot === "pranzo").items[0].food, "Riso");
  assert.equal(p.days[2].meals.find((m) => m.slot === "cena").items[0].unit, "pz");
  assert.equal(p.days[3].meals.length, 1);
});

t("banca dati: alimenti riconosciuti (il nome più specifico vince)", () => {
  const k = (s) => findFood(s)?.key;
  assert.equal(k("Pasta integrale 70 g"), "pasta integrale");
  assert.equal(k("Riso (o pasta di riso 100%)"), "riso");
  assert.equal(k("Burro di arachidi 100%"), "burro di arachidi");
  assert.equal(k("Sgombro (o maccarello) in scatola"), "sgombro in scatola");
  assert.equal(k("Tonno sott'olio sgocciolato"), "tonno sott'olio");
  assert.equal(k("Olio d'oliva extrav."), "olio extravergine");
  assert.equal(k("Fiocchi di mais (cornflakes)"), "cornflakes");
  assert.equal(k("Frutto fresco"), "frutta fresca");
  assert.equal(k("Verdura cotta"), "verdura");
  assert.equal(findFood("Cioccolato fondente"), null);
  for (const f of FOODS) assert.ok(GROUPS[f.group], `gruppo sconosciuto: ${f.key}`);
  assert.equal(Math.round(nutrients({ food: "Pasta", qty: 80, unit: "g" }).kcal), 282);
});

t("sostituzioni: stesso gruppo, grammi ricalcolati, precedenza al piano, preferenze", () => {
  const o = swapOptions({ food: "Pasta integrale", qty: 70, unit: "g" }, {});
  assert.ok(o.length >= 3);
  assert.ok(o.every((x) => findFood(x.food).group === "cereale"), "fuori gruppo");
  assert.equal(o.find((x) => x.food === "Riso").qty, 60); // 70 g × 66 / 80 carboidrati ≈ 58 → 60
  const fish = swapOptions({ food: "Merluzzo", qty: 200, unit: "g" }, {});
  assert.ok(fish.every((x) => findFood(x.food).group === "pesce_bianco"), "il pesce bianco resta pesce bianco");
  const withPlan = swapOptions({ food: "Pasta", qty: 80, unit: "g" }, { plan: { equivalences: [{ group: "Carboidrati", options: [{ food: "Pasta", qty: 80, unit: "g" }, { food: "Pane", qty: 100, unit: "g" }] }] } });
  assert.deepEqual([withPlan[0].food, withPlan[0].qty, withPlan[0].source], ["Pane", 100, "equivalenza"]);
  const noTonno = swapOptions({ food: "Sgombro in scatola", qty: 100, unit: "g" }, { prefs: "niente tonno, grazie" });
  assert.ok(!noTonno.some((x) => /tonno/i.test(x.food)), "preferenze ignorate");
  assert.ok(swapOptions({ food: "Olio extravergine", qty: 10, unit: "g" }, {}).length === 0, "l'olio non si sostituisce");
});

t("ricettario: piatti dagli alimenti del pasto, verdura cruda prima del pasto", () => {
  const meal = { slot: "pranzo", items: [{ food: "Verdura cruda", qty: 100, unit: "g", note: "prima di pranzo" }, { food: "Olio d'oliva extravergine", qty: 10, unit: "g" }, { food: "Pasta integrale", qty: 70, unit: "g" }, { food: "Piselli in scatola", qty: 100, unit: "g" }] };
  const d = dishesFor(meal, { month: 11 });
  assert.equal(d[0].title, "Pasta integrale con piselli");
  assert.match(d[0].recipe[0], /^Prima del pasto: verdura cruda/);
  assert.ok(d.some((x) => /^Minestra/.test(x.title)), "minestra invernale assente");
  assert.ok(!dishesFor(meal, { month: 7 }).some((x) => /^Minestra/.test(x.title)), "minestra in estate");
  assert.match(dishesFor({ slot: "cena", items: [{ food: "Uova", qty: 2, unit: "pz" }, { food: "Zucchine", qty: 200, unit: "g" }] })[0].title, /Frittata al forno con zucchine/);
  assert.match(dishesFor({ slot: "colazione", items: [{ food: "Latte", qty: 200, unit: "ml" }, { food: "Fiocchi d'avena", qty: 40, unit: "g" }] })[0].title, /Porridge/);
});

t("piatti simili e menu della settimana senza AI", () => {
  const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
  const w = localWeek(PLAN, dates);
  assert.equal(w.days.length, 7);
  assert.ok(w.days.every((d) => d.meals.every((m) => m.title && m.items.length)));
  const pranzi = new Set(w.days.map((d) => d.meals.find((m) => m.slot === "pranzo").title));
  assert.ok(pranzi.size >= 2, "nessuna varietà tra i giorni");
  const cena = w.days[0].meals.find((m) => m.slot === "cena");
  const sim = similarDishes(cena, { plan: PLAN, weekday: 1, month: 11 });
  assert.ok(sim.length >= 3);
  assert.ok(sim.some((v) => v.kind === "piano" && /Merluzzo/.test(v.items.map((i) => i.food).join())), "pasto di un altro giorno assente");
  for (const v of sim) for (const it of v.items) { const f = findFood(it.food); if (f) assert.ok(["carne_bianca", "pesce_bianco", "verdura", "frutta", "olio"].includes(f.group) || it.food === "Insalata mista", `gruppo inatteso ${it.food}`); }
});

t("spesa senza AI: reparti, confezioni, voci unite", () => {
  const sh = organizeLocal([{ food: "Uova", qty: 180, unit: "g", uses: 1 }, { food: "Verdura", qty: 700, unit: "g", uses: 7 }, { food: "Verdura cotta", qty: 700, unit: "g", uses: 7 },
    { food: "Bevanda vegetale", qty: 2100, unit: "g", uses: 7 }, { food: "Acqua", qty: 2800, unit: "g", uses: 7 }], { month: 11 });
  const all = sh.sections.flatMap((s) => s.items);
  assert.equal(all.find((i) => i.name === "Uova").buy, "3 uova (circa 60 g l'una)");
  assert.equal(all.filter((i) => /^Verdura/.test(i.name)).length, 1);
  assert.equal(all.find((i) => i.name === "Verdura").need, "1,4 kg");
  assert.equal(all.find((i) => i.name === "Bevanda vegetale").buy, "3 × brick da 1 l");
  assert.ok(!all.some((i) => /acqua/i.test(i.name)));
  assert.equal(sh.sections[0].name, "Frutta e verdura");
});

t("schema a colonne: pasti dentro i giorni, intestazioni unite dall'OCR, celle a capo, attività", () => {
  const W = (str, x, y, w = str.length * 9, h = 14) => ({ str, x, y, w, h });
  const col = (d) => 60 + d * 330; // inizio colonna del giorno d (0 = lunedì)
  const items = [
    // intestazione con riquadri alti (come letta dall'OCR): le celle dei giorni si fondono ("Lunedì Martedì Mercoledì…")
    ...["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"].map((g, i) => W(g, col(i) + 120, -100, g.length * 9, 200)),
    ...[0, 1, 2, 3, 4, 5, 6].flatMap((d) => [
      W("Prima", col(d), -140), W("di", col(d) + 55, -140), W("Pranzo..", col(d) + 80, -140),
      W("Verdura", col(d) + 15, -170), W("Cruda", col(d) + 90, -170), W("100g", col(d) + 150, -170),
      W("Pranzo", col(d), -200),
      W("Sgombro", col(d) + 15, -230), W("O", col(d) + 90, -230), W("Maccarello", col(d) + 105, -230), W("In", col(d) + 210, -230),
      W("Scatola", col(d) + 15, -250), W(`${100 + d * 10}g`, col(d) + 85, -250),
      W("Fette", col(d) + 15, -280), W("Biscottate", col(d) + 65, -280),
      W("Integrali", col(d) + 15, -300), W("30g", col(d) + 100, -300),
      W("Attività", col(d), -340), W("fisica", col(d) + 75, -340),
      W(d % 2 ? "Pausa" : "Corsa", col(d), -370),
    ]),
  ];
  const p = parsePlanLines(groupLines(items));
  for (let d = 0; d < 7; d++) {
    const day = p.days[d];
    assert.deepEqual(day.meals.map((m) => m.slot), ["pre_pranzo", "pranzo"], `giorno ${d + 1}`);
    assert.deepEqual(day.meals[1].items.map((i) => [i.food, i.qty]), [["Sgombro O Maccarello In Scatola", 100 + d * 10], ["Fette Biscottate Integrali", 30]], `giorno ${d + 1}`);
    assert.equal(p.activities[d + 1], d % 2 ? "Pausa" : "Corsa");
  }
  assert.deepEqual(p.slots.map((s) => s.name), ["Prima di pranzo", "Pranzo"]);
});

t("dispensa: copre tutto, in parte o «sempre in casa»", () => {
  const r = applyPantry([{ food: "Olio extravergine", qty: 140, unit: "g" }, { food: "Pasta integrale", qty: 560, unit: "g" }, { food: "Zucchine", qty: 1400, unit: "g" }],
    { "olio extravergine": { food: "Olio", qty: null, unit: "g" }, "pasta integrale": { food: "Pasta integrale", qty: 500, unit: "g" } });
  assert.deepEqual(r.items.map((i) => [i.food, i.qty]), [["Pasta integrale", 60], ["Zucchine", 1400]]);
  assert.deepEqual(r.covered.map((i) => i.food), ["Olio extravergine", "Pasta integrale"]);
});

t("cucina anticipata: cereali, verdure, frutta a guscio, pesce da congelare", () => {
  const day = (riso, pesce) => ({ meals: [{ slot: "pranzo", items: [{ food: "Riso basmati", qty: riso, unit: "g" }, { food: "Verdura cotta", qty: 100, unit: "g" }] },
    { slot: "merenda", items: [{ food: "Frutta a guscio", qty: 20, unit: "g" }] }, { slot: "cena", items: [{ food: pesce, qty: 200, unit: "g" }] }] });
  const w = { days: [day(70, "Merluzzo"), day(80, "Orata"), day(70, "Merluzzo"), day(70, "Merluzzo"), day(70, "Merluzzo"), day(70, "Merluzzo"), day(70, "Merluzzo")] };
  const p = prepPlan(w, { people: 1 });
  assert.equal(p.length, 2);
  assert.match(p[0].tasks[0], /^Cuoci 220 g \(a crudo\) di riso basmati/);
  assert.ok(p[0].tasks.some((t) => /300 g di verdure/.test(t)));
  assert.ok(p[0].tasks.some((t) => /3 × 20 g/.test(t)));
  assert.ok(p[0].tasks.some((t) => /congela \(mar: orata 200 g; mer: merluzzo 200 g\)/.test(t)));
  assert.match(p[1].tasks[0], /280 g/);
});

t("diario: stato dei pasti, aderenza, peso, riepilogo e CSV", () => {
  const dates = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
  const ctx = { weeks: {}, plan: PLAN };
  const d = {};
  Diary.setStatus(d, "2026-11-30", "colazione", "done");
  Diary.setStatus(d, "2026-11-30", "pranzo", "done");
  Diary.setStatus(d, "2026-11-30", "cena", "swap", "pizza con amici");
  Diary.setStatus(d, "2026-12-01", "colazione", "skip");
  Diary.setStatus(d, "2026-12-01", "pranzo", "done");
  Diary.setStatus(d, "2026-12-01", "pranzo", "done"); // stesso stato: annulla
  Diary.setWeight(d, "2026-11-30", 72.4);
  Diary.setWeight(d, "2026-12-01", 72.1);
  const st = Diary.stats(d, dates, ctx, "2026-12-01");
  assert.deepEqual([st.planned, st.done, st.skip, st.swap, st.unmarked, st.adherence], [6, 2, 1, 1, 2, 50]);
  const txt = Diary.summaryText(d, dates, ctx, { today: "2026-12-01", slotName: (k) => k });
  assert.match(txt, /Aderenza al piano \(sui pasti segnati\): 50%/);
  assert.match(txt, /variazione -0,3 kg/);
  assert.match(txt, /cena: sostituito \(pizza con amici\)/);
  const rows = Diary.csv(d, dates.slice(0, 2), ctx).split("\n");
  assert.equal(rows[0], "data;pasto;piatto previsto;stato;nota;peso_kg");
  assert.ok(rows.some((r) => r.startsWith('2026-11-30;"cena"') && r.includes("Sostituito") && r.includes("pizza")));
  assert.ok(rows.some((r) => r === "2026-11-30;;;;;72,4"));
});

t("promemoria: avviso negli eventi .ics e notifiche del giorno", () => {
  const w = weekFor(weekDates(mondayOf(new Date(2026, 11, 3))));
  const ics = buildIcs(PLAN, w, 30, 15);
  assert.equal((ics.match(/BEGIN:VALARM/g) ?? []).length, 21);
  assert.match(ics, /TRIGGER:-PT15M/);
  assert.ok(!buildIcs(PLAN, w).includes("VALARM"), "nessun avviso se disattivato");
  const r = remindersFor(PLAN, w.days[0], new Date(2026, 10, 30, 12, 0), 10);
  assert.deepEqual(r.map((x) => [x.slot, x.at.getHours(), x.at.getMinutes()]), [["pranzo", 12, 50], ["cena", 19, 50]]);
  assert.match(r[0].title, /^Pranzo alle 13:00/);
  assert.match(r[0].body, /Pasta integrale 80 g/);
});

t("nozioni: una al giorno, con fonte ufficiale", () => {
  assert.ok(TIPS.length >= 30);
  for (const x of TIPS) { assert.ok(x.t && x.b && x.s?.[0]); assert.match(x.s[1], /^https:\/\/(www\.who\.int|www\.crea\.gov\.it|www\.efsa\.europa\.eu|nutritionsource\.hsph\.harvard\.edu|www\.wcrf\.org)\//); }
  assert.equal(tipOfDay(new Date(2026, 0, 1)).i, 1);
  assert.notEqual(tipOfDay(new Date(2026, 0, 1)).t, tipOfDay(new Date(2026, 0, 2)).t);
});

t("notizie: solo fonti ammesse e temi di nutrizione", () => {
  const item = (title, src, host, date = "Mon, 30 Nov 2026 10:00:00 GMT") => `<item><title>${title} - ${src}</title><link>https://news.google.com/rss/articles/x${title.length}</link><pubDate>${date}</pubDate><source url="https://${host}">${src}</source></item>`;
  const xml = `<rss><channel>${[
    item("Dieta mediterranea e salute: le nuove evidenze scientifiche", "ISS", "www.iss.it"),
    item("Sorveglianza delle infezioni respiratorie acute in Italia", "ISS", "www.iss.it"),
    item("Ultra-processed food and cardiovascular risk in adults", "NIH", "pubmed.ncbi.nlm.nih.gov"),
    item("Dieta e salute secondo un blog qualsiasi di benessere", "Blog", "www.blogqualsiasi.it"),
    item("Diet quality of farm workers and cropland expansion", "Nature", "www.nature.com"),
  ].join("")}</channel></rss>`;
  const r = parseFeed(xml, "it");
  assert.deepEqual(r.map((x) => x.title), ["Dieta mediterranea e salute: le nuove evidenze scientifiche", "Ultra-processed food and cardiovascular risk in adults"]);
  assert.equal(r[0].source, "Istituto Superiore di Sanità");
  assert.equal(r[1].source, "NIH");
  assert.equal(pick([{ ...r[0], date: "2020-01-01T00:00:00Z" }]).length, 0, "notizie troppo vecchie escluse");
});

t("dolci: dosi per persone, pezzi, moltiplica e dividi", () => {
  const r = Sweets.BASE.find((x) => x.name === "Cantucci");
  assert.deepEqual(["dolce", "salato", "menu"].map((k) => Sweets.BASE.filter((x) => Sweets.kindOf(x) === k).length), [7, 7, 1]);
  assert.equal(Sweets.basePeople(r), 30);
  const f = (v) => Sweets.factorOf(r, v);
  assert.equal(f({}), 1);
  assert.equal(f({ mode: "people", people: 15 }), 0.5);
  assert.equal(f({ mode: "people", people: 15, per: 8 }), 1);
  assert.equal(f({ mode: "pieces", pieces: 240 }), 2);
  assert.equal(f({ mode: "mult", op: "x", n: 1.5 }), 1.5);
  assert.equal(f({ mode: "mult", op: "/", n: 4 }), 0.25);
  assert.equal(f({ mode: "mult", op: "/", n: 0 }), 1);
  const cake = { ...r, yield: 8, yieldUnit: "persone", per: 1 };
  assert.equal(Sweets.factorOf(cake, { mode: "people", people: 4 }), 0.5);
  const half = Object.fromEntries(Sweets.scale(r, 0.5).map((i) => [i.food, i]));
  assert.equal(Sweets.qtyText(half.Zucchero), "225 g");
  assert.equal(Sweets.qtyText(half.Uova), "1½");
  assert.equal(Sweets.eggHint(half.Uova), "≈ 75 g di uovo sbattuto");
  assert.equal(Sweets.qtyText(half.Sale), "q.b.");
  assert.equal(Sweets.qtyText(half.Liquore), "1½ cucchiai");
  assert.equal(r.ingredients[0].qty, 450, "la ricetta base non deve cambiare");
  assert.equal(Sweets.qtyText({ qty: 0.25, unit: "cucchiaino" }), "¼ cucchiaino");
});

t("dolci: ricette salvate, eliminate e unione tra dispositivi", () => {
  const id = Sweets.BASE[0].id;
  const total = Sweets.BASE.length;
  assert.equal(Sweets.allRecipes({}).length, total);
  assert.equal(Sweets.allRecipes({ [id]: { id, deleted: true, t: 1 } }).length, total - 1);
  assert.ok(Sweets.allRecipes({ [id]: { ...Sweets.BASE[0], name: "Cantucci di casa", t: 1 } }).some((r) => r.name === "Cantucci di casa"));
  const m = Sync.merge({ sweets: { t: 5, v: { a: { id: "a", name: "A", t: 5 }, b: { id: "b", name: "vecchia", t: 1 } } } }, { sweets: { t: 4, v: { b: { id: "b", name: "nuova", t: 4 } } } });
  assert.deepEqual([m.doc.sweets.v.a.name, m.doc.sweets.v.b.name], ["A", "nuova"]);
});

t("Bimby: velocità e senso delle lame scritti nella ricetta", () => {
  const items = [{ food: "Latte", qty: 300, unit: "g", text: "300 g" }], set = (x) => Bimby.plan({ items, steps: [x], baking: [] }).cards.at(-1);
  const c = set("Scaldare il latte a 90°C per 5 minuti a velocità 1,5 antiorario");
  assert.deepEqual([c.set.speed, c.set.reverse, c.est.includes("speed")], [1.5, true, false]);
  assert.ok(!set("Scaldare il latte a 90°C per 5 minuti").set.reverse);
  assert.equal(set("Scaldare il latte a 90°C a vel. soft").set.speed, "Soft");
});
t("tempi: preparazione e totale, intervalli, stime, cotture, tempi scritti a mano", () => {
  const t = (steps, x = {}) => Time.recipeTime({ steps, ...x }), part = (r, k) => r.parts.find((p) => p[0] === k)?.slice(1).join("-");
  const g = t(["Scaldare il latte a 40°C", "Pastorizzare a 85°C per un paio di minuti", "Abbattere a +4°C e far maturare in frigorifero da 6 a 12 ore", "Mantecare in gelatiera", "Conservare in freezer per 2 settimane"]);
  assert.deepEqual([part(g, "Maturazione"), part(g, "Raffreddamento"), part(g, "Mantecazione"), part(g, "Congelamento")], ["360-720", "30-30", "35-35", undefined]);
  assert.match(Time.totalText(g), /^da 7 h/);
  const b = t([], { baking: [{ temp: "175", time: "20" }, { temp: "160", time: "12/15" }], ingredients: [1, 2, 3, 4] });
  assert.deepEqual([part(b, "Cottura"), b.prep], ["32-35", 22]);
  assert.equal(part(t(["Cuocere in forno a 180°C per 30 minuti"], { baking: [{ temp: "180", time: "30" }] }), "Cottura"), "30-30"); // non contata due volte
  assert.equal(part(t(["Mescolare farina e lievito", "Unire le uova"]), "Lievitazione"), undefined);
  assert.equal(part(t(["Lasciare in infusione una notte", "Mescolare qualche minuto ogni 30 minuti"]), "Infusione"), "480-720");
  assert.equal(part(t(["Pacossare e servire con roast beef (52°C x 3 ore)"]), "Cottura"), undefined);
  assert.equal(t([]), null);
  assert.ok(t(["Preparare il gelato seguendo la ricetta nel capitolo"]).sub);
  const own = t(["Mescolare"], { time: { prep: 20, total: 90 } });
  assert.deepEqual([own.prep, Time.totalText(own), own.est], [20, "1 h 30 min", false]);
  assert.deepEqual(["90", "1 h 30", "1:30", "2 ore", "45 min", "", "boh"].map(Time.parseDuration), [90, 90, 90, 120, 45, null, NaN]);
  assert.deepEqual([12, 47, 60, 435, 1500, 5000].map(Time.durationText), ["12 min", "45 min", "1 h", "7 h 15 min", "25 h", "3 giorni"]);
});
t("ricettario in Markdown: pesi, colonne unite, gruppi, paragrafi, dati mancanti ripresi dal PDF", () => {
  const md = ["# Ricette Sorbetto", "", "## Prova finta [new] (p. 12)", "", "_Tipo di preparazione: Sorbetto · Temperatura di servizio: -12 °C · Calorie: Solidi Totali_", "", "109", "", "kcal", "",
    "| Ingredienti | 500 g | 750 g | 1’000 g | 5’000 g |", "|---|---|---|---|---|", "| Acqua | 850.00 | 1’275.00 | 1’700.50 | 8’500.00 |", "| Burro (+1 foglia ogni 10g) | 24.50 | 36.80 | 49.10 | 245.30 |", "",
    "**Preparazione**", "", "*Per il condimento*", "- 2 limoni", "Scaldare tutto e filtrare. Per il sorbetto", "", "- Unire le polveri", "- Mantecare", "Idea: servire freddo.", "",
    "## Colonne unite (p. 13)", "", "| Ingredienti 500 g | 1’000 g | 5’000 g |", "|---|---|---|", "| Zucchero 10.00 | 20.00 | 100.00 |", "", "**Preparazione**", "", "- Mescolare", "",
    "## Senza dosi (p. 14)", "", "| Ingredienti | 500 g | 1’000 g |", "|---|---|---|", "", "**Preparazione**", "", "- Mescolare", "", "# Gelato da mordere", "", "## Cialda Descrizione & Disegno (p. 15)", "", "**Ingredienti (per 10 cialde)**", "", "- 100 g di farina", "- 1 g di sale", "", "**Preparazione**", "", "- Far cuocere"].join("\n");
  assert.ok(isMarkdownBook(md)); assert.ok(!isMarkdownBook("# Appunti\n\n- latte"));
  const [a, b, c, d, ...rest] = parseMarkdownBook(md);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.id, a.name, a.cat, a.yield, a.kcal, a.serve, a.notes], ["gp-sorbetto-prova-finta", "Prova finta", "Sorbetto", 1000, 109, "-12", "Idea: servire freddo."]);
  assert.deepEqual(a.ingredients.map((i) => [i.food, i.qty]), [["Acqua", 1700.5], ["Burro (+1 foglia ogni 10g)", 49.1]]);
  assert.deepEqual(a.steps, ["Per il condimento: 2 limoni", "Scaldare tutto e filtrare.", "Per il sorbetto: unire le polveri", "Mantecare"]);
  assert.deepEqual([b.ingredients[0].food, b.ingredients[0].qty, b.yield], ["Zucchero", 20, 1000]);
  assert.deepEqual([d.name, d.cat, d.notes, d.ingredients.map((i) => i.qty).join(), d.steps[0]], ["Cialda", "Gelato da mordere", "Dosi: per 10 cialde.", "100,1", "Far cuocere"]);
  const m = mergeBook([{ ...c, author: "Tizia", notes: "Introduzione", ingredients: b.ingredients }], [a, c]);
  assert.deepEqual([m.length, m[1].author, m[1].notes, m[1].ingredients.length], [2, "Tizia", "Introduzione", 1]);
});
t("ricettario: tabelle dei pesi, nomi su due righe, elenchi, autori, capitoli senza ricette", () => {
  const L = (h, x, text) => ({ h, cells: [{ x, text }], text }), foot = (n) => L(12, 34, `Gelato Project v0.1 ${n} www.cucina.li`);
  const pages = [
    [L(12, 34, "Introduzione"), L(32, 34, "Attrezzi"), L(22, 34, "Ingredienti"), L(12, 45, "• 1 frigorifero"), foot(1)],
    [L(12, 34, "Ricette Sorbetto"), L(32, 34, "Prova molto"), L(32, 34, "lunga [new]"), L(12, 38, "Tipo di preparazione: Sorbetto Zuccheri 20%"), L(12, 38, "Temperatura di servizio -12 °C Altri Solidi 1%"), L(12, 38, "Calorie 109 kcal Solidi Totali 2%"),
      L(12, 38, "Ingredienti 1’000 g 500 g 1’000 g 5’000 g"), L(12, 38, "Formaggio (o altro"), L(12, 200, "300.00 150.00 300.00 1’500.00"), L(12, 38, "formaggio fresco)"), L(12, 38, "Acqua 1’700.50 850.20 1’700.50 8’502.50"),
      L(12, 34, "Per la variegatura"), L(12, 45, "• 50 g di miele"), L(22, 34, "Preparazione"), L(12, 34, "Consiglio di procedere a freddo e di"), L(12, 34, "aspettare."), L(12, 45, "• Unire tutto e"), L(12, 63, "mescolare"), L(12, 34, "Per finire"), L(12, 45, "• Servire"), foot(2)],
    [L(12, 34, "Ricette d’Autore"), L(32, 34, "Tizia Prova"), L(12, 34, "Biografia."), foot(3)],
    [L(12, 34, "Ricette d’Autore"), L(22, 34, "Gelato finto"), L(12, 38, "Ingredienti 500 g 1’000 g"), L(12, 38, "Latte 500.00 1’000.00"), L(12, 34, "Procedimento"), L(12, 45, "• Mantecare"), foot(4)],
  ];
  assert.ok(isCookbook(pages)); assert.ok(!isCookbook([[L(12, 0, "Piano dieta")]]));
  const [a, b, ...rest] = parseCookbook(pages);
  assert.equal(rest.length, 0);
  assert.deepEqual([a.name, a.cat, a.yield, a.yieldUnit, a.kcal, a.serve, a.id], ["Prova molto lunga", "Sorbetto", 1000, "g", 109, "-12", "gp-sorbetto-prova-molto-lunga"]);
  assert.deepEqual(a.ingredients.map((i) => [i.food, i.qty, i.note]), [["Formaggio (o altro formaggio fresco)", 300, ""], ["Acqua", 1700.5, ""], ["Miele", 50, "per la variegatura"]]);
  assert.deepEqual(a.steps, ["Unire tutto e mescolare", "Per finire: servire"]);
  assert.equal(a.notes, "Consiglio di procedere a freddo e di aspettare.");
  assert.deepEqual([b.name, b.author, b.ingredients[0].qty, b.steps], ["Gelato finto", "Tizia Prova", 1000, ["Mantecare"]]);
  // nell'elenco: si personalizza, si elimina, si ripristina; ricerca su più parole
  assert.equal(Sweets.allRecipes({ [b.id]: { ...b, name: "Mio" } }, [a, b]).filter((r) => r.kind === "gelato").map((r) => r.name).sort().join(), "Mio,Prova molto lunga");
  assert.equal(Sweets.findRecipe(a.id, { [a.id]: { id: a.id, deleted: true } }, [a, b]), undefined);
  assert.deepEqual(Sweets.search([a, b], "miele prova").map((r) => r.name), ["Prova molto lunga"]);
  const m = Sync.merge({ book: { t: 5, v: { recipes: [a] } } }, { book: { t: 9, v: null } });
  assert.equal(m.doc.book.v, null);
});

t("cucina guidata: tempi, temperature, ingredienti del passaggio, cotture, immagini", () => {
  const T = (s) => { const i = Cook.stepInfo(s); return [i.temps.join(), i.times.map((x) => `${x.label}=${x.sec}`).join()]; };
  assert.deepEqual(T("Pastorizzare a 85°C per 2 minuti"), ["85°", "2 min=120"]);
  assert.deepEqual(T("in frigorifero da 6 a 12 ore"), ["", "6–12 h=21600"]);
  assert.deepEqual(T("a 45–50 °C per un paio di minuti"), ["45–50°", "2 min=120"]);
  assert.deepEqual(T("ca. 2 min e 30 sec a -6/-8°C"), ["−6 / −8°", "2 min 30 sec=150"]);
  assert.deepEqual(T("frullare per 1 secondo, poi un minuto"), ["", "1 sec=1,1 min=60"]);
  assert.deepEqual(T("Riposa mezz'ora"), ["", "30 min=1800"]);
  assert.deepEqual(T("Aggiungi 2 uova e 100 g di zucchero"), ["", ""]);
  const items = ["Latte Intero", "Latte in Polvere Magro", "Saccarosio", "Neutro", "Pasta di pistacchio", "Uova"].map((food) => ({ food }));
  const M = (s) => Cook.mentioned(s, items).map((k) => items[k].food).join("|");
  assert.equal(M("Unire le polveri"), "Latte in Polvere Magro|Saccarosio|Neutro");
  assert.equal(M("Scaldare il latte"), "Latte Intero");
  assert.equal(M("Unire tutti gli ingredienti tranne la pasta di pistacchio e frullare"), "Latte Intero|Latte in Polvere Magro|Saccarosio|Neutro|Uova");
  assert.equal(M("Aggiungere un uovo"), "Uova"); assert.equal(M("Mantecare in gelatiera"), "");
  assert.deepEqual(Cook.withBaking([], [{ temp: "180", time: "12" }]), ["Cuocere in forno a 180°C per 12 minuti"]);
  assert.equal(Cook.withBaking(["Cuocere in forno a 160°C"], [{ temp: "160", time: "10" }]).length, 1);
  assert.deepEqual([Cook.foodIcon("Latte in polvere"), Cook.foodIcon("Uova"), Cook.foodIcon("Xyz"), Cook.dishIcon("Lasagne radicchio e provola")], ["🥛", "🥚", "", "🍝"]);
});

t("menù: piatti collegati, dosi senza numero di persone, somma degli ingredienti", () => {
  const m = Sweets.BASE.find((r) => r.kind === "menu"), by = (id) => Sweets.BASE.find((r) => r.id === id);
  assert.equal(m.dishes.length, 8);
  assert.ok(m.dishes.every((d) => by(d.id)?.name === d.name), "piatto senza ricetta");
  assert.equal(Sweets.factorOf(m, { mode: "people", people: 4 }), 1, "senza persone note non si può calcolare per persona");
  assert.equal(Sweets.factorOf(m, { mode: "mult", op: "x", n: 2 }), 2);
  // le ricette dei piatti non superano mai la lista del menù
  const sum = Sweets.sumIngredients(m.dishes.map((d) => by(d.id)));
  for (const i of sum) { const t = m.ingredients.find((x) => x.food === i.food && x.unit === i.unit); if (i.qty != null) assert.ok(t && i.qty <= t.qty, `${i.food}: ${i.qty} > ${t?.qty}`); }
  assert.equal(sum.find((i) => i.food === "Latte").qty, 3520);
  assert.deepEqual(Sweets.sumIngredients([{ ingredients: [{ food: "Sale", qty: null, unit: "" }] }, { ingredients: [{ food: "sale", qty: 5, unit: "g" }, { food: "Uova", qty: 1, unit: "pz" }] }, { ingredients: [{ food: "Uova", qty: 2, unit: "pz" }] }]).map((i) => [i.food, i.qty]), [["sale", 5], ["Uova", 3]]);
});

t("dolci: elenco di ingredienti incollato", () => {
  assert.deepEqual(Sweets.parseText("Farina 300 g\n- 2 uova\n\n1/2 cucchiaino di sale\nVaniglia q.b.").map((i) => [i.food, i.qty, i.unit]),
    [["Farina", 300, "g"], ["Uova", 2, "pz"], ["Sale", 0.5, "cucchiaino"], ["Vaniglia", null, ""]]);
});

// test asincroni (crittografia)
const ta = async (name, fn) => { await fn(); n++; console.log(`✓ ${name}`); };
await ta("dolci: importazione da Excel, formule comprese", async () => {
  const buf = await readFile(new URL("./dolci.xlsx", import.meta.url));
  const { recipes } = await Sweets.importXlsx(buf);
  assert.deepEqual(recipes.map((r) => [r.name, r.yield]), [["Torta di prova", 24], ["Muffin", 40], ["Menù", null]]);
  assert.deepEqual(recipes[0].ingredients.map((i) => [i.food, i.qty, i.unit]), [["Farina", 450, "g"], ["Uova", 3, "pz"], ["Sale", null, ""], ["Miele", 2, "cucchiaio"]]);
  assert.deepEqual(recipes[0].baking, [{ temp: "180", time: "35" }]);
  assert.deepEqual(recipes[1].baking, [{ temp: "200", time: "18/20" }]);
  assert.equal(recipes[1].ingredients[1].unit, "ml");
  assert.deepEqual(await Sweets.importXlsx(buf, recipes), { recipes: [], skipped: 3 });
  assert.deepEqual(recipes[2].dishes.map((d) => d.name), ["Crostini", "Salame + formaggio", "Torta di prova"]);
  assert.deepEqual(recipes[2].ingredients.map((i) => [i.food, i.qty, i.unit, i.note]), [["Pane", 2, "pz", ""], ["Stracchino", 300, "g", "più q.b."], ["Latte", 1100, "ml", ""], ["Radicchio", null, "", ""]]);
  await assert.rejects(Sweets.importXlsx(new TextEncoder().encode("non è un excel, solo testo qualunque").buffer), /xlsx/);
});
await ta("sincronizzazione: chiave, cifratura compressa, unione dato per dato", async () => {
  const k = Sync.newKey();
  assert.ok(Sync.validKey(k) && /^[A-Z2-9]{5}(-[A-Z2-9]{5}){4}$/.test(k));
  assert.ok(!Sync.validKey("ABCDE-12345"));
  const a = await Sync.derive(k), b = await Sync.derive(k.toLowerCase().replace(/-/g, " "));
  assert.equal(a.id, b.id);
  assert.match(a.id, /^[a-f0-9]{64}$/);
  const doc = { plan: { t: 5, v: PLAN }, weeks: { t: 1, v: { "2026-11-30": weekFor(["2026-11-30"]) } } };
  const box = await Sync.seal(doc, a.key);
  assert.ok(box.ct.startsWith("z:"), "dati non compressi");
  assert.ok(!box.ct.includes("Pasta"), "dati in chiaro");
  assert.deepEqual(await Sync.unseal(box, b.key), doc);
  await assert.rejects(Sync.unseal(box, (await Sync.derive(Sync.newKey())).key));
  // unione: sezioni per ora di modifica, diario per giorno, menu per settimana
  const local = { plan: { t: 10, v: "A" }, diary: { t: 3, v: { "2026-12-01": { t: 5, weight: 70 }, "2026-12-02": { t: 9, weight: 71 } } },
    weeks: { t: 2, v: { w1: { createdAt: "2026-11-01" }, w2: { createdAt: "2026-11-08", changedAt: "2026-11-10" } } } };
  const remote = { plan: { t: 20, v: "B" }, diary: { t: 4, v: { "2026-12-01": { t: 8, weight: 69 }, "2026-12-03": { t: 1, weight: 72 } } },
    weeks: { t: 3, v: { w1: { createdAt: "2026-11-05" }, w2: { createdAt: "2026-11-08" } } }, pantry: { t: 1, v: { olio: {} } } };
  const m = Sync.merge(local, remote);
  assert.equal(m.doc.plan.v, "B");
  assert.deepEqual(Object.keys(m.doc.diary.v).sort(), ["2026-12-01", "2026-12-02", "2026-12-03"]);
  assert.equal(m.doc.diary.v["2026-12-01"].weight, 69);
  assert.equal(m.doc.weeks.v.w1.createdAt, "2026-11-05");
  assert.equal(m.doc.weeks.v.w2.changedAt, "2026-11-10");
  assert.ok(m.doc.pantry && m.pull && m.push);
  assert.deepEqual([Sync.merge(m.doc, m.doc).pull, Sync.merge(m.doc, m.doc).push], [false, false]);
});

t("Bimby: passaggi tradotti, ingredienti al momento giusto, limiti dell'apparecchio, correzioni", () => {
  const I = (l) => l.map(([food, qty, unit]) => ({ food, qty, unit, text: qty == null ? "q.b." : `${qty} ${unit}` }));
  const base = [["Latte intero", 600, "g"], ["Panna", 100, "g"], ["Saccarosio", 120, "g"], ["Neutro", 4, "g"], ["Nocciole tostate", 80, "g"]];
  const steps = ["Unire le polveri (zuccheri, neutro)", "Scaldare il latte e aggiungere la panna a ca. 40°C", "Aggiungere le polveri quando arrivano a ca. 45°C", "Senza smettere di mescolare, pastorizzare a 85°C per 2 minuti", "Far maturare in frigorifero 6 ore", "Aggiungere le nocciole e frullare bene", "Mantecare in gelatiera"];
  const items = (k) => I(base.map(([f, q, u]) => [f, q * k, u])), p = Bimby.plan({ items: items(1), steps });
  const on = p.cards.filter((c) => c.set);
  assert.deepEqual(on.map((c) => c.how), ["polveri", "scalda", "unisci", "scalda", "unisci", "mantieni", "frulla"]);
  assert.deepEqual(on.map((c) => c.add.map((a) => a.food).join("+")), ["Saccarosio+Neutro", "Latte intero", "Panna", "", "Polveri già mescolate", "", "Composto preparato prima+Nocciole tostate"]);
  assert.deepEqual([on[1].set.temp, on[3].set.temp, on[5].set.temp, on[6].set.temp ?? null], [40, 45, 85, null]);
  assert.ok(on[5].set.time > 120 && on[5].est.includes("time") && !on[5].est.includes("temp"));
  assert.deepEqual(p.cards.filter((c) => c.where === "fuori").length, 2); assert.deepEqual(p.warn, []);
  // limiti: mai lame veloci con il calore, farfalla fino a 4, temperature impostabili
  assert.deepEqual(Bimby.clamp({ time: 60, temp: 83, speed: 9 }), { time: 60, temp: 85, speed: 6 });
  assert.equal(Bimby.clamp({ time: 60, speed: 7, acc: "Farfalla" }).speed, 4);
  assert.equal(Bimby.clamp({ time: 60, temp: 180, speed: 1 }).temp, 120);
  assert.equal(Bimby.setText({ time: 90, temp: 100, speed: "Soft", reverse: true }), "1 min 30 sec/100°C/antiorario/vel. Soft");
  // oltre la capienza: tutto ripetuto, dosi divise
  const big = Bimby.plan({ items: items(4), split: (k) => items(4 / k), steps });
  assert.equal(big.batches, 2); assert.match(big.warn[0], /2 volte/); assert.equal(big.cards.find((c) => c.how === "scalda").add[0].qty, "1200 g");
  // correzione dell'utente, legata al testo del passaggio e sempre entro i limiti
  const key = on[5].key, fx = Bimby.plan({ items: items(1), steps }, { [key]: { time: 600, temp: 90, speed: 8, reverse: true } }).cards.find((c) => c.key === key);
  assert.ok(fx.fixed && !fx.est.length); assert.deepEqual([fx.set.time, fx.set.temp, fx.set.speed, fx.set.reverse], [600, 90, 6, true]);
  assert.equal(new Set(p.cards.map((c) => c.key)).size, p.cards.length);
  // forno e gelatiera restano fuori; ciò che manca si segnala
  const q = Bimby.plan({ items: I([["Farina", 200, "g"], ["Miele", 30, "g"]]), steps: ["Impastare la farina", "Cuocere in forno a 180°C per 20 minuti"] });
  assert.deepEqual(q.cards.map((c) => c.where), ["bimby", "fuori"]); assert.match(q.warn[0], /Miele 30 g/);
  // senza preparazione: impasto di farina e burro come suggerimento, il resto resta vuoto
  const d = Bimby.plan({ items: I([["Farina", 750, "g"], ["Burro", 400, "g"], ["Mandorle", 60, "g"]]), steps: [], baking: [{ temp: "180", time: "12" }] });
  assert.ok(d.suggested && d.cards[0].add[0].qty === "375 g" && d.cards[1].set.reverse && /180/.test(d.cards.at(-1).text));
  assert.ok(Bimby.plan({ items: I([["Salame", 1, "pz"]]), steps: [], baking: [] }).empty);
  // pasto: verdure tagliate che entrano in cottura, pezzi mescolati in antiorario
  const m = Bimby.plan({ items: I([["Zucchine", 200, "g"], ["Ceci", 150, "g"]]), steps: ["Lava e taglia zucchine; cuoci in padella con un mestolo d'acqua.", "Aggiungi ceci e scalda 5 minuti."] });
  assert.ok(m.cards.find((c) => c.how === "cuoci").add[0].food === "Zucchine" && m.cards.filter((c) => c.set).every((c) => c.set.reverse));
  assert.equal(Bimby.stepCopy(on[2]), "Aggiungere la panna a circa 40°C. Aggiungere: 100 g panna. 20 sec/vel. 3");
  assert.equal(Bimby.stepCopy({ text: "Unire", add: [{ food: "Zucchero", qty: "225 g" }, { food: "Uova", qty: "3 in 2 volte" }, { food: "Sale", qty: "q.b." }] }), "Unire. Aggiungere: 225 g zucchero, uova (3 in 2 volte), sale q.b.");
  assert.equal(Bimby.stepCopy(p.cards.at(-1)), "Mantecare in gelatiera.");
  assert.match(Bimby.shareText("Prova", "Dosi: 1", items(1), p), /1\. Unire le polveri[\s\S]*Fuori dal Bimby: Mantecare/);
});

t("lista condivisa: link, unione di spunte e articoli aggiunti", () => {
  const k = Sync.newKey();
  const url = shareUrl(k, "https://rickbortcost.github.io/KitchenBort/?x=1#altro");
  assert.equal(url, `https://rickbortcost.github.io/KitchenBort/#lista=${Sync.normKey(k)}`);
  assert.equal(keyFromHash(new URL(url).hash), Sync.normKey(k));
  assert.equal(keyFromHash("#lista=CORTA"), null);
  const owner = { listT: 10, sections: [{ name: "Frutta", items: [{ name: "Mele" }] }], checked: { Mele: { v: false, t: 5 } }, extra: {} };
  const guest = { listT: 10, sections: owner.sections, checked: { Mele: { v: true, t: 8 } }, extra: { Pane: { name: "Pane", t: 9 } } };
  const m = mergeList(owner, guest);
  assert.equal(m.checked.Mele.v, true);
  assert.ok(m.extra.Pane);
  const regenerated = { ...owner, listT: 20, sections: [{ name: "Verdura", items: [{ name: "Zucchine" }] }], checked: {} };
  assert.equal(mergeList(m, regenerated).sections[0].name, "Verdura");
  assert.ok(mergeList(m, regenerated).extra.Pane, "gli articoli aggiunti restano");
});

console.log(`${n} test superati`);
