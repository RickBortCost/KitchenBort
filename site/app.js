import * as AI from "./ai.js";
import * as Chef from "./chef.js";
import { nutrients, groupCat } from "./foods.js";
import { SLOTS, parseItem } from "./pdfplan.js";
import * as Diary from "./diary.js";
import { initSweets } from "./sweets-ui.js";
import * as Cook from "./cook.js";
import { recipeTime, timeHtml } from "./time.js";
import { play, burst, initMotion, setMotion } from "./motion.js";
import { initBimby } from "./bimby-ui.js";
import { mondayOf, weekDates, weekdayOf, dayName, isoDate, parseIso, slotLabel, slotTime, sortMeals,
  aggregate, prettyQty, buildIcs, gcalUrl, remindersFor } from "./logic.js";

export const VERSION = "1.22.0";
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

// ---------------------------------------------------------------- archivio locale
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(`kb.${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v, fromSync = false) {
    try { if (v == null) localStorage.removeItem(`kb.${k}`); else localStorage.setItem(`kb.${k}`, JSON.stringify(v)); } catch {}
    if (!fromSync) onLocalChange(k);
  },
};
const ss = {
  get(k) { try { return sessionStorage.getItem(`kb.${k}`); } catch { return null; } },
  set(k, v) { try { if (v == null) sessionStorage.removeItem(`kb.${k}`); else sessionStorage.setItem(`kb.${k}`, v); } catch {} },
};

// stato della sincronizzazione (dichiarato qui: ls.set lo usa per segnare le modifiche)
const SYNC_KEYS = ["plan", "weeks", "shop", "pantry", "diary", "sweets", "book", "bimby", "settings", "key"];
const raw = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch {} } };
const syncMeta = () => { try { return JSON.parse(raw.get("kb.syncmeta") ?? "{}"); } catch { return {}; } };
let syncTimer = null, syncBusy = false, syncCreds = null, Sync = null, sharePullAt = 0;

const state = {
  plan: ls.get("plan"),
  weeks: ls.get("weeks", {}),
  shop: ls.get("shop", {}),
  pantry: ls.get("pantry", {}),
  diary: ls.get("diary", {}),
  sweets: ls.get("sweets", {}),
  bimby: ls.get("bimby", {}), // impostazioni Bimby corrette dall'utente, per ricetta
  book: ls.get("book"), // ricettario importato da PDF o Markdown
  monday: mondayOf(),
};
const settings = () => {
  const s = ls.get("settings", {});
  return { model: "claude-opus-5-5", people: 1, city: "", store: "", prefs: "", alarm: 10, notify: false, ...s, key: ls.get("key") || ss.get("key") || "" };
};
const weekKey = () => isoDate(state.monday);
const curWeek = () => state.weeks[weekKey()] ?? null;
const menuStamp = (w) => w?.changedAt ?? w?.createdAt;
const saveWeeks = () => {
  // tiene solo le ultime 12 settimane
  const keys = Object.keys(state.weeks).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 12))) delete state.weeks[k];
  ls.set("weeks", state.weeks);
};
const saveShop = () => {
  const keys = Object.keys(state.shop).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - 12))) delete state.shop[k];
  ls.set("shop", state.shop);
};

// ---------------------------------------------------------------- schede e tema
const tabs = [...document.querySelectorAll(".tabs [role=tab]")];
function showTab(name) {
  const from = tabs.findIndex((b) => b.getAttribute("aria-selected") === "true"), to = tabs.findIndex((b) => b.dataset.tab === name);
  for (const b of tabs) b.setAttribute("aria-selected", String(b.dataset.tab === name));
  for (const p of document.querySelectorAll(".panel")) p.classList.toggle("active", p.id === `tab-${name}`);
  ss.set("tab", name);
  if (name === "shop") sharePullAt = 0; // all'apertura della Spesa si leggono subito le spunte degli altri
  render();
  const panel = $(`#tab-${name}`);
  panel?.style.setProperty("--dir", Math.sign(to - from));
  if (to !== from) play(panel, "enter");
}
initMotion();
tabs.forEach((b) => b.addEventListener("click", () => showTab(b.dataset.tab)));

const THEMES = ["auto", "light", "dark"];
function applyTheme(t) {
  if (t === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  $("#theme-btn use").setAttribute("href", t === "light" ? "#i-sun" : t === "dark" ? "#i-moon" : "#i-auto");
  $("#theme-btn").title = `Tema: ${{ auto: "automatico", light: "chiaro", dark: "scuro" }[t]}`;
  const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  $('meta[name="theme-color"]').content = dark ? "#070b16" : "#f3f5fa";
}
$("#theme-btn").addEventListener("click", () => {
  const t = THEMES[(THEMES.indexOf(localStorage.getItem("kb.theme") || "auto") + 1) % 3];
  try { localStorage.setItem("kb.theme", t); } catch {}
  applyTheme(t);
});

// ---------------------------------------------------------------- colori
function applyPalette(p) {
  if (!p || p === "indaco") delete document.documentElement.dataset.palette; else document.documentElement.dataset.palette = p;
  document.querySelectorAll("#pal-pick [data-pal]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pal === (p || "indaco"))));
}
document.querySelectorAll("#pal-pick [data-pal]").forEach((b) => b.onclick = () => {
  try { localStorage.setItem("kb.palette", b.dataset.pal); } catch {}
  applyPalette(b.dataset.pal);
});
applyPalette((() => { try { return localStorage.getItem("kb.palette"); } catch { return null; } })());
// pallino colorato per gruppo di alimenti
const fgDot = (food) => { const c = groupCat(food); return c ? `<i class="fg fg-${c}" aria-hidden="true"></i>` : ""; };
const FG_LEGEND = `<p class="fg-legend">${[["carbo", "cereali"], ["prot", "proteine"], ["legumi", "legumi"], ["verdura", "verdure"], ["frutta", "frutta"], ["latte", "latte e yogurt"], ["grassi", "grassi"]].map(([c, n]) => `<span><i class="fg fg-${c}"></i>${n}</span>`).join("")}</p>`;

// ---------------------------------------------------------------- stato delle operazioni AI
let busy = null;
function startTask(el, label) {
  busy?.ctrl.abort();
  const ctrl = new AbortController();
  el.hidden = false;
  el.innerHTML = `<span class="spin" aria-hidden="true"></span><span class="st-txt">${esc(label)}</span> <button class="linkbtn" type="button">Annulla</button>`;
  el.querySelector("button").onclick = () => ctrl.abort();
  const txt = el.querySelector(".st-txt");
  busy = {
    ctrl,
    progress: ({ chars, searching }) => { txt.textContent = searching ? `${label} Ricerca sul web…` : `${label} (${chars.toLocaleString("it-IT")} caratteri ricevuti)`; },
    done(err) { el.innerHTML = err ? `<span class="err-text">${esc(AI.errorText(err))}</span>` : ""; el.hidden = !err; if (busy?.ctrl === ctrl) busy = null; },
  };
  return busy;
}
function needKey() {
  if (settings().key) return false;
  openSettings("Inserisci la chiave API Anthropic per usare le funzioni AI.");
  return true;
}

// ---------------------------------------------------------------- PIANO (lettura locale del PDF, senza AI)
function setStatus(el, html, kind = "ok") { el.hidden = !html; el.innerHTML = html ? `<span class="${kind === "err" ? "err-text" : "ok-text"}">${html}</span>` : ""; }
function pdfError(e) {
  if (e?.name === "PasswordException") return "Il PDF è protetto da password: rimuovi la protezione e riprova.";
  if (e?.name === "InvalidPDFException" || e?.name === "MissingPDFException") return "File PDF non valido o danneggiato.";
  return esc(e?.message ?? String(e));
}
const OCR_PHASE = { "loading tesseract core": "caricamento del motore OCR", "initializing tesseract": "avvio OCR", "loading language traineddata": "caricamento della lingua italiana",
  "initializing api": "avvio OCR", "recognizing text": "riconoscimento del testo" };
function progressHtml(m) {
  const phase = OCR_PHASE[m.phase] ?? "riconoscimento del testo";
  const pct = m.progress != null ? ` ${Math.round(m.progress * 100)}%` : "";
  return `<span class="spin" aria-hidden="true"></span> Lettura con OCR sul dispositivo${m.pages > 1 ? ` · pagina ${m.page}/${m.pages}` : ""}: ${phase}${pct}…`;
}
let importing = false;
async function importPlan(kind, files) {
  if (importing || !files.length) return;
  if (files.some((f) => f.size > 50 * 1024 * 1024)) { alert("Il file supera 50 MB."); return; }
  if (state.plan && !confirm("Sostituire il piano attuale con quello del nuovo file?")) return;
  const st = $("#plan-status");
  importing = true;
  setStatus(st, `<span class="spin" aria-hidden="true"></span> ${kind === "pdf" ? "Lettura del PDF" : "Preparazione dell'immagine"} sul dispositivo…`);
  let last = 0;
  const onProgress = (m) => { const now = Date.now(); if (now - last > 150 || m.progress === 1) { last = now; setStatus(st, progressHtml(m)); } };
  try {
    const { extractLines, extractImageLines, parsePlanLines, emptyPlan } = await import("./pdfplan.js");
    const { lines, ocrPages } = kind === "pdf" ? await extractLines(new Uint8Array(await files[0].arrayBuffer()), onProgress) : await extractImageLines(files, onProgress);
    const name = files.map((f) => f.name).join(", ");
    if (!lines.length) throw new Error(kind === "pdf" ? "Non ho trovato testo nel PDF, nemmeno con l'OCR. Prova con una foto più nitida o usa «Crea a mano»." : "Non ho riconosciuto testo nell'immagine. Prova con una foto più nitida, dritta e ben illuminata, oppure usa «Crea a mano».");
    let plan = parsePlanLines(lines, files.length === 1 ? files[0].name.replace(/\.[a-z0-9]+$/i, "") : "Piano dieta");
    if (!plan.stats.items) plan = { ...emptyPlan(), title: plan.title, unparsed: lines.map((l) => l.text) };
    plan.file = name; plan.loadedAt = new Date().toISOString(); plan.ocr = ocrPages > 0;
    state.plan = plan; ls.set("plan", plan);
    const n = plan.unparsed?.length ?? 0;
    const src = kind === "pdf" ? (ocrPages ? "dal PDF (con OCR)" : "dal PDF") : files.length > 1 ? `da ${files.length} immagini (OCR)` : "dall'immagine (OCR)";
    setStatus(st, plan.stats.items
      ? `Letti ${src}: ${plan.stats.days ? `${plan.stats.days} giorni, ` : ""}${plan.stats.slots} pasti, ${plan.stats.items} alimenti${Object.keys(plan.activities ?? {}).length ? ", attività fisica" : ""}.${plan.stats.missingQty ? ` <b>${plan.stats.missingQty} alimenti senza quantità letta</b> (segnati in arancione).` : ""} ${ocrPages ? "Il testo è stato riconosciuto da immagine: <b>controlla con attenzione alimenti e grammature</b>" : "Controlla e correggi qui sotto"}${n ? ` (${n} righe non riconosciute sono in fondo)` : ""}.`
      : `Non ho riconosciuto pasti e grammature ${src}: ho creato un piano vuoto da compilare. Il testo letto è in fondo alla pagina.`, plan.stats.items ? "ok" : "err");
    render();
  } catch (e) { setStatus(st, pdfError(e), "err"); }
  finally { importing = false; }
}
$("#plan-file").addEventListener("change", (ev) => { const f = [...(ev.target.files ?? [])]; ev.target.value = ""; importPlan("pdf", f); });
$("#plan-img").addEventListener("change", (ev) => { const f = [...(ev.target.files ?? [])]; ev.target.value = ""; importPlan("img", f); });
$("#plan-new").addEventListener("click", async () => {
  if (state.plan && !confirm("Sostituire il piano attuale con un piano vuoto?")) return;
  const { emptyPlan } = await import("./pdfplan.js");
  state.plan = { ...emptyPlan(), loadedAt: new Date().toISOString() }; ls.set("plan", state.plan);
  setStatus($("#plan-status"), "");
  render();
});

const UNITS = ["g", "ml", "pz", "fetta", "cucchiaio", "cucchiaino", "vasetto", "bicchiere", "tazza", "porzione"];
let editing = null; // "giorno|pasto" in modifica
const savePlan = () => ls.set("plan", state.plan);
function ensureSlot(p, key) {
  if (p.slots.some((s) => s.key === key)) return;
  const order = SLOTS.map((x) => x.key);
  p.slots.push({ ...SLOTS.find((x) => x.key === key) });
  p.slots.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
}
const ALL_SLOTS = SLOTS.map((x) => [x.key, x.name]);
const activityOf = (wd) => state.plan?.activities?.[wd] ?? "";

function itemView(i) {
  return `<li${/^quantità non letta/.test(i.note ?? "") ? ' class="warn"' : ""}><span>${fgDot(i.food)}${esc(i.food)}${i.note ? ` <small>(${esc(i.note)})</small>` : ""}${i.alternatives?.length ? `<small class="alt">oppure ${i.alternatives.map((a) => esc(`${a.food}${a.qty != null ? ` ${prettyQty(a.qty, a.unit)}` : ""}`)).join(" · ")}</small>` : ""}</span><b>${esc(prettyQty(i.qty, i.unit))}</b></li>`;
}
function itemEdit(i, k) {
  return `<div class="ed-row" data-k="${k}">
    <input class="ed-food" value="${esc(i.food)}" placeholder="Alimento" aria-label="Alimento">
    <input class="ed-qty" type="number" step="any" min="0" inputmode="decimal" value="${i.qty ?? ""}" placeholder="q.b." aria-label="Quantità">
    <input class="ed-unit" list="kb-units" value="${esc(i.unit ?? "")}" placeholder="g" aria-label="Unità">
    <button type="button" class="icon-btn ed-del" aria-label="Elimina alimento">✕</button>
  </div>`;
}
function mealEditCard(p, wd, m) {
  return `<div class="kb-card editing" data-slot="${esc(m.slot)}">
    <div class="kb-head"><b>${esc(slotLabel(p, m.slot))}</b><span class="meta">${esc(slotTime(p, m.slot))}</span></div>
    <div class="ed-rows">${m.items.map((i, k) => itemEdit(i, k)).join("")}</div>
    <button type="button" class="ghost ed-add">＋ Alimento</button>
    <input class="ed-note" value="${esc(m.note ?? "")}" placeholder="Nota del pasto (facoltativa)" aria-label="Nota del pasto">
    <div class="sec-row">
      <button type="button" class="primary ed-save">Salva</button>
      <button type="button" class="ghost ed-cancel">Annulla</button>
      <button type="button" class="ghost ed-copy" title="Copia questo pasto in tutti i giorni">Copia su tutti i giorni</button>
      <button type="button" class="ghost danger ed-remove">Elimina pasto</button>
    </div>
  </div>`;
}
function readEdit(card, m) {
  const items = [...card.querySelectorAll(".ed-row")].map((r) => {
    const old = m.items[Number(r.dataset.k)] ?? { note: "", alternatives: [] };
    const q = r.querySelector(".ed-qty").value.trim();
    const food = r.querySelector(".ed-food").value.trim();
    return food ? { ...old, food, qty: q === "" ? null : Number(q), unit: q === "" ? "" : (r.querySelector(".ed-unit").value.trim() || "g"), note: old.note ?? "", alternatives: old.alternatives ?? [] } : null;
  }).filter(Boolean);
  return { ...m, items, note: card.querySelector(".ed-note").value.trim() };
}

function renderPlan() {
  const p = state.plan, el = $("#plan-view");
  if (!p) { el.innerHTML = `<p class="empty">Nessun piano. Carica il PDF del tuo piano dieta oppure crealo a mano.</p>`; return; }
  const wd = Number(ss.get("planDay")) || weekdayOf(isoDate(new Date()));
  const day = p.days.find((d) => d.weekday === wd) ?? (p.days[wd - 1] = { weekday: wd, meals: [] });
  const names = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  const missing = ALL_SLOTS.filter(([k]) => !day.meals.some((m) => m.slot === k));
  el.innerHTML = `
    <datalist id="kb-units">${UNITS.map((u) => `<option value="${u}">`).join("")}</datalist>
    <div class="kb-card">
      <div class="kb-head"><h3>${esc(p.title || "Piano dieta")}</h3><button class="linkbtn" id="plan-rename" type="button">Rinomina</button>${p.kcal ? `<span class="pill">${esc(Math.round(p.kcal))} kcal/giorno</span>` : ""}</div>
      ${p.summary ? `<p>${esc(p.summary)}</p>` : ""}
      <p class="meta">${p.file ? `File: ${esc(p.file)} · letto sul dispositivo il ${esc(new Date(p.loadedAt ?? Date.now()).toLocaleDateString("it-IT"))}` : "Piano inserito a mano"}</p>
      <div class="slot-times">${p.slots.map((s) => `<label class="pill">${esc(s.name)} <input type="time" data-time="${esc(s.key)}" value="${esc(s.time)}" aria-label="Orario ${esc(s.name)}"></label>`).join("")}</div>
    </div>
    <h2>Menu del piano per giorno</h2>
    ${FG_LEGEND}
    <div class="seg day-seg" id="plan-days">${names.map((n, i) => {
      const cnt = p.days.find((d) => d.weekday === i + 1)?.meals.length ?? 0;
      return `<button data-v="${i + 1}" class="${i + 1 === wd ? "on" : ""}${cnt ? "" : " none"}">${n}</button>`;
    }).join("")}</div>
    <label class="act-row">Attività fisica <input id="plan-act" value="${esc(activityOf(wd))}" placeholder="es. Crossfit, corsa, pausa"></label>
    <div class="meal-list" id="plan-meals">${sortMeals(p, day.meals).map((m) => editing === `${wd}|${m.slot}` ? mealEditCard(p, wd, m) : `
      <div class="kb-card" data-slot="${esc(m.slot)}">
        <div class="kb-head"><b>${esc(slotLabel(p, m.slot))}</b><span><span class="meta">${esc(slotTime(p, m.slot))}</span> <button class="linkbtn ed-open" type="button">Modifica</button></span></div>
        <ul class="ing">${m.items.map(itemView).join("") || `<li><span class="meta">Nessun alimento</span></li>`}</ul>
        ${m.note ? `<p class="hint">${esc(m.note)}</p>` : ""}
      </div>`).join("") || `<p class="empty">Nessun pasto per questo giorno.</p>`}</div>
    <div class="toolbar">
      ${missing.length ? `<select id="plan-add-slot" aria-label="Pasto da aggiungere"><option value="">＋ Aggiungi pasto…</option>${missing.map(([k, n]) => `<option value="${k}">${n}</option>`).join("")}</select>` : ""}
      <button class="ghost" id="plan-copy-day" type="button">Copia questo giorno su…</button>
    </div>
    ${p.equivalences?.length ? `<h2>Equivalenze e sostituzioni</h2><div class="kb-card"><ul class="eq">${p.equivalences.map((e) => `<li><b>${esc(e.group)}</b>: ${e.options.map((o) => esc(`${o.food} ${prettyQty(o.qty, o.unit)}`)).join(" = ")}</li>`).join("")}</ul></div>` : ""}
    ${p.rules?.length ? `<h2>Indicazioni generali</h2><div class="kb-card"><ul class="eq">${p.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
    ${p.unparsed?.length ? `<details class="kb-card unparsed"><summary>Righe del PDF non riconosciute (${p.unparsed.length})</summary><p class="hint">Se contengono alimenti del piano, aggiungili con «Modifica».</p><ul class="eq">${p.unparsed.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></details>` : ""}
    <button class="ghost danger" id="plan-del">Rimuovi il piano</button>`;

  el.querySelectorAll("#plan-days button").forEach((b) => b.onclick = () => { editing = null; ss.set("planDay", b.dataset.v); renderPlan(); });
  $("#plan-act").onchange = (e) => { p.activities = { ...(p.activities ?? {}), [wd]: e.target.value.trim() }; if (!p.activities[wd]) delete p.activities[wd]; savePlan(); };
  el.querySelectorAll("[data-time]").forEach((i) => i.onchange = () => { const s = p.slots.find((x) => x.key === i.dataset.time); if (s && /^\d{2}:\d{2}$/.test(i.value)) { s.time = i.value; savePlan(); } });
  $("#plan-rename").onclick = () => { const t = prompt("Nome del piano", p.title ?? ""); if (t?.trim()) { p.title = t.trim(); savePlan(); renderPlan(); } };
  $("#plan-add-slot")?.addEventListener("change", (e) => {
    const k = e.target.value; if (!k) return;
    ensureSlot(p, k); day.meals.push({ slot: k, note: "", items: [] }); editing = `${wd}|${k}`; savePlan(); renderPlan();
  });
  $("#plan-copy-day").onclick = () => {
    const ans = prompt("Copiare tutti i pasti di questo giorno su quali giorni? Scrivi i numeri (1 = lunedì … 7 = domenica), es. 2,3,4 oppure «tutti».", "tutti");
    if (!ans) return;
    const targets = /tutt/i.test(ans) ? [1, 2, 3, 4, 5, 6, 7] : ans.split(/[^\d]+/).map(Number).filter((n) => n >= 1 && n <= 7);
    for (const t of targets) if (t !== wd) { const d = p.days.find((x) => x.weekday === t); if (d) d.meals = structuredClone(day.meals); }
    savePlan(); renderPlan();
  };
  for (const card of el.querySelectorAll("#plan-meals .kb-card")) {
    const m = day.meals.find((x) => x.slot === card.dataset.slot);
    card.querySelector(".ed-open")?.addEventListener("click", () => { editing = `${wd}|${m.slot}`; renderPlan(); });
    if (!card.classList.contains("editing")) continue;
    card.querySelector(".ed-add").onclick = () => {
      card.querySelector(".ed-rows").insertAdjacentHTML("beforeend", itemEdit({ food: "", qty: null, unit: "g" }, -1));
      card.querySelector(".ed-row:last-child .ed-food").focus();
    };
    card.addEventListener("click", (e) => { if (e.target.closest(".ed-del")) e.target.closest(".ed-row").remove(); });
    card.querySelector(".ed-save").onclick = () => { Object.assign(m, readEdit(card, m)); editing = null; savePlan(); renderPlan(); };
    card.querySelector(".ed-cancel").onclick = () => { editing = null; renderPlan(); };
    card.querySelector(".ed-remove").onclick = () => { if (confirm("Eliminare questo pasto dal giorno?")) { day.meals.splice(day.meals.indexOf(m), 1); editing = null; savePlan(); renderPlan(); } };
    card.querySelector(".ed-copy").onclick = () => {
      const v = readEdit(card, m); Object.assign(m, v);
      for (const d of p.days) { const i = d.meals.findIndex((x) => x.slot === m.slot); if (i >= 0) d.meals[i] = structuredClone(v); else d.meals.push(structuredClone(v)); }
      editing = null; savePlan(); renderPlan();
    };
  }
  $("#plan-del").onclick = () => { if (confirm("Rimuovere il piano dieta? Menu e liste già preparati restano.")) { state.plan = null; ls.set("plan", null); setStatus($("#plan-status"), ""); render(); } };
}

// ---------------------------------------------------------------- SETTIMANA
const noPlanHtml = `<div class="empty"><p>Carica prima il tuo piano dieta.</p><button class="primary" data-go="plan">Vai al Piano</button></div>`;

const saveDiary = () => ls.set("diary", state.diary);
function statusChip(date, slot) {
  const v = state.diary[date]?.meals?.[slot];
  return v ? ` <span class="st-chip st-${v.s}" title="${esc(Diary.STATUS[v.s])}${v.note ? `: ${esc(v.note)}` : ""}">${Diary.ICON[v.s]} ${esc(Diary.STATUS[v.s])}</span>` : "";
}
function statusBar(date, slot) {
  const cur = state.diary[date]?.meals?.[slot]?.s;
  return `<div class="st-bar" data-date="${esc(date)}" data-slot="${esc(slot)}">${Object.entries(Diary.STATUS).map(([k, n]) => `<button type="button" class="st-btn st-${k}${cur === k ? " on" : ""}" data-st="${k}" aria-pressed="${cur === k}">${Diary.ICON[k]} ${n}</button>`).join("")}</div>`;
}
function markMeal(date, slot, st) {
  let note = "";
  const cur = state.diary[date]?.meals?.[slot]?.s;
  if (st === "swap" && cur !== "swap") { note = prompt("Cosa hai mangiato al posto del pasto previsto? (facoltativo)", "") ?? ""; }
  Diary.setStatus(state.diary, date, slot, st, note.trim());
  saveDiary();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest(".st-bar [data-st]"); if (!b) return;
  const bar = b.closest(".st-bar");
  markMeal(bar.dataset.date, bar.dataset.slot, b.dataset.st);
  render();
  if ($("#meal-dlg").open && bar.closest("#meal-dlg")) bar.outerHTML = statusBar(bar.dataset.date, bar.dataset.slot);
});
function dayKcalHtml(d) {
  const ref = state.plan?.days?.find((x) => x.weekday === weekdayOf(d.date))?.meals.flatMap((m) => m.items) ?? [];
  const dl = kcalDelta(d.meals.flatMap((m) => m.items ?? []), ref);
  const k = nutriSum(d.meals.flatMap((m) => m.items ?? []))?.kcal;
  if (k == null) return "";
  return ` <span class="dk${dl && Math.abs(dl.pct) > 5 ? ` ${dl.cls}` : ""}" title="${dl ? `Piano del giorno ≈ ${Math.round(dl.ref)} kcal` : ""}">≈ ${Math.round(k)} kcal${dl && Math.abs(dl.d) >= 20 ? ` (${signed(dl.d)})` : ""}</span>`;
}
function mealKcalHtml(date, m, prep) {
  const k = nutriSum(m.items)?.kcal;
  const dl = m.variant || m.original ? kcalDelta(m.items, (m.original ?? planMeal(date, m.slot))?.items) : null;
  const parts = [prep ? `⏱ ${esc(prep)} min` : "", k != null ? `≈ ${Math.round(k)} kcal` : "", dl && Math.abs(dl.d) >= 5 ? `<span class="kd ${dl.cls}">${signed(dl.d)} kcal</span>` : ""].filter(Boolean);
  return parts.length ? `<span class="meal-time">${parts.join(" · ")}</span>` : "";
}
function mealCard(date, m, i) {
  const p = state.plan;
  return `<button class="meal" data-date="${esc(date)}" data-i="${i}">
    <span class="meal-slot">${esc(slotLabel(p, m.slot))} <small>${esc(slotTime(p, m.slot))}</small>${m.variant ? ` <span class="tag new">variante</span>` : ""}${statusChip(date, m.slot)}</span>
    <span class="meal-title">${esc(m.title)}</span>
    <span class="meal-sub">${(m.items ?? []).map((x) => `<span class="fi">${fgDot(x.food)}${esc(`${x.food} ${prettyQty(x.qty, x.unit)}`)}</span>`).join(" · ")}</span>
    ${mealKcalHtml(date, m, m.prep_min)}
  </button>`;
}

function renderWeek() {
  const dates = weekDates(state.monday);
  $("#wk-label").textContent = `${dayName(dates[0], { day: "numeric", month: "short" })} – ${dayName(dates[6], { day: "numeric", month: "short", year: "numeric" })}`;
  const w = curWeek(), grid = $("#wk-grid");
  const hasPlan = !!state.plan;
  for (const id of ["#wk-gen", "#wk-gen-basic"]) $(id).disabled = !hasPlan;
  for (const id of ["#wk-ics", "#wk-gcal"]) $(id).disabled = !w;
  if (!hasPlan) { $("#wk-prep").hidden = true; grid.innerHTML = noPlanHtml; $("#wk-meta").textContent = ""; return; }
  $("#wk-meta").textContent = w ? (w.source === "ai" ? `Menu con ricette preparato da Claude il ${new Date(w.createdAt).toLocaleDateString("it-IT")}. Tocca un pasto per dosi, ricetta e piatti simili.` : w.source === "local" ? "Menu dal ricettario dell'app con alimenti e dosi del piano, preparazioni variate nei giorni. Tocca un pasto per ricetta e piatti simili." : "Menu con gli alimenti del piano. Tocca un pasto per i dettagli o per i piatti simili.") : "Settimana non ancora preparata.";
  if (!w) { $("#wk-prep").hidden = true; grid.innerHTML = `<p class="empty">Tocca <b>Prepara la settimana</b> per creare il menu con dosi e ricette.</p>`; return; }
  const prep = Chef.prepPlan(w, { people: settings().people });
  $("#wk-prep").hidden = !prep.length;
  $("#wk-prep-body").innerHTML = prep.map((p) => `<h4>${esc(p.when)} <small class="meta">${esc(p.label)}</small></h4><ul class="eq">${p.tasks.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`).join("");
  const today = isoDate(new Date());
  grid.innerHTML = w.days.map((d) => `
    <div class="wk-day${d.date === today ? " is-today" : ""}">
      <h3>${esc(dayName(d.date, { weekday: "long", day: "numeric" }))}${activityOf(weekdayOf(d.date)) ? ` <span class="act">🏃 ${esc(activityOf(weekdayOf(d.date)))}</span>` : ""}${dayKcalHtml(d)}</h3>
      ${sortMeals(state.plan, d.meals).map((m) => mealCard(d.date, m, d.meals.indexOf(m))).join("")}
    </div>`).join("");
}

$("#wk-prev").onclick = () => { state.monday.setDate(state.monday.getDate() - 7); state.monday = new Date(state.monday); render(); };
$("#wk-next").onclick = () => { state.monday.setDate(state.monday.getDate() + 7); state.monday = new Date(state.monday); render(); };
$("#wk-gen-basic").onclick = () => {
  if (curWeek() && !confirm("Sostituire il menu di questa settimana?")) return;
  state.weeks[weekKey()] = { ...Chef.localWeek(state.plan, weekDates(state.monday)), createdAt: new Date().toISOString() };
  saveWeeks(); render();
};
$("#wk-gen").onclick = async () => {
  if (curWeek() && !confirm("Sostituire il menu di questa settimana?")) return;
  if (needKey()) return;
  const key = weekKey();
  const dates = weekDates(state.monday);
  const t = startTask($("#wk-status"), "Claude sta preparando menu e ricette…");
  try {
    const res = await AI.planWeek({ settings: settings(), plan: state.plan, dates, onProgress: t.progress, signal: t.ctrl.signal });
    const days = dates.map((date) => ({ date, meals: res.days.find((d) => d.date === date)?.meals ?? [] }));
    state.weeks[key] = { source: "ai", days, createdAt: new Date().toISOString() };
    saveWeeks(); t.done(); render();
  } catch (e) { t.done(e); }
};
function download(name, text, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
$("#wk-ics").onclick = () => { const w = curWeek(); if (w) download(`kitchenbort-${weekKey()}.ics`, buildIcs(state.plan, w, 30, settings().alarm), "text/calendar"); };
$("#wk-gcal").onclick = () => {
  const w = curWeek(); if (!w) return;
  download(`kitchenbort-${weekKey()}.ics`, buildIcs(state.plan, w, 30, settings().alarm), "text/calendar");
  if (confirm("Ho scaricato il file .ics della settimana. Aprire Google Calendar per importarlo (Impostazioni → Importa)?"))
    window.open("https://calendar.google.com/calendar/r/settings/export", "_blank", "noopener");
};

document.addEventListener("click", (e) => {
  const go = e.target.closest("[data-go]"); if (go) { showTab(go.dataset.go); return; }
  const m = e.target.closest(".meal[data-date]"); if (m) openMeal(m.dataset.date, Number(m.dataset.i));
});

// ---------------------------------------------------------------- dettaglio pasto
function openMeal(date, i) {
  const w = state.weeks[isoDate(mondayOf(parseIso(date)))];
  const day = w?.days.find((d) => d.date === date); const m = day?.meals[i];
  if (!m) return;
  const p = state.plan;
  const body = $("#meal-body");
  const gUrl = gcalUrl(p, date, m);
  const done = new Set(), tileItems = (m.items ?? []).map((x) => ({ food: x.food, qty: prettyQty(x.qty, x.unit) }));
  body.innerHTML = `
    <p class="meta">${esc(dayName(date))} · ${esc(slotLabel(p, m.slot))} · ${esc(slotTime(p, m.slot))}</p>
    <div class="rc-hero"><i class="pic huge" aria-hidden="true">${Cook.dishIcon(m.title)}</i><h3 class="meal-h">${esc(m.title)}</h3></div>
    ${statusBar(date, m.slot)}
    ${m.variant ? `<p class="hint">Variante${m.why ? `: ${esc(m.why)}` : ""}${safeUrl(m.source_url) ? ` · <a href="${esc(safeUrl(m.source_url))}" target="_blank" rel="noopener noreferrer">${esc(m.source_title || "fonte")}</a>` : ""}</p>` : ""}
    ${m.recipe?.length ? timeHtml(recipeTime({ steps: m.recipe, ingredients: m.items ?? [], time: m.prep_min ? { total: m.prep_min } : null }), esc) : ""}
    ${m.recipe?.length ? Cook.tabsHtml : ""}
    <section data-pane="ing">${settings().people > 1 ? `<p class="meta">Dosi per persona</p>` : ""}<ul class="ing tiles" id="mv-ing">${Cook.tiles(tileItems, esc, done)}</ul></section>
    ${m.recipe?.length ? `<section data-pane="steps" hidden>${Cook.stepList(m.recipe, esc)}</section>
    <button type="button" class="primary wide" id="mv-cook">Cucina passo passo</button><button type="button" class="ghost wide" id="mv-tm">Cucina con il Bimby</button>` : ""}
    ${m.tips ? `<p class="kb-tip">💡 ${esc(m.tips)}</p>` : ""}
    ${nutriHtml(m.items)}
    ${m.variant || m.original ? deltaHtml(kcalDelta(m.items, (m.original ?? planMeal(date, m.slot))?.items)) : ""}
    <div class="sec-row">
      <button class="primary" id="mv-sim">Piatti simili</button>
      <button class="ghost" id="mv-var" title="Ricette reali dal web adattate da Claude (serve la chiave API)"><svg class="ic" aria-hidden="true"><use href="#i-sparkles"/></svg> Dal web con AI</button>
      <a class="ghost" href="${esc(gUrl)}" target="_blank" rel="noopener noreferrer">Aggiungi a Google Calendar</a>
      ${m.original ? `<button class="ghost" id="mv-reset">Ripristina originale</button>` : ""}
    </div>
    <div class="status" id="mv-status" hidden></div>
    <div id="mv-list"></div>`;
  const dlg = $("#meal-dlg");
  if (!dlg.open) dlg.showModal();
  Cook.wireTiles($("#mv-ing"), done); Cook.wireTabs(body);
  const cook = (at) => Cook.guide({ title: m.title, note: settings().people > 1 ? "Dosi per persona." : "", items: tileItems, steps: m.recipe }, { esc, at, done });
  // il Bimby cucina per tutti: dosi moltiplicate per le persone, senza le quantità "a testa" scritte nel testo
  $("#mv-tm")?.addEventListener("click", () => { const n = settings().people || 1; bimby.open({ id: `pasto:${m.title}`, title: m.title, note: n > 1 ? `Dosi per ${n} persone` : "", baking: [],
    steps: n > 1 ? m.recipe.map((s) => s.replace(/ \(\d[^)]*\b(g|ml|pz)\)/g, "")) : m.recipe,
    items: (k) => (m.items ?? []).map((x) => { const qty = typeof x.qty === "number" ? x.qty * n / k : null; return { food: x.food, qty, unit: x.unit, text: prettyQty(qty ?? x.qty, x.unit) }; }) }); });
  $("#mv-cook")?.addEventListener("click", () => cook(0));
  body.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => cook(Number(b.dataset.go)));
  $("#mv-reset")?.addEventListener("click", () => { day.meals[i] = m.original; w.changedAt = new Date().toISOString(); saveWeeks(); render(); openMeal(date, i); });
  const KIND = { preparazione: "stessi alimenti", piano: "dal tuo piano", equivalenza: "equivalenza del piano", calcolata: "equivalente calcolato" };
  const refItems = (m.original ?? planMeal(date, m.slot) ?? m).items;
  const showVariants = (variants, sources = []) => {
    $("#mv-list").innerHTML = variants.map((v, k) => `
        <div class="kb-card variant">
          <b>${esc(v.title)}</b>${v.kind ? ` <span class="tag new">${esc(KIND[v.kind] ?? v.kind)}</span>` : ""}
          ${v.why ? `<p class="hint">${esc(v.why)}</p>` : ""}
          ${deltaHtml(kcalDelta(v.items, refItems))}
          <ul class="ing">${(v.items ?? []).map((x) => `<li><span>${fgDot(x.food)}${esc(x.food)}</span><b>${esc(prettyQty(x.qty, x.unit))}</b></li>`).join("")}</ul>
          ${v.recipe?.length ? `<details><summary>Preparazione${v.prep_min ? ` · ${esc(v.prep_min)} min` : ""}</summary><ol class="steps">${v.recipe.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></details>` : ""}
          <div class="sec-row">
            <button class="primary" data-use="${k}">Usa questo piatto</button>
            ${safeUrl(v.source_url) ? `<a class="ghost" href="${esc(safeUrl(v.source_url))}" target="_blank" rel="noopener noreferrer">${esc(v.source_title || "Ricetta originale")}</a>` : ""}
          </div>
        </div>`).join("") + (sources.length ? `<p class="sources">Fonti: ${sources.slice(0, 6).map((s) => safeUrl(s.url) ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : "").join(" · ")}</p>` : "")
      || `<p class="empty">Nessun piatto simile trovato.</p>`;
    $("#mv-list").querySelectorAll("[data-use]").forEach((b) => b.onclick = () => {
      const v = variants[Number(b.dataset.use)];
      day.meals[i] = { slot: m.slot, title: v.title, items: v.items ?? [], recipe: v.recipe ?? [], prep_min: v.prep_min ?? 0, tips: m.tips ?? "",
        variant: true, why: v.why, source_url: v.source_url, source_title: v.source_title, original: m.original ?? m };
      w.changedAt = new Date().toISOString();
      saveWeeks(); render(); openMeal(date, i);
    });
  };
  $("#mv-sim").onclick = () => {
    const s = settings();
    const v = Chef.similarDishes(m.original ?? m, { plan: p, prefs: s.prefs, weekday: weekdayOf(date), month: parseIso(date).getMonth() + 1 });
    setStatus($("#mv-status"), v.length ? `${v.length} piatti compatibili con il piano: stessi alimenti preparati in altro modo, sostituzioni equivalenti dello stesso gruppo (grammi ricalcolati) e pasti di altri giorni del piano. Valori indicativi: in caso di dubbio vale il piano del dietista.` : "");
    showVariants(v);
  };
  $("#mv-var").onclick = async () => {
    if (needKey()) return;
    const t = startTask($("#mv-status"), "Claude cerca varianti compatibili con il piano…");
    try {
      const { variants, sources } = await AI.suggestVariants({ settings: settings(), plan: p, meal: m.original ?? m, slotName: slotLabel(p, m.slot), weekday: weekdayOf(date), onProgress: t.progress, signal: t.ctrl.signal });
      t.done();
      showVariants(variants, sources);
    } catch (e) { t.done(e); }
  };
}

// valori nutrizionali indicativi (banca dati locale)
function nutriSum(items) {
  let k = 0, pr = 0, c = 0, f = 0, n = 0;
  for (const it of items ?? []) { const v = nutrients(it); if (v) { k += v.kcal; pr += v.p; c += v.c; f += v.f; n++; } }
  return n ? { kcal: k, p: pr, c, f } : null;
}
// confronto con il riferimento del piano: entro ±10% "in linea", oltre segnalato
function kcalDelta(items, refItems) {
  const a = nutriSum(items)?.kcal, b = nutriSum(refItems)?.kcal;
  if (a == null || b == null || !b) return null;
  const d = a - b, pct = (d / b) * 100;
  return { kcal: a, ref: b, d, pct, cls: Math.abs(pct) <= 10 ? "ok" : "warn" };
}
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(Math.round(n))}`;
function deltaHtml(dl, label = "rispetto al pasto del piano") {
  if (!dl) return "";
  const txt = Math.abs(dl.d) < 5 ? "stesse calorie" : `${signed(dl.d)} kcal (${signed(dl.pct)}%)`;
  return `<p class="kcal-delta ${dl.cls}">≈ <b>${Math.round(dl.kcal)} kcal</b> · ${txt} ${label}${dl.cls === "warn" ? " · <b>fuori dal ±10%: valuta le dosi o scegli un'altra opzione</b>" : ""}</p>`;
}
// pasto del piano per data e momento (riferimento per le sostituzioni)
function planMeal(date, slot) { return state.plan?.days?.find((d) => d.weekday === weekdayOf(date))?.meals.find((m) => m.slot === slot) ?? null; }
function nutriHtml(items) {
  const v = nutriSum(items);
  return v ? `<p class="meta nutri">Valori indicativi: <b>${Math.round(v.kcal)} kcal</b> · proteine ${Math.round(v.p)} g · carboidrati ${Math.round(v.c)} g · grassi ${Math.round(v.f)} g</p>` : "";
}

// ---------------------------------------------------------------- OGGI
function renderToday() {
  const today = isoDate(new Date());
  $("#today-title").textContent = dayName(today) + (activityOf(weekdayOf(today)) ? ` · 🏃 ${activityOf(weekdayOf(today))}` : "");
  $("#today-kcal").textContent = state.plan?.kcal ? `piano: ${Math.round(state.plan.kcal)} kcal` : "";
  const el = $("#today-list");
  if (!state.plan) { el.innerHTML = noPlanHtml; return; }
  const w = state.weeks[isoDate(mondayOf())];
  const day = w?.days.find((d) => d.date === today);
  if (!day) { el.innerHTML = `<div class="empty"><p>La settimana non è ancora pronta.</p><button class="primary" data-go="week">Prepara la settimana</button></div>`; return; }
  const tot = nutriSum(day.meals.flatMap((m) => m.items ?? []));
  const refDay = nutriSum(state.plan.days.find((x) => x.weekday === weekdayOf(today))?.meals.flatMap((m) => m.items) ?? []);
  if (tot) $("#today-kcal").textContent = `≈ ${Math.round(tot.kcal)} kcal stimate${refDay && Math.abs(tot.kcal - refDay.kcal) >= 20 ? ` (piano del giorno ≈ ${Math.round(refDay.kcal)}, ${signed(tot.kcal - refDay.kcal)})` : state.plan.kcal ? ` (piano: ${Math.round(state.plan.kcal)})` : ""} · P ${Math.round(tot.p)} g · C ${Math.round(tot.c)} g · G ${Math.round(tot.f)} g`;
  el.innerHTML = sortMeals(state.plan, day.meals).map((m) => `<div class="today-meal">${mealCard(today, m, day.meals.indexOf(m))}${statusBar(today, m.slot)}</div>`).join("");
}

// ---------------------------------------------------------------- DIARIO
let diaryMonday = mondayOf();
const dctx = () => ({ weeks: state.weeks, plan: state.plan });
const slotName = (k) => slotLabel(state.plan, k);
function sparkline(points) {
  if (points.length < 2) return points.length ? `<p class="meta">Un solo valore: aggiungine altri per vedere l'andamento.</p>` : `<p class="meta">Nessun peso registrato.</p>`;
  const W = 600, H = 120, P = 14;
  const xs = points.map((p) => parseIso(p.date).getTime()), ys = points.map((p) => p.kg);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys) - 0.5, y1 = Math.max(...ys) + 0.5;
  const X = (t) => P + ((t - x0) / Math.max(1, x1 - x0)) * (W - 2 * P), Y = (v) => H - P - ((v - y0) / (y1 - y0)) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(p.kg).toFixed(1)}`).join(" ");
  return `<svg class="dy-spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="Andamento del peso"><path d="${d}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>${points.map((p, i) => `<circle cx="${X(xs[i]).toFixed(1)}" cy="${Y(p.kg).toFixed(1)}" r="3.5" fill="var(--accent)"><title>${esc(dayName(p.date, { day: "numeric", month: "short" }))}: ${esc(String(p.kg).replace(".", ","))} kg</title></circle>`).join("")}
    <text x="${P}" y="12" font-size="11" fill="var(--muted)">${esc(String(Math.max(...ys)).replace(".", ","))} kg</text><text x="${P}" y="${H - 2}" font-size="11" fill="var(--muted)">${esc(String(Math.min(...ys)).replace(".", ","))} kg</text></svg>`;
}
function renderDiary() {
  const dates = weekDates(diaryMonday), today = isoDate(new Date());
  $("#dy-label").textContent = `${dayName(dates[0], { day: "numeric", month: "short" })} – ${dayName(dates[6], { day: "numeric", month: "short", year: "numeric" })}`;
  if (!state.plan) { $("#dy-stats").innerHTML = noPlanHtml; $("#dy-days").innerHTML = ""; }
  else {
    const st = Diary.stats(state.diary, dates, dctx(), today);
    $("#dy-stats").innerHTML = [["Aderenza", st.adherence == null ? "—" : `${st.adherence}%`, "pasti fatti su quelli segnati"], ["Fatti", st.done, ""], ["Saltati", st.skip, ""], ["Sostituiti", st.swap, ""], ["Da segnare", st.unmarked, "fino a oggi"]]
      .map(([n, v, h]) => `<div class="tile"><div class="n">${n}</div><div class="p">${esc(v)}</div>${h ? `<small class="meta">${h}</small>` : ""}</div>`).join("");
    $("#dy-days").innerHTML = dates.map((d) => {
      const meals = Diary.plannedMeals(d, dctx());
      if (!meals.length) return "";
      const w = state.diary[d]?.weight;
      return `<div class="kb-card dy-day${d === today ? " is-today" : ""}"><div class="kb-head"><b>${esc(dayName(d, { weekday: "long", day: "numeric" }))}</b>${w != null ? `<span class="pill">${esc(String(w).replace(".", ","))} kg</span>` : ""}</div>
        ${meals.map((m) => `<div class="dy-meal"><span><b>${esc(slotName(m.slot))}</b> <small class="meta">${esc(m.title)}</small>${state.diary[d]?.meals?.[m.slot]?.note ? `<small class="dy-note">${esc(state.diary[d].meals[m.slot].note)}</small>` : ""}</span>${d <= today ? statusBar(d, m.slot) : `<span class="meta">—</span>`}</div>`).join("")}</div>`;
    }).join("");
  }
  const ws = Diary.weights(state.diary);
  $("#dy-wmeta").textContent = ws.length ? `ultimo: ${String(ws.at(-1).kg).replace(".", ",")} kg (${dayName(ws.at(-1).date, { day: "numeric", month: "short" })})` : "";
  if (!$("#dy-wdate").value) $("#dy-wdate").value = today;
  $("#dy-chart").innerHTML = sparkline(ws.slice(-60));
}
$("#dy-prev").onclick = () => { diaryMonday = new Date(diaryMonday); diaryMonday.setDate(diaryMonday.getDate() - 7); renderDiary(); };
$("#dy-next").onclick = () => { diaryMonday = new Date(diaryMonday); diaryMonday.setDate(diaryMonday.getDate() + 7); renderDiary(); };
$("#dy-wform").addEventListener("submit", (e) => { e.preventDefault(); Diary.setWeight(state.diary, $("#dy-wdate").value || isoDate(new Date()), $("#dy-wkg").value); saveDiary(); $("#dy-wkg").value = ""; renderDiary(); });
const last4 = () => { const m = mondayOf(); m.setDate(m.getDate() - 21); return Array.from({ length: 28 }, (_, i) => { const x = new Date(m); x.setDate(x.getDate() + i); return isoDate(x); }); };
$("#dy-summary").onclick = async () => {
  const text = Diary.summaryText(state.diary, weekDates(diaryMonday), dctx(), { today: isoDate(new Date()), slotName });
  try { if (navigator.share) { await navigator.share({ title: "Diario alimentare", text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); alert("Riepilogo copiato negli appunti."); } catch { download(`diario-${isoDate(diaryMonday)}.txt`, text, "text/plain"); }
};
$("#dy-csv").onclick = () => download(`diario-${isoDate(new Date())}.csv`, "\ufeff" + Diary.csv(state.diary, last4(), dctx(), { slotName }), "text/csv");

// ---------------------------------------------------------------- nozioni e notizie
let tipOffset = 0, newsData = null, newsShown = 8, newsLang = "it";
async function renderTip() {
  const { tipOfDay } = await import("./tips.js");
  const t = tipOfDay(new Date(), tipOffset);
  $("#tip-title").textContent = t.t; $("#tip-body").textContent = t.b;
  $("#tip-src").textContent = t.s[0]; $("#tip-src").href = t.s[1];
}
$("#tip-next").onclick = async () => { tipOffset++; await renderTip(); play($("#tip-card"), "swap"); };
async function loadNews() {
  if (newsData) return newsData;
  try { const r = await fetch("data/news.json", { cache: "no-cache" }); if (r.ok) newsData = await r.json(); } catch {}
  return newsData;
}
async function renderNews() {
  const d = await loadNews();
  const box = $("#news-box");
  if (!d?.items?.length) { box.hidden = true; return; }
  box.hidden = false;
  const items = d.items.filter((i) => newsLang === "all" || i.lang === newsLang);
  $("#news-meta").textContent = `Aggiornate il ${new Date(d.updated).toLocaleDateString("it-IT", { day: "numeric", month: "long" })} · ${items.length} notizie`;
  $("#news-list").innerHTML = items.slice(0, newsShown).map((i) => safeUrl(i.url) ? `<li><a href="${esc(safeUrl(i.url))}" target="_blank" rel="noopener noreferrer">${esc(i.title)}</a>
    <div class="src"><span class="tag">${esc(i.source)}</span><span>${esc(new Date(i.date).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" }))}</span>${i.lang === "en" ? "<span>in inglese</span>" : ""}</div></li>` : "").join("");
  $("#news-more").hidden = items.length <= newsShown;
}
$("#news-more").onclick = () => { newsShown += 8; renderNews(); };
document.querySelectorAll("#news-lang button").forEach((b) => b.onclick = () => {
  newsLang = b.dataset.v; newsShown = 8;
  document.querySelectorAll("#news-lang button").forEach((x) => x.classList.toggle("on", x === b));
  renderNews();
});

// ---------------------------------------------------------------- SPESA
function shopText(sh) {
  const out = [`Lista della spesa ${weekKey()}`];
  for (const s of sh.sections) {
    out.push("", s.name.toUpperCase());
    for (const it of s.items) out.push(`${sh.checked?.[it.name] ? "☑" : "☐"} ${it.name} — ${it.buy || it.need}`);
  }
  return out.join("\n");
}
function renderShop() {
  renderPantry();
  const w = curWeek(), el = $("#shop-list");
  const dates = weekDates(state.monday);
  $("#shop-week").textContent = `${dayName(dates[0], { day: "numeric", month: "short" })} – ${dayName(dates[6], { day: "numeric", month: "short" })} · ${settings().people} pers.`;
  for (const id of ["#shop-gen", "#shop-basic"]) $(id).disabled = !w;
  const sh = state.shop[weekKey()];
  for (const id of ["#shop-share", "#shop-clear"]) $(id).disabled = !sh;
  $("#shop-tips").hidden = true;
  if (!w) { el.innerHTML = `<div class="empty"><p>Prepara prima il menu di questa settimana.</p><button class="primary" data-go="week">Vai alla Settimana</button></div>`; $("#shop-meta").textContent = ""; return; }
  if (!sh) { el.innerHTML = `<p class="empty">Crea la lista: <b>Organizza con AI</b> la ordina per reparto con confezioni e prezzi indicativi; <b>Lista semplice</b> somma le quantità del menu.</p>`; $("#shop-meta").textContent = ""; return; }
  const n = sh.sections.reduce((a, s) => a + s.items.length, 0), done = Object.values(sh.checked ?? {}).filter(Boolean).length;
  if (sh.share) pullShared();
  $("#shop-meta").textContent = `${sh.share ? "🔗 condivisa · " : ""}${done}/${n} presi${sh.total ? ` · spesa stimata ≈ ${Number(sh.total).toLocaleString("it-IT", { style: "currency", currency: "EUR" })}` : ""}${sh.stale ? " · il menu è cambiato dopo la creazione della lista: rigenerala" : ""}`;
  el.innerHTML = sh.sections.map((s) => `
    <h2>${esc(s.name)}</h2>
    <ul class="rows shop">${s.items.map((it) => `
      <li class="${sh.checked?.[it.name] ? "done" : ""}">
        <label><input type="checkbox" data-item="${esc(it.name)}" ${sh.checked?.[it.name] ? "checked" : ""}>
          <span class="nm"><b>${esc(it.name)}</b><small>${esc([it.need, it.buy].filter(Boolean).join(" → "))}${it.note ? ` · ${esc(it.note)}` : ""}</small></span></label>
        <span class="px">${it.price_eur != null && !isNaN(it.price_eur) ? esc(Number(it.price_eur).toLocaleString("it-IT", { style: "currency", currency: "EUR" })) : ""}<button class="have" data-have="${esc(it.name)}" title="Ce l'ho già: sposta in dispensa" aria-label="Ce l'ho già">🏠</button></span>
      </li>`).join("")}</ul>`).join("") + (Object.keys(sh.extra ?? {}).length ? `<h2>Aggiunti alla lista condivisa</h2><ul class="rows shop">${Object.values(sh.extra).map((x) => `<li class="${sh.checked?.[x.name] ? "done" : ""}"><label><input type="checkbox" data-item="${esc(x.name)}" ${sh.checked?.[x.name] ? "checked" : ""}><span class="nm"><b>${esc(x.name)}</b><small>${esc(x.need || "")}</small></span></label><span></span></li>`).join("")}</ul>` : "") + (sh.covered?.length ? `<h2>Già in dispensa</h2><ul class="rows shop covered">${sh.covered.map((c) => `<li><span class="nm"><b>${esc(c.name)}</b><small>${esc(c.need)}</small></span><span></span></li>`).join("")}</ul>` : "");
  el.querySelectorAll("[data-have]").forEach((b) => b.onclick = () => {
    const it = sh.sections.flatMap((x) => x.items).find((x) => x.name === b.dataset.have);
    const q = it?.qty != null ? it : parseItem(`${it?.name} ${it?.need}`) ?? {};
    addPantry(it.name, q.qty ?? null, q.unit || "g");
  });
  el.querySelectorAll("input[data-item]").forEach((c) => c.onchange = () => {
    sh.checked = { ...sh.checked, [c.dataset.item]: c.checked };
    sh.checkedT = { ...sh.checkedT, [c.dataset.item]: { v: c.checked, t: Date.now() } };
    saveShop(); pushShared(); renderShop();
    if (!c.checked) return;
    play([...el.querySelectorAll("input[data-item]")].find((x) => x.dataset.item === c.dataset.item)?.closest("li"), "tick");
    if ([...el.querySelectorAll("input[data-item]")].every((x) => x.checked)) burst(document.body, ["🛒", "🥦", "🍅", "🥕", "🍋", "🥖", "🧀", "🍎"]);
  });
  if (sh.tips?.length || sh.sources?.length) {
    $("#shop-tips").hidden = false;
    $("#shop-tips").innerHTML = `${sh.tips?.length ? `<b>Consigli</b><ul class="eq">${sh.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${sh.sources?.length ? `<p class="sources">Fonti: ${sh.sources.slice(0, 8).map((s) => safeUrl(s.url) ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : "").join(" · ")}</p>` : ""}`;
  }
}
const keepShare = (old) => old?.share ? { share: { ...old.share, listT: Date.now() }, extra: old.extra ?? {}, checkedT: old.checkedT ?? {} } : { extra: old?.extra ?? {}, checkedT: old?.checkedT ?? {} };
function buildLocalList() {
  const { items, covered } = Chef.applyPantry(aggregate(curWeek(), settings().people), state.pantry);
  state.shop[weekKey()] = { ...keepShare(state.shop[weekKey()]), ...Chef.organizeLocal(items), covered: Object.values(covered.reduce((a, c) => { const n = Chef.displayName(c.food); const k = `${n}|${c.unit}`; a[k] = a[k] ? { ...a[k], qty: a[k].qty == null || c.qty == null ? null : a[k].qty + c.qty } : { name: n, qty: c.qty, unit: c.unit }; return a; }, {})).map((c) => ({ name: c.name, need: prettyQty(c.qty, c.unit) })),
    checked: state.shop[weekKey()]?.checked ?? {}, createdAt: new Date().toISOString(), menuAt: menuStamp(curWeek()) };
  saveShop(); pushShared();
}
$("#shop-basic").onclick = () => { buildLocalList(); renderShop(); };
const savePantry = () => { ls.set("pantry", state.pantry); const sh = state.shop[weekKey()]; if (sh && !sh.ai && curWeek()) buildLocalList(); renderShop(); };
function addPantry(food, qty, unit) {
  if (!food.trim()) return;
  state.pantry[Chef.pantryKey(food)] = { food: food.trim(), qty: qty == null || qty === "" || isNaN(qty) ? null : Number(qty), unit: unit || "g" };
  savePantry();
}
$("#pantry-form").addEventListener("submit", (e) => { e.preventDefault(); addPantry($("#pantry-food").value, $("#pantry-qty").value === "" ? null : $("#pantry-qty").value, $("#pantry-unit").value); $("#pantry-food").value = ""; $("#pantry-qty").value = ""; });
function renderPantry() {
  const list = Object.entries(state.pantry).sort((a, b) => a[1].food.localeCompare(b[1].food, "it"));
  $("#pantry-n").textContent = list.length ? `(${list.length})` : "";
  $("#pantry-list").innerHTML = list.map(([k, v]) => `<li><span class="nm"><b>${esc(v.food)}</b><small>${v.qty == null ? "sempre in casa" : esc(prettyQty(v.qty, v.unit))}</small></span><span></span><button class="linkbtn" data-pdel="${esc(k)}">Rimuovi</button></li>`).join("") || `<li><span class="meta">Dispensa vuota.</span></li>`;
  $("#pantry-list").querySelectorAll("[data-pdel]").forEach((b) => b.onclick = () => { delete state.pantry[b.dataset.pdel]; savePantry(); });
}
$("#shop-gen").onclick = async () => {
  if (needKey()) return;
  const key = weekKey(), w = curWeek(), s = settings();
  const t = startTask($("#shop-status"), "Claude organizza la spesa…");
  try {
    const res = await AI.organizeShopping({ settings: s, items: aggregate(w, s.people), people: s.people, dates: weekDates(state.monday), onProgress: t.progress, signal: t.ctrl.signal });
    state.shop[key] = { ...keepShare(state.shop[key]), ...res, checked: state.shop[key]?.checked ?? {}, createdAt: new Date().toISOString(), menuAt: menuStamp(w), ai: true };
    saveShop(); pushShared(); t.done(); render();
  } catch (e) { t.done(e); }
};
// ---- lista condivisa (proprietario)
let SL = null, sharePushT = null;
const shareDoc = (sh) => ({
  title: `Spesa ${$("#shop-week").textContent.split(" · ")[0]}`, week: weekKey(), listT: sh.share?.listT ?? 0,
  sections: sh.sections.map((s) => ({ name: s.name, items: s.items.map((i) => ({ name: i.name, need: i.need, buy: i.buy, note: i.note })) })),
  checked: Object.fromEntries(Object.entries(sh.checked ?? {}).map(([k, v]) => [k, sh.checkedT?.[k] ?? { v, t: 0 }])),
  extra: sh.extra ?? {},
});
function applyShared(sh, doc) {
  sh.checkedT = doc.checked ?? {};
  sh.checked = Object.fromEntries(Object.entries(sh.checkedT).map(([k, v]) => [k, !!v.v]));
  sh.extra = doc.extra ?? {};
}
function pushShared() {
  const key = weekKey(), sh = state.shop[key];
  if (!sh?.share) return;
  clearTimeout(sharePushT);
  sharePushT = setTimeout(async () => {
    try { SL ??= await import("./sharelist.js"); const doc = await SL.push(sh.share.key, shareDoc(sh)); applyShared(sh, doc); saveShop(); if (weekKey() === key) renderShopQuiet(); }
    catch { /* nuovo tentativo alla prossima modifica o apertura */ }
  }, 800);
}
async function pullShared(force) {
  const key = weekKey(), sh = state.shop[key];
  if (!sh?.share || (!force && Date.now() - sharePullAt < 8000)) return;
  sharePullAt = Date.now();
  try {
    SL ??= await import("./sharelist.js");
    const doc = await SL.pull(sh.share.key);
    if (!doc) { pushShared(); return; }
    const before = JSON.stringify([sh.checkedT, sh.extra]);
    applyShared(sh, SL.mergeList(shareDoc(sh), doc));
    if (JSON.stringify([sh.checkedT, sh.extra]) !== before) { saveShop(); if (weekKey() === key) renderShopQuiet(); }
  } catch {}
}
let quiet = false;
function renderShopQuiet() { if (quiet) return; quiet = true; try { if (!document.querySelector("#tab-shop.active")) return; renderShop(); } finally { quiet = false; } }
setInterval(() => { if (!document.hidden && document.querySelector("#tab-shop.active")) pullShared(true); }, 20000);
function openShareDlg(sh) {
  $("#share-url").value = SL.shareUrl(sh.share.key);
  $("#share-dlg").showModal();
}
$("#shop-live").onclick = async () => {
  const sh = state.shop[weekKey()]; if (!sh) return;
  SL ??= await import("./sharelist.js");
  if (!sh.share) { sh.share = { key: SL.newKey(), listT: Date.now() }; saveShop(); try { applyShared(sh, await SL.push(sh.share.key, shareDoc(sh))); saveShop(); } catch (e) { alert(`Impossibile creare la lista condivisa: ${e.message}`); delete sh.share; saveShop(); return; } }
  openShareDlg(sh); renderShop();
};
$("#share-copy").onclick = async () => { try { await navigator.clipboard.writeText($("#share-url").value); $("#share-copy").textContent = "Copiato"; } catch { $("#share-url").select(); } };
$("#share-send").onclick = async () => { try { await navigator.share({ title: "Lista della spesa", url: $("#share-url").value }); } catch (e) { if (e?.name !== "AbortError") $("#share-copy").click(); } };
$("#share-stop").onclick = async () => {
  const sh = state.shop[weekKey()]; if (!sh?.share) return;
  if (!confirm("Smettere di condividere? Il link non funzionerà più.")) return;
  const { deleteBox, derive } = await import("./sync.js");
  try { await deleteBox((await derive(sh.share.key, "list")).id); } catch {}
  delete sh.share; saveShop(); $("#share-dlg").close(); renderShop();
};

$("#shop-clear").onclick = () => {
  const sh = state.shop[weekKey()]; if (!sh) return;
  sh.sections = sh.sections.map((s) => ({ ...s, items: s.items.filter((it) => !sh.checked?.[it.name]) })).filter((s) => s.items.length);
  sh.checked = {}; saveShop(); renderShop();
};
$("#shop-share").onclick = async () => {
  const sh = state.shop[weekKey()]; if (!sh) return;
  const text = shopText(sh);
  try { if (navigator.share) { await navigator.share({ title: "Lista della spesa", text }); return; } } catch (e) { if (e?.name === "AbortError") return; }
  try { await navigator.clipboard.writeText(text); alert("Lista copiata negli appunti."); } catch { download(`spesa-${weekKey()}.txt`, text, "text/plain"); }
};

// ---------------------------------------------------------------- impostazioni
function openSettings(msg) {
  const s = settings();
  $("#set-key").value = s.key; $("#set-persist").checked = !!ls.get("key");
  $("#set-model").value = s.model; $("#set-people").value = s.people;
  $("#set-city").value = s.city; $("#set-store").value = s.store; $("#set-prefs").value = s.prefs;
  renderSyncSettings();
  $("#set-motion").checked = document.documentElement.dataset.motion !== "off"; $("#set-motion-hint").hidden = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  $("#set-alarm").value = String(s.alarm); $("#set-notify").checked = !!s.notify && notifyAllowed();
  if (msg) $("#set-key").placeholder = msg;
  $("#set-dlg").showModal();
}
$("#set-btn").onclick = () => openSettings();
// salvataggio all'invio del modulo (sincrono con il clic su "Salva"; l'evento "close" arriva più tardi)
$("#set-form").addEventListener("submit", (ev) => {
  if (ev.submitter?.value !== "ok") return;
  const key = $("#set-key").value.trim();
  ls.set("key", null); ss.set("key", null);
  if (key) { if ($("#set-persist").checked) ls.set("key", key); else ss.set("key", key); }
  ls.set("settings", { model: $("#set-model").value, people: Math.min(12, Math.max(1, Number($("#set-people").value) || 1)),
    city: $("#set-city").value.trim(), store: $("#set-store").value.trim(), prefs: $("#set-prefs").value.trim(),
    alarm: Number($("#set-alarm").value) || 0, notify: $("#set-notify").checked });
  scheduleReminders();
  render();
});
$("#set-export").onclick = () => download(`kitchenbort-backup-${isoDate(new Date())}.json`,
  JSON.stringify({ app: "KitchenBort", version: VERSION, plan: state.plan, weeks: state.weeks, shop: state.shop, pantry: state.pantry, diary: state.diary, sweets: state.sweets, book: state.book, bimby: state.bimby, settings: ls.get("settings", {}) }, null, 1), "application/json");
$("#set-import").onchange = async (ev) => {
  const f = ev.target.files?.[0]; ev.target.value = ""; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== "KitchenBort") throw new Error("file non valido");
    state.plan = j.plan ?? null; state.weeks = j.weeks ?? {}; state.shop = j.shop ?? {}; state.pantry = j.pantry ?? {}; state.diary = j.diary ?? {}; state.sweets = j.sweets ?? {}; state.book = j.book ?? null; state.bimby = j.bimby ?? {};
    ls.set("plan", state.plan); ls.set("weeks", state.weeks); ls.set("shop", state.shop); ls.set("pantry", state.pantry); ls.set("diary", state.diary); ls.set("sweets", state.sweets); ls.set("book", state.book); ls.set("bimby", state.bimby); if (j.settings) ls.set("settings", j.settings);
    $("#set-dlg").close(); render(); alert("Backup importato.");
  } catch (e) { alert(`Impossibile importare: ${e.message}`); }
};
$("#set-wipe").onclick = () => {
  if (!confirm("Eliminare piano, menu, liste, diario, ricette, impostazioni e chiave API da questo dispositivo?")) return;
  raw.set("kb.synckey", null); raw.set("kb.syncmeta", null); raw.set("kb.synclast", null);
  for (const k of ["plan", "weeks", "shop", "pantry", "diary", "sweets", "book", "bimby", "sweetview", "settings", "key"]) ls.set(k, null, true);
  ss.set("key", null);
  Object.assign(state, { plan: null, weeks: {}, shop: {}, pantry: {}, diary: {}, sweets: {}, book: null });
  $("#set-dlg").close(); render();
};

// ---------------------------------------------------------------- promemoria (notifiche dall'app)
const notifyAllowed = () => "Notification" in window && Notification.permission === "granted";
let reminderTimers = [];
async function showReminder(r) {
  const opts = { body: r.body, tag: `kb-${r.slot}`, icon: "icon-192.png", badge: "icon-192.png" };
  try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg) { await reg.showNotification(r.title, opts); return; } } catch {}
  try { new Notification(r.title, opts); } catch {}
}
function scheduleReminders() {
  reminderTimers.forEach(clearTimeout); reminderTimers = [];
  const s = settings();
  if (!s.notify || !notifyAllowed() || !state.plan) return;
  const today = isoDate(new Date());
  const day = state.weeks[isoDate(mondayOf())]?.days.find((d) => d.date === today);
  for (const r of remindersFor(state.plan, day, new Date(), s.alarm || 0)) {
    const ms = r.at - Date.now();
    if (ms < 2 ** 31 - 1) reminderTimers.push(setTimeout(() => showReminder(r), ms));
  }
}
$("#set-motion").addEventListener("change", (e) => setMotion(e.target.checked));
$("#set-notify").addEventListener("change", async (e) => {
  if (!e.target.checked) return;
  if (!("Notification" in window)) { alert("Questo browser non supporta le notifiche. Usa l'avviso nel calendario (.ics)."); e.target.checked = false; return; }
  const p = await Notification.requestPermission();
  if (p !== "granted") { alert("Notifiche non autorizzate: puoi attivarle dalle impostazioni del browser. L'avviso nel calendario funziona comunque."); e.target.checked = false; }
});
document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleReminders(); });

// ---------------------------------------------------------------- sincronizzazione tra dispositivi
function onLocalChange(k) {
  if (!SYNC_KEYS.includes(k)) return;
  const m = syncMeta(); m[k] = Date.now(); raw.set("kb.syncmeta", JSON.stringify(m));
  if (raw.get("kb.synckey")) { clearTimeout(syncTimer); syncTimer = setTimeout(() => syncNow(), 3000); }
}
function localDoc() {
  const m = syncMeta(), doc = {};
  for (const k of ["plan", "weeks", "shop", "pantry", "diary", "sweets", "book"]) doc[k] = { t: m[k] ?? 0, v: ls.get(k) };
  const { notify, ...shared } = ls.get("settings", {}) ?? {}; // le notifiche restano per dispositivo
  doc.settings = { t: m.settings ?? 0, v: shared };
  if (raw.get("kb.syncapi") === "1") doc.secret = { t: m.key ?? 0, v: ls.get("key") || ss.get("key") || null };
  return doc;
}
function applyDoc(doc, local) {
  const m = syncMeta();
  for (const k of ["plan", "weeks", "shop", "pantry", "diary", "sweets", "book", "settings"]) {
    const d = doc[k]; if (!d || JSON.stringify(d) === JSON.stringify(local[k])) continue;
    const v = k === "settings" ? { ...(d.v ?? {}), notify: !!ls.get("settings", {})?.notify } : d.v;
    ls.set(k, v, true); m[k] = d.t;
  }
  if (doc.secret && raw.get("kb.syncapi") === "1" && doc.secret.t > (m.key ?? 0) && doc.secret.v) { ls.set("key", doc.secret.v, true); m.key = doc.secret.t; }
  raw.set("kb.syncmeta", JSON.stringify(m));
  Object.assign(state, { plan: ls.get("plan"), weeks: ls.get("weeks", {}), shop: ls.get("shop", {}), pantry: ls.get("pantry", {}), diary: ls.get("diary", {}), sweets: ls.get("sweets", {}), book: ls.get("book"), bimby: ls.get("bimby", {}) });
  render();
}
function syncStatus(text, err) {
  const el = $("#sync-status"); if (!el) return;
  el.textContent = text; el.classList.toggle("err-text", !!err);
}
async function syncNow() {
  const key = raw.get("kb.synckey");
  if (!key || syncBusy || !navigator.onLine) return;
  syncBusy = true;
  try {
    Sync ??= await import("./sync.js");
    syncCreds = syncCreds?.k === key ? syncCreds : { k: key, ...(await Sync.derive(key)) };
    const box = await Sync.fetchBox(syncCreds.id);
    const remote = box ? await Sync.unseal(box, syncCreds.key) : {};
    const local = localDoc();
    const { doc, pull, push } = Sync.merge(local, remote);
    if (pull) applyDoc(doc, local);
    if (push || !box) await Sync.putBox(syncCreds.id, await Sync.seal(doc, syncCreds.key));
    raw.set("kb.synclast", new Date().toISOString());
    syncStatus(`Attiva · ultima sincronizzazione alle ${new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`);
  } catch (e) {
    syncStatus(e?.name === "OperationError" ? "Chiave non valida per i dati sul server." : `Sincronizzazione non riuscita: ${e?.message ?? e}`, true);
  } finally { syncBusy = false; }
}
function renderSyncSettings() {
  const key = raw.get("kb.synckey");
  $("#sync-off").hidden = !!key; $("#sync-on").hidden = !key; $("#sync-keybox").hidden = !key;
  $("#sync-key").textContent = key ? key.match(/.{1,5}/g).join("-") : "";
  $("#sync-api").checked = raw.get("kb.syncapi") === "1";
  if (!key) syncStatus("Non attiva.");
  else if (!$("#sync-status").textContent.startsWith("Attiva")) syncStatus(raw.get("kb.synclast") ? `Attiva · ultima sincronizzazione ${new Date(raw.get("kb.synclast")).toLocaleString("it-IT")}` : "Attiva.");
}
async function startSync(key) {
  Sync ??= await import("./sync.js");
  raw.set("kb.synckey", Sync.normKey(key)); syncCreds = null;
  renderSyncSettings(); syncStatus("Sincronizzazione in corso…");
  await syncNow(); renderSyncSettings();
}
$("#sync-new").onclick = async () => {
  Sync ??= await import("./sync.js");
  const k = Sync.newKey();
  await startSync(k);
  alert(`Chiave di sincronizzazione:\n\n${k}\n\nInseriscila sugli altri dispositivi con «Ho già una chiave». Conservala: senza la chiave i dati sul server non si possono leggere.`);
};
$("#sync-link").onclick = async () => {
  Sync ??= await import("./sync.js");
  const k = prompt("Inserisci la chiave di sincronizzazione (25 caratteri, es. ABCDE-FGHJK-…)", "");
  if (k == null) return;
  if (!Sync.validKey(k)) { alert("Chiave non valida: controlla di averla copiata per intero."); return; }
  await startSync(k);
};
$("#sync-now").onclick = async () => { syncStatus("Sincronizzazione in corso…"); await syncNow(); };
$("#sync-stop").onclick = () => {
  if (!confirm("Disattivare la sincronizzazione su questo dispositivo? I dati restano qui e sugli altri dispositivi.")) return;
  raw.set("kb.synckey", null); raw.set("kb.synclast", null); syncCreds = null; renderSyncSettings();
};
$("#sync-copy").onclick = async () => { try { await navigator.clipboard.writeText($("#sync-key").textContent); $("#sync-copy").textContent = "Copiata"; } catch {} };
$("#sync-api").onchange = (e) => { raw.set("kb.syncapi", e.target.checked ? "1" : null); onLocalChange("key"); };
document.addEventListener("visibilitychange", () => { if (!document.hidden) syncNow(); });
addEventListener("online", () => syncNow());
setInterval(() => { if (!document.hidden) syncNow(); }, 120000);

// ---------------------------------------------------------------- lista condivisa aperta da un link
let sharedState = null;
async function openSharedView(key) {
  SL ??= await import("./sharelist.js");
  document.body.classList.add("shared-mode");
  $("#shared").hidden = false;
  sharedState = { key, doc: null, timer: null };
  const load = async () => {
    try {
      const doc = await SL.pull(key);
      if (!doc) { $("#sh-meta").textContent = "Lista non trovata: il link potrebbe essere scaduto o non più condiviso."; return; }
      sharedState.doc = SL.mergeList(sharedState.doc, doc);
      renderShared();
    } catch (e) { $("#sh-meta").textContent = navigator.onLine ? `Impossibile caricare la lista: ${e.message}` : "Sei offline."; }
  };
  await load();
  sharedState.timer = setInterval(() => { if (!document.hidden) load(); }, 15000);
}
function renderShared() {
  const d = sharedState.doc;
  const ck = (n) => !!d.checked?.[n]?.v;
  const all = [...d.sections.flatMap((s) => s.items.map((i) => i.name)), ...Object.keys(d.extra ?? {})];
  $("#sh-title").textContent = d.title || "Lista della spesa";
  $("#sh-meta").textContent = `${all.filter(ck).length}/${all.length} presi · si aggiorna da sola`;
  const row = (name, sub) => `<li class="${ck(name) ? "done" : ""}"><label><input type="checkbox" data-sh="${esc(name)}" ${ck(name) ? "checked" : ""}><span class="nm"><b>${esc(name)}</b><small>${esc(sub)}</small></span></label><span></span></li>`;
  $("#sh-list").innerHTML = d.sections.map((s) => `<h2>${esc(s.name)}</h2><ul class="rows shop">${s.items.map((i) => row(i.name, [i.need, i.buy].filter(Boolean).join(" → "))).join("")}</ul>`).join("")
    + (Object.keys(d.extra ?? {}).length ? `<h2>Aggiunti</h2><ul class="rows shop">${Object.values(d.extra).map((x) => row(x.name, x.need || "")).join("")}</ul>` : "");
  $("#sh-list").querySelectorAll("[data-sh]").forEach((c) => c.onchange = async () => {
    d.checked = { ...d.checked, [c.dataset.sh]: { v: c.checked, t: Date.now() } };
    renderShared();
    try { sharedState.doc = SL.mergeList(d, await SL.push(sharedState.key, d)); renderShared(); } catch {}
  });
}
$("#sh-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("#sh-food").value.trim(); if (!name || !sharedState?.doc) return;
  const d = sharedState.doc;
  d.extra = { ...d.extra, [name]: { name, need: $("#sh-need").value.trim(), t: Date.now() } };
  $("#sh-food").value = ""; $("#sh-need").value = "";
  renderShared();
  try { sharedState.doc = SL.mergeList(d, await SL.push(sharedState.key, d)); renderShared(); } catch {}
});
$("#sh-close").onclick = () => {
  clearInterval(sharedState?.timer); sharedState = null;
  history.replaceState(null, "", location.pathname);
  document.body.classList.remove("shared-mode"); $("#shared").hidden = true; render();
};

// ---------------------------------------------------------------- RICETTE
const bimby = initBimby({ esc, get: () => state.bimby ?? {}, set: (v) => { state.bimby = v; ls.set("bimby", v); } });
const sweets = initSweets({ $, esc, bimby, get: () => state.sweets ?? {}, set: (v) => { state.sweets = v; ls.set("sweets", v); },
  book: { get: () => state.book, set: (v) => { const old = state.book; ls.set("book", v); if (v && ls.get("book")?.recipes?.length !== v.recipes.length) { ls.set("book", old); return false; } state.book = v; } },
  views: { get: () => ls.get("sweetview", {}), set: (v) => ls.set("sweetview", v) }, status: (html, kind) => setStatus($("#sweet-status"), html, kind) });

// iPhone ignora in parte i divieti di zoom della pagina: si blocca anche il gesto a due dita
for (const ev of ["gesturestart", "gesturechange"]) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener("touchmove", (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false });

// un tocco fuori dalla finestra di ricette e pasti la chiude (passando dalla X: chiede conferma se ci sono modifiche)
for (const d of document.querySelectorAll(".meal-dlg")) d.addEventListener("click", (e) => {
  if (e.target !== d) return;
  const r = d.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.querySelector(".dlg-x").requestSubmit();
});

// ---------------------------------------------------------------- avvio
function render() {
  // la lista della spesa segnala se il menu è cambiato dopo la sua creazione
  const sh = state.shop[weekKey()], w = curWeek();
  if (sh && w) sh.stale = sh.menuAt !== menuStamp(w);
  const tab = tabs.find((b) => b.getAttribute("aria-selected") === "true")?.dataset.tab;
  if (tab === "today") { renderToday(); renderTip(); renderNews(); }
  if (tab === "week") renderWeek();
  if (tab === "shop") renderShop();
  if (tab === "plan") renderPlan();
  if (tab === "diary") renderDiary();
  if (tab === "sweets") sweets.render();
}
applyTheme(localStorage.getItem("kb.theme") || "auto");
$("#foot").innerHTML = `KitchenBort v${VERSION} · i dati restano in questo browser · <a href="https://github.com/RickBortCost/KitchenBort" target="_blank" rel="noopener noreferrer">codice</a><br>Le indicazioni del tuo dietista prevalgono sempre sui suggerimenti dell'app.`;
const updOnline = () => document.body.classList.toggle("offline", !navigator.onLine);
addEventListener("online", updOnline); addEventListener("offline", updOnline); updOnline();
showTab(ss.get("tab") || (state.plan ? "today" : "plan"));
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
scheduleReminders();
syncNow();
{ const m = location.hash.match(/lista=([A-Za-z0-9-]{25,40})/); if (m) openSharedView(m[1].toUpperCase().replace(/[^A-Z0-9]/g, "")); }
