// Test della logica senza browser. Uso: node tests/unit.mjs
import assert from "node:assert/strict";
import { mondayOf, weekDates, weekdayOf, basicWeek, aggregate, prettyQty, buildIcs, gcalUrl, normFood } from "../site/logic.js";
import { extractJson } from "../site/ai.js";
import { PLAN, weekFor } from "./fixtures.mjs";
import { parsePlanLines, textToLines, parseItem, groupLines } from "../site/pdfplan.js";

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

console.log(`${n} test superati`);
