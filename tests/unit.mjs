// Test della logica senza browser. Uso: node tests/unit.mjs
import assert from "node:assert/strict";
import { mondayOf, weekDates, weekdayOf, basicWeek, aggregate, prettyQty, buildIcs, gcalUrl, normFood } from "../site/logic.js";
import { extractJson } from "../site/ai.js";
import { PLAN, weekFor } from "./fixtures.mjs";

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

console.log(`${n} test superati`);
