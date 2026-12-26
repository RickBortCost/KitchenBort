// Logica senza AI: date, menu di base dal piano, somma degli ingredienti, calendario .ics e link Google Calendar.

const pad = (n) => String(n).padStart(2, "0");
export const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseIso = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export function mondayOf(d = new Date()) {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
export function weekDates(monday) {
  return Array.from({ length: 7 }, (_, i) => { const x = new Date(monday); x.setDate(x.getDate() + i); return isoDate(x); });
}
export const weekdayOf = (iso) => ((parseIso(iso).getDay() + 6) % 7) + 1; // 1 = lunedì
export const dayName = (iso, opt = { weekday: "long", day: "numeric", month: "long" }) => parseIso(iso).toLocaleDateString("it-IT", opt);

// Menu di base: gli alimenti del piano per ciascun giorno, senza ricette
export function basicWeek(plan, dates) {
  return {
    source: "plan",
    days: dates.map((date) => {
      const d = plan.days?.find((x) => x.weekday === weekdayOf(date));
      return {
        date,
        meals: (d?.meals ?? []).map((m) => ({
          slot: m.slot,
          title: m.items.map((i) => i.food).join(", ") || slotLabel(plan, m.slot),
          items: m.items.map((i) => ({ food: i.food, qty: i.qty, unit: i.unit })),
          recipe: [],
          prep_min: 0,
          tips: [m.note, ...m.items.filter((i) => i.alternatives?.length).map((i) => `${i.food} sostituibile con ${i.alternatives.map((a) => `${a.food}${a.qty != null ? ` ${a.qty} ${a.unit}` : ""}`).join(" o ")}`)].filter(Boolean).join(". "),
        })),
      };
    }),
  };
}

export const slotLabel = (plan, key) => plan?.slots?.find((s) => s.key === key)?.name ?? key;
export const slotTime = (plan, key) => {
  const t = plan?.slots?.find((s) => s.key === key)?.time ?? "";
  return /^\d{1,2}:\d{2}$/.test(t) ? t.padStart(5, "0") : "12:00";
};
export function sortMeals(plan, meals) {
  const order = new Map((plan?.slots ?? []).map((s, i) => [s.key, i]));
  return [...meals].sort((a, b) => (order.get(a.slot) ?? 99) - (order.get(b.slot) ?? 99));
}

// ---------------------------------------------------------------- lista della spesa
const UNIT = { gr: "g", grammi: "g", g: "g", kg: "g", ml: "ml", l: "ml", lt: "ml", litri: "ml", pz: "pz", pezzi: "pz", pezzo: "pz" };
const FACTOR = { kg: 1000, l: 1000, lt: 1000, litri: 1000 };
export function normFood(s) {
  return s.toLowerCase().replace(/\(.*?\)/g, "").replace(/\b(peso a crudo|a crudo|crud[oaie]|fresc[oaie]|bio)\b/g, "").replace(/\s+/g, " ").trim();
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

export function aggregate(week, people = 1) {
  const map = new Map();
  for (const day of week?.days ?? []) for (const meal of day.meals) for (const it of meal.items ?? []) {
    const u0 = (it.unit || "").toLowerCase().trim();
    const unit = UNIT[u0] ?? u0;
    const name = normFood(it.food);
    if (!name || /^acqua\b/.test(name)) continue;
    const k = `${name}|${unit}`;
    const cur = map.get(k) ?? { food: cap(name), unit, qty: 0, qb: false, uses: 0 };
    if (it.qty == null) cur.qb = true; else cur.qty += it.qty * (FACTOR[u0] ?? 1) * people;
    cur.uses++;
    map.set(k, cur);
  }
  return [...map.values()].map((x) => ({ food: x.food, unit: x.unit, qty: x.qty || (x.qb ? null : 0), uses: x.uses }))
    .sort((a, b) => a.food.localeCompare(b.food, "it"));
}

export function prettyQty(qty, unit) {
  if (qty == null) return "q.b.";
  if (unit === "g" && qty >= 1000) return `${(Math.round(qty / 100) / 10).toLocaleString("it-IT")} kg`;
  if (unit === "ml" && qty >= 1000) return `${(Math.round(qty / 100) / 10).toLocaleString("it-IT")} l`;
  return `${(Math.round(qty * 10) / 10).toLocaleString("it-IT")} ${unit}`.trim();
}

// ---------------------------------------------------------------- calendario
const icsEsc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
function fold(line) {
  const enc = new TextEncoder(); const out = []; let cur = "";
  for (const ch of line) {
    if (enc.encode(cur + ch).length > (out.length ? 74 : 75)) { out.push(cur); cur = ""; }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}
const stamp = (iso, hhmm, addMin = 0) => {
  const d = parseIso(iso); const [h, m] = hhmm.split(":").map(Number); d.setHours(h, m + addMin, 0, 0);
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}00`;
};
export const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Rome"; } catch { return "Europe/Rome"; } };

export function mealDescription(meal) {
  const lines = ["Ingredienti:", ...(meal.items ?? []).map((i) => `• ${i.food}: ${prettyQty(i.qty, i.unit)}`)];
  if (meal.recipe?.length) lines.push("", "Preparazione:", ...meal.recipe.map((s, i) => `${i + 1}. ${s}`));
  if (meal.tips) lines.push("", `Consiglio: ${meal.tips}`);
  return lines.join("\n");
}

export function buildIcs(plan, week, duration = 30, alarmMin = 0) {
  const zone = tz();
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//KitchenBort//IT", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "X-WR-CALNAME:KitchenBort - Pasti", `X-WR-TIMEZONE:${zone}`];
  for (const day of week.days) for (const meal of day.meals) {
    const t = slotTime(plan, meal.slot);
    lines.push("BEGIN:VEVENT",
      `UID:kb-${day.date}-${meal.slot}@kitchenbort`,
      `DTSTAMP:${now}`,
      `DTSTART;TZID=${zone}:${stamp(day.date, t)}`,
      `DTEND;TZID=${zone}:${stamp(day.date, t, duration)}`,
      `SUMMARY:${icsEsc(`${slotLabel(plan, meal.slot)}: ${meal.title}`)}`,
      `DESCRIPTION:${icsEsc(mealDescription(meal))}`,
      ...(alarmMin > 0 ? ["BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:-PT${Math.round(alarmMin)}M`, `DESCRIPTION:${icsEsc(`${slotLabel(plan, meal.slot)}: ${meal.title}`)}`, "END:VALARM"] : []),
      "END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function gcalUrl(plan, date, meal, duration = 30) {
  const t = slotTime(plan, meal.slot);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: `${slotLabel(plan, meal.slot)}: ${meal.title}`,
    dates: `${stamp(date, t)}/${stamp(date, t, duration)}`,
    ctz: tz(),
    details: mealDescription(meal),
  });
  return `https://calendar.google.com/calendar/render?${p}`;
}

// Promemoria del giorno: pasti con orario futuro, notifica "alarmMin" minuti prima
export function remindersFor(plan, day, now = new Date(), alarmMin = 10) {
  if (!day) return [];
  const out = [];
  for (const meal of day.meals ?? []) {
    const [h, m] = slotTime(plan, meal.slot).split(":").map(Number);
    const at = parseIso(day.date); at.setHours(h, m - alarmMin, 0, 0);
    if (at > now) out.push({ at, slot: meal.slot, title: `${slotLabel(plan, meal.slot)} alle ${slotTime(plan, meal.slot)}`,
      body: `${meal.title}\n${(meal.items ?? []).map((i) => `${i.food} ${prettyQty(i.qty, i.unit)}`).join(" · ")}` });
  }
  return out.sort((a, b) => a.at - b.at);
}
