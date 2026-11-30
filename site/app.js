import * as AI from "./ai.js";
import { mondayOf, weekDates, weekdayOf, dayName, isoDate, parseIso, basicWeek, slotLabel, slotTime, sortMeals,
  aggregate, prettyQty, buildIcs, gcalUrl } from "./logic.js";

export const VERSION = "1.0.0";
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const safeUrl = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : null; } catch { return null; } };

// ---------------------------------------------------------------- archivio locale
const ls = {
  get(k, d = null) { try { const v = localStorage.getItem(`kb.${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { if (v == null) localStorage.removeItem(`kb.${k}`); else localStorage.setItem(`kb.${k}`, JSON.stringify(v)); } catch {} },
};
const ss = {
  get(k) { try { return sessionStorage.getItem(`kb.${k}`); } catch { return null; } },
  set(k, v) { try { if (v == null) sessionStorage.removeItem(`kb.${k}`); else sessionStorage.setItem(`kb.${k}`, v); } catch {} },
};

const state = {
  plan: ls.get("plan"),
  weeks: ls.get("weeks", {}),
  shop: ls.get("shop", {}),
  monday: mondayOf(),
};
const settings = () => {
  const s = ls.get("settings", {});
  return { model: "claude-opus-5-5", people: 1, city: "", store: "", prefs: "", ...s, key: ls.get("key") || ss.get("key") || "" };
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
  for (const b of tabs) b.setAttribute("aria-selected", String(b.dataset.tab === name));
  for (const p of document.querySelectorAll(".panel")) p.classList.toggle("active", p.id === `tab-${name}`);
  ss.set("tab", name);
  render();
}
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

// ---------------------------------------------------------------- PIANO
$("#plan-file").addEventListener("change", async (ev) => {
  const f = ev.target.files?.[0]; ev.target.value = "";
  if (!f) return;
  if (f.size > 30 * 1024 * 1024) { alert("Il PDF supera 30 MB."); return; }
  if (needKey()) return;
  const t = startTask($("#plan-status"), "Claude sta leggendo il piano…");
  try {
    const buf = new Uint8Array(await f.arrayBuffer());
    let bin = ""; for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    const plan = await AI.parsePlan({ settings: settings(), pdfBase64: btoa(bin), onProgress: t.progress, signal: t.ctrl.signal });
    plan.file = f.name; plan.loadedAt = new Date().toISOString();
    state.plan = plan; ls.set("plan", plan);
    t.done();
    render();
  } catch (e) { t.done(e); }
});

function renderPlan() {
  const p = state.plan, el = $("#plan-view");
  if (!p) { el.innerHTML = `<p class="empty">Nessun piano caricato. Carica il PDF del tuo piano dieta per iniziare.</p>`; return; }
  const wd = Number(ss.get("planDay")) || weekdayOf(isoDate(new Date()));
  const day = p.days?.find((d) => d.weekday === wd);
  const names = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  el.innerHTML = `
    <div class="kb-card">
      <div class="kb-head"><h3>${esc(p.title || "Piano dieta")}</h3>${p.kcal ? `<span class="pill">${esc(Math.round(p.kcal))} kcal/giorno</span>` : ""}</div>
      ${p.summary ? `<p>${esc(p.summary)}</p>` : ""}
      <p class="meta">File: ${esc(p.file ?? "")} · caricato il ${esc(new Date(p.loadedAt ?? Date.now()).toLocaleDateString("it-IT"))}</p>
      <div class="chips slots">${(p.slots ?? []).map((s) => `<span class="pill">${esc(s.name)} · ${esc(s.time)}</span>`).join("")}</div>
    </div>
    <h2>Menu del piano per giorno</h2>
    <div class="seg day-seg" id="plan-days">${names.map((n, i) => `<button data-v="${i + 1}" class="${i + 1 === wd ? "on" : ""}">${n}</button>`).join("")}</div>
    <div class="meal-list">${sortMeals(p, day?.meals ?? []).map((m) => `
      <div class="kb-card">
        <div class="kb-head"><b>${esc(slotLabel(p, m.slot))}</b><span class="meta">${esc(slotTime(p, m.slot))}</span></div>
        <ul class="ing">${m.items.map((i) => `<li><span>${esc(i.food)}${i.note ? ` <small>(${esc(i.note)})</small>` : ""}${i.alternatives?.length ? `<small class="alt">oppure ${i.alternatives.map((a) => esc(`${a.food}${a.qty != null ? ` ${prettyQty(a.qty, a.unit)}` : ""}`)).join(" · ")}</small>` : ""}</span><b>${esc(prettyQty(i.qty, i.unit))}</b></li>`).join("")}</ul>
        ${m.note ? `<p class="hint">${esc(m.note)}</p>` : ""}
      </div>`).join("") || `<p class="empty">Nessun pasto per questo giorno.</p>`}</div>
    ${p.equivalences?.length ? `<h2>Equivalenze e sostituzioni</h2><div class="kb-card"><ul class="eq">${p.equivalences.map((e) => `<li><b>${esc(e.group)}</b>: ${e.options.map((o) => esc(`${o.food} ${prettyQty(o.qty, o.unit)}`)).join(" = ")}</li>`).join("")}</ul></div>` : ""}
    ${p.rules?.length ? `<h2>Indicazioni generali</h2><div class="kb-card"><ul class="eq">${p.rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul></div>` : ""}
    <button class="ghost danger" id="plan-del">Rimuovi il piano</button>`;
  el.querySelectorAll("#plan-days button").forEach((b) => b.onclick = () => { ss.set("planDay", b.dataset.v); renderPlan(); });
  $("#plan-del").onclick = () => { if (confirm("Rimuovere il piano dieta? Menu e liste già preparati restano.")) { state.plan = null; ls.set("plan", null); render(); } };
}

// ---------------------------------------------------------------- SETTIMANA
const noPlanHtml = `<div class="empty"><p>Carica prima il tuo piano dieta.</p><button class="primary" data-go="plan">Vai al Piano</button></div>`;

function mealCard(date, m, i) {
  const p = state.plan;
  return `<button class="meal" data-date="${esc(date)}" data-i="${i}">
    <span class="meal-slot">${esc(slotLabel(p, m.slot))} <small>${esc(slotTime(p, m.slot))}</small>${m.variant ? ` <span class="tag new">variante</span>` : ""}</span>
    <span class="meal-title">${esc(m.title)}</span>
    <span class="meal-sub">${esc((m.items ?? []).map((x) => `${x.food} ${prettyQty(x.qty, x.unit)}`).join(" · "))}</span>
    ${m.prep_min ? `<span class="meal-time">⏱ ${esc(m.prep_min)} min</span>` : ""}
  </button>`;
}

function renderWeek() {
  const dates = weekDates(state.monday);
  $("#wk-label").textContent = `${dayName(dates[0], { day: "numeric", month: "short" })} – ${dayName(dates[6], { day: "numeric", month: "short", year: "numeric" })}`;
  const w = curWeek(), grid = $("#wk-grid");
  const hasPlan = !!state.plan;
  for (const id of ["#wk-gen", "#wk-gen-basic"]) $(id).disabled = !hasPlan;
  for (const id of ["#wk-ics", "#wk-gcal"]) $(id).disabled = !w;
  if (!hasPlan) { grid.innerHTML = noPlanHtml; $("#wk-meta").textContent = ""; return; }
  $("#wk-meta").textContent = w ? (w.source === "ai" ? `Menu con ricette preparato da Claude il ${new Date(w.createdAt).toLocaleDateString("it-IT")}. Tocca un pasto per dosi, ricetta e varianti.` : "Menu con gli alimenti del piano (senza ricette). Tocca un pasto per i dettagli o per cercare varianti.") : "Settimana non ancora preparata.";
  if (!w) { grid.innerHTML = `<p class="empty">Tocca <b>Prepara la settimana</b> per creare il menu con dosi e ricette.</p>`; return; }
  const today = isoDate(new Date());
  grid.innerHTML = w.days.map((d) => `
    <div class="wk-day${d.date === today ? " is-today" : ""}">
      <h3>${esc(dayName(d.date, { weekday: "long", day: "numeric" }))}</h3>
      ${sortMeals(state.plan, d.meals).map((m) => mealCard(d.date, m, d.meals.indexOf(m))).join("")}
    </div>`).join("");
}

$("#wk-prev").onclick = () => { state.monday.setDate(state.monday.getDate() - 7); state.monday = new Date(state.monday); render(); };
$("#wk-next").onclick = () => { state.monday.setDate(state.monday.getDate() + 7); state.monday = new Date(state.monday); render(); };
$("#wk-gen-basic").onclick = () => {
  if (curWeek() && !confirm("Sostituire il menu di questa settimana?")) return;
  state.weeks[weekKey()] = { ...basicWeek(state.plan, weekDates(state.monday)), createdAt: new Date().toISOString() };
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
$("#wk-ics").onclick = () => { const w = curWeek(); if (w) download(`kitchenbort-${weekKey()}.ics`, buildIcs(state.plan, w), "text/calendar"); };
$("#wk-gcal").onclick = () => {
  const w = curWeek(); if (!w) return;
  download(`kitchenbort-${weekKey()}.ics`, buildIcs(state.plan, w), "text/calendar");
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
  body.innerHTML = `
    <p class="meta">${esc(dayName(date))} · ${esc(slotLabel(p, m.slot))} · ${esc(slotTime(p, m.slot))}</p>
    <h3 class="meal-h">${esc(m.title)}</h3>
    ${m.variant ? `<p class="hint">Variante${m.why ? `: ${esc(m.why)}` : ""}${safeUrl(m.source_url) ? ` · <a href="${esc(safeUrl(m.source_url))}" target="_blank" rel="noopener noreferrer">${esc(m.source_title || "fonte")}</a>` : ""}</p>` : ""}
    <h4>Ingredienti e dosi${settings().people > 1 ? ` <small class="meta">(per persona)</small>` : ""}</h4>
    <ul class="ing">${(m.items ?? []).map((x) => `<li><span>${esc(x.food)}</span><b>${esc(prettyQty(x.qty, x.unit))}</b></li>`).join("")}</ul>
    ${m.recipe?.length ? `<h4>Preparazione${m.prep_min ? ` · ${esc(m.prep_min)} min` : ""}</h4><ol class="steps">${m.recipe.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
    ${m.tips ? `<p class="kb-tip">💡 ${esc(m.tips)}</p>` : ""}
    <div class="sec-row">
      <button class="primary" id="mv-var"><svg class="ic" aria-hidden="true"><use href="#i-sparkles"/></svg> Varianti dal web</button>
      <a class="ghost" href="${esc(gUrl)}" target="_blank" rel="noopener noreferrer">Aggiungi a Google Calendar</a>
      ${m.original ? `<button class="ghost" id="mv-reset">Ripristina originale</button>` : ""}
    </div>
    <div class="status" id="mv-status" hidden></div>
    <div id="mv-list"></div>`;
  const dlg = $("#meal-dlg");
  if (!dlg.open) dlg.showModal();
  $("#mv-reset")?.addEventListener("click", () => { day.meals[i] = m.original; w.changedAt = new Date().toISOString(); saveWeeks(); render(); openMeal(date, i); });
  $("#mv-var").onclick = async () => {
    if (needKey()) return;
    const t = startTask($("#mv-status"), "Claude cerca varianti compatibili con il piano…");
    try {
      const { variants, sources } = await AI.suggestVariants({ settings: settings(), plan: p, meal: m.original ?? m, slotName: slotLabel(p, m.slot), weekday: weekdayOf(date), onProgress: t.progress, signal: t.ctrl.signal });
      t.done();
      $("#mv-list").innerHTML = variants.map((v, k) => `
        <div class="kb-card variant">
          <b>${esc(v.title)}</b>
          ${v.why ? `<p class="hint">${esc(v.why)}</p>` : ""}
          <ul class="ing">${(v.items ?? []).map((x) => `<li><span>${esc(x.food)}</span><b>${esc(prettyQty(x.qty, x.unit))}</b></li>`).join("")}</ul>
          ${v.recipe?.length ? `<details><summary>Preparazione${v.prep_min ? ` · ${esc(v.prep_min)} min` : ""}</summary><ol class="steps">${v.recipe.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></details>` : ""}
          <div class="sec-row">
            <button class="primary" data-use="${k}">Usa questa variante</button>
            ${safeUrl(v.source_url) ? `<a class="ghost" href="${esc(safeUrl(v.source_url))}" target="_blank" rel="noopener noreferrer">${esc(v.source_title || "Ricetta originale")}</a>` : ""}
          </div>
        </div>`).join("") + (sources.length ? `<p class="sources">Fonti: ${sources.slice(0, 6).map((s) => safeUrl(s.url) ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : "").join(" · ")}</p>` : "")
        || `<p class="empty">Nessuna variante trovata.</p>`;
      $("#mv-list").querySelectorAll("[data-use]").forEach((b) => b.onclick = () => {
        const v = variants[Number(b.dataset.use)];
        day.meals[i] = { slot: m.slot, title: v.title, items: v.items ?? [], recipe: v.recipe ?? [], prep_min: v.prep_min ?? 0, tips: m.tips ?? "",
          variant: true, why: v.why, source_url: v.source_url, source_title: v.source_title, original: m.original ?? m };
        w.changedAt = new Date().toISOString();
        saveWeeks(); render(); openMeal(date, i);
      });
    } catch (e) { t.done(e); }
  };
}

// ---------------------------------------------------------------- OGGI
function renderToday() {
  const today = isoDate(new Date());
  $("#today-title").textContent = dayName(today);
  $("#today-kcal").textContent = state.plan?.kcal ? `${Math.round(state.plan.kcal)} kcal` : "";
  const el = $("#today-list");
  if (!state.plan) { el.innerHTML = noPlanHtml; return; }
  const w = state.weeks[isoDate(mondayOf())];
  const day = w?.days.find((d) => d.date === today);
  if (!day) { el.innerHTML = `<div class="empty"><p>La settimana non è ancora pronta.</p><button class="primary" data-go="week">Prepara la settimana</button></div>`; return; }
  el.innerHTML = sortMeals(state.plan, day.meals).map((m) => mealCard(today, m, day.meals.indexOf(m))).join("");
}

// ---------------------------------------------------------------- SPESA
function shopText(sh) {
  const out = [`Lista della spesa ${weekKey()}`];
  for (const s of sh.sections) {
    out.push("", s.name.toUpperCase());
    for (const it of s.items) out.push(`${sh.checked?.[it.name] ? "☑" : "☐"} ${it.name} — ${it.buy || it.need}`);
  }
  return out.join("\n");
}
function basicSections(items) {
  return [{ name: "Da acquistare", items: items.map((x) => ({ name: x.food, need: prettyQty(x.qty, x.unit), buy: "", price_eur: null, note: x.uses > 1 ? `in ${x.uses} pasti` : "" })) }];
}
function renderShop() {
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
  $("#shop-meta").textContent = `${done}/${n} presi${sh.total ? ` · spesa stimata ≈ ${Number(sh.total).toLocaleString("it-IT", { style: "currency", currency: "EUR" })}` : ""}${sh.stale ? " · il menu è cambiato dopo la creazione della lista: rigenerala" : ""}`;
  el.innerHTML = sh.sections.map((s) => `
    <h2>${esc(s.name)}</h2>
    <ul class="rows shop">${s.items.map((it) => `
      <li class="${sh.checked?.[it.name] ? "done" : ""}">
        <label><input type="checkbox" data-item="${esc(it.name)}" ${sh.checked?.[it.name] ? "checked" : ""}>
          <span class="nm"><b>${esc(it.name)}</b><small>${esc([it.need, it.buy].filter(Boolean).join(" → "))}${it.note ? ` · ${esc(it.note)}` : ""}</small></span></label>
        <span class="px">${it.price_eur != null && !isNaN(it.price_eur) ? esc(Number(it.price_eur).toLocaleString("it-IT", { style: "currency", currency: "EUR" })) : ""}</span>
      </li>`).join("")}</ul>`).join("");
  el.querySelectorAll("input[data-item]").forEach((c) => c.onchange = () => {
    sh.checked = { ...sh.checked, [c.dataset.item]: c.checked }; saveShop(); renderShop();
  });
  if (sh.tips?.length || sh.sources?.length) {
    $("#shop-tips").hidden = false;
    $("#shop-tips").innerHTML = `${sh.tips?.length ? `<b>Consigli</b><ul class="eq">${sh.tips.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : ""}${sh.sources?.length ? `<p class="sources">Fonti: ${sh.sources.slice(0, 8).map((s) => safeUrl(s.url) ? `<a href="${esc(safeUrl(s.url))}" target="_blank" rel="noopener noreferrer">${esc(s.title)}</a>` : "").join(" · ")}</p>` : ""}`;
  }
}
$("#shop-basic").onclick = () => {
  const items = aggregate(curWeek(), settings().people);
  state.shop[weekKey()] = { sections: basicSections(items), checked: {}, createdAt: new Date().toISOString(), menuAt: menuStamp(curWeek()) };
  saveShop(); renderShop();
};
$("#shop-gen").onclick = async () => {
  if (needKey()) return;
  const key = weekKey(), w = curWeek(), s = settings();
  const t = startTask($("#shop-status"), "Claude organizza la spesa…");
  try {
    const res = await AI.organizeShopping({ settings: s, items: aggregate(w, s.people), people: s.people, dates: weekDates(state.monday), onProgress: t.progress, signal: t.ctrl.signal });
    state.shop[key] = { ...res, checked: state.shop[key]?.checked ?? {}, createdAt: new Date().toISOString(), menuAt: menuStamp(w), ai: true };
    saveShop(); t.done(); render();
  } catch (e) { t.done(e); }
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
    city: $("#set-city").value.trim(), store: $("#set-store").value.trim(), prefs: $("#set-prefs").value.trim() });
  render();
});
$("#set-export").onclick = () => download(`kitchenbort-backup-${isoDate(new Date())}.json`,
  JSON.stringify({ app: "KitchenBort", version: VERSION, plan: state.plan, weeks: state.weeks, shop: state.shop, settings: ls.get("settings", {}) }, null, 1), "application/json");
$("#set-import").onchange = async (ev) => {
  const f = ev.target.files?.[0]; ev.target.value = ""; if (!f) return;
  try {
    const j = JSON.parse(await f.text());
    if (j.app !== "KitchenBort") throw new Error("file non valido");
    state.plan = j.plan ?? null; state.weeks = j.weeks ?? {}; state.shop = j.shop ?? {};
    ls.set("plan", state.plan); ls.set("weeks", state.weeks); ls.set("shop", state.shop); if (j.settings) ls.set("settings", j.settings);
    $("#set-dlg").close(); render(); alert("Backup importato.");
  } catch (e) { alert(`Impossibile importare: ${e.message}`); }
};
$("#set-wipe").onclick = () => {
  if (!confirm("Eliminare piano, menu, liste, impostazioni e chiave API da questo dispositivo?")) return;
  for (const k of ["plan", "weeks", "shop", "settings", "key"]) ls.set(k, null);
  ss.set("key", null);
  Object.assign(state, { plan: null, weeks: {}, shop: {} });
  $("#set-dlg").close(); render();
};

// ---------------------------------------------------------------- avvio
function render() {
  // la lista della spesa segnala se il menu è cambiato dopo la sua creazione
  const sh = state.shop[weekKey()], w = curWeek();
  if (sh && w) sh.stale = sh.menuAt !== menuStamp(w);
  const tab = tabs.find((b) => b.getAttribute("aria-selected") === "true")?.dataset.tab;
  if (tab === "today") renderToday();
  if (tab === "week") renderWeek();
  if (tab === "shop") renderShop();
  if (tab === "plan") renderPlan();
}
applyTheme(localStorage.getItem("kb.theme") || "auto");
$("#foot").innerHTML = `KitchenBort v${VERSION} · i dati restano in questo browser · <a href="https://github.com/RickBortCost/KitchenBort" target="_blank" rel="noopener noreferrer">codice</a><br>Le indicazioni del tuo dietista prevalgono sempre sui suggerimenti dell'app.`;
const updOnline = () => document.body.classList.toggle("offline", !navigator.onLine);
addEventListener("online", updOnline); addEventListener("offline", updOnline); updOnline();
showTab(ss.get("tab") || (state.plan ? "today" : "plan"));
if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
