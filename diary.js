// Diario dei pasti (solo dati locali): pasti fatti, saltati o sostituiti, peso, aderenza al piano,
// riepilogo testuale e CSV da portare al dietista.
// diary: { "AAAA-MM-GG": { meals: { slot: { s: "done" | "skip" | "swap", note, t } }, weight, t } }

export const STATUS = { done: "Fatto", skip: "Saltato", swap: "Sostituito" };
export const ICON = { done: "✓", skip: "✗", swap: "↺" };

const wdOf = (iso) => { const [y, m, d] = iso.split("-").map(Number); return ((new Date(y, m - 1, d).getDay() + 6) % 7) + 1; };
const mondayIso = (iso) => { const [y, m, d] = iso.split("-").map(Number); const x = new Date(y, m - 1, d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`; };

// pasti previsti in una data: dal menu della settimana se preparato, altrimenti dal piano
export function plannedMeals(date, { weeks = {}, plan }) {
  const w = weeks[mondayIso(date)]?.days?.find((d) => d.date === date);
  const order = new Map((plan?.slots ?? []).map((s, i) => [s.key, i]));
  const meals = w?.meals ?? plan?.days?.find((d) => d.weekday === wdOf(date))?.meals ?? [];
  return [...meals].sort((a, b) => (order.get(a.slot) ?? 99) - (order.get(b.slot) ?? 99))
    .map((m) => ({ slot: m.slot, title: m.title ?? (m.items ?? []).map((i) => i.food).join(", ") }));
}

export function setStatus(diary, date, slot, s, note = "") {
  const day = diary[date] ??= { meals: {} };
  day.meals ??= {};
  if (!s || (day.meals[slot]?.s === s && !note)) delete day.meals[slot];
  else day.meals[slot] = { s, note, t: Date.now() };
  day.t = Date.now();
  return diary;
}
export function setWeight(diary, date, kg) {
  const day = diary[date] ??= { meals: {} };
  if (kg == null || kg === "" || isNaN(kg)) delete day.weight; else day.weight = Math.round(Number(kg) * 10) / 10;
  day.t = Date.now();
  return diary;
}

// aderenza: pasti fatti sui pasti previsti fino a oggi (i pasti futuri non contano)
export function stats(diary, dates, ctx, today) {
  const r = { planned: 0, done: 0, skip: 0, swap: 0, unmarked: 0 };
  for (const d of dates) {
    if (today && d > today) continue;
    for (const m of plannedMeals(d, ctx)) {
      r.planned++;
      const s = diary[d]?.meals?.[m.slot]?.s;
      if (s) r[s]++; else r.unmarked++;
    }
  }
  const marked = r.done + r.skip + r.swap;
  r.adherence = marked ? Math.round((r.done / marked) * 100) : null;
  return r;
}

export function weights(diary, from = "0000") {
  return Object.entries(diary).filter(([d, v]) => d >= from && v.weight != null).map(([d, v]) => ({ date: d, kg: v.weight })).sort((a, b) => a.date.localeCompare(b.date));
}

const fmtDate = (iso) => { const [y, m, d] = iso.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" }); };

// riepilogo per il dietista su un periodo
export function summaryText(diary, dates, ctx, { today, slotName = (k) => k } = {}) {
  const st = stats(diary, dates, ctx, today);
  const ws = weights(diary).filter((w) => w.date >= dates[0] && w.date <= dates.at(-1));
  const lines = [`Diario alimentare dal ${fmtDate(dates[0])} al ${fmtDate(dates.at(-1))}`, ""];
  lines.push(`Pasti previsti (fino a oggi): ${st.planned} · fatti ${st.done} · saltati ${st.skip} · sostituiti ${st.swap} · non segnati ${st.unmarked}`);
  if (st.adherence != null) lines.push(`Aderenza al piano (sui pasti segnati): ${st.adherence}%`);
  if (ws.length) lines.push(`Peso: ${ws.map((w) => `${fmtDate(w.date)} ${String(w.kg).replace(".", ",")} kg`).join(" · ")}${ws.length > 1 ? ` (variazione ${(ws.at(-1).kg - ws[0].kg > 0 ? "+" : "")}${(ws.at(-1).kg - ws[0].kg).toFixed(1).replace(".", ",")} kg)` : ""}`);
  const notes = [];
  for (const d of dates) for (const [slot, v] of Object.entries(diary[d]?.meals ?? {})) if (v.s !== "done") notes.push(`- ${fmtDate(d)}, ${slotName(slot)}: ${STATUS[v.s].toLowerCase()}${v.note ? ` (${v.note})` : ""}`);
  if (notes.length) lines.push("", "Pasti non seguiti:", ...notes);
  return lines.join("\n");
}

export function csv(diary, dates, ctx, { slotName = (k) => k } = {}) {
  const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
  const rows = [["data", "pasto", "piatto previsto", "stato", "nota", "peso_kg"].join(";")];
  for (const d of dates) {
    const day = diary[d];
    for (const m of plannedMeals(d, ctx)) { const v = day?.meals?.[m.slot]; rows.push([d, q(slotName(m.slot)), q(m.title), v ? STATUS[v.s] : "", q(v?.note), ""].join(";")); }
    if (day?.weight != null) rows.push([d, "", "", "", "", String(day.weight).replace(".", ",")].join(";"));
  }
  return rows.join("\n");
}
