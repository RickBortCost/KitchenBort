// Scheda Ricette (dolci, salati, gelati, menù): elenco, indice e ricerca, dosi per persone / pezzi / moltiplica-dividi, editor e importazione.
import * as S from "./sweets.js";
import * as Cook from "./cook.js";
import { recipeTime, timeHtml, totalText, durationText, parseDuration } from "./time.js";

const UNITS = [["g", "g"], ["ml", "ml"], ["pz", "pz"], ["cucchiaio", "cucchiai"], ["cucchiaino", "cucchiaini"], ["", "q.b."]];
const it = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("it-IT");
const inp = (n) => n == null ? "" : String(Math.round(n * 1000) / 1000).replace(".", ",");
const nPeople = (n) => { const k = Math.max(1, Math.round(n)); return `${Math.abs(n - k) > 0.01 ? "circa " : ""}${it(k, 0)} ${k === 1 ? "persona" : "persone"}`; };

// deps: { $, esc, get(), set(recipes), book: { get(), set(v) → false se non c'è spazio }, views: { get(), set(v) }, status(html, kind) }
export function initSweets({ $, esc, get, set, book, views, status, bimby }) {
  const dlg = $("#sweet-dlg"), body = $("#sweet-body");
  let dirty = false, kind = "dolce", busy = false;
  const open = new Set(); // categorie aperte nell'indice
  const bookOf = () => book.get()?.recipes ?? [];
  const list = () => S.allRecipes(get(), bookOf());
  const find = (id) => S.findRecipe(id, get(), bookOf());
  const save = (...rs) => { const all = { ...get() }; for (const r of rs) all[r.id] = { ...r, t: Date.now() }; set(all); };
  const viewOf = (r) => views.get()[r.id] ?? { mode: r.yield > 0 ? "people" : "mult" };
  // ingredienti di un menù senza lista propria: somma delle ricette collegate
  const withItems = (r) => S.kindOf(r) === "menu" && !r.ingredients.length ? { ...r, ingredients: S.sumIngredients((r.dishes ?? []).map((d) => find(d.id)).filter(Boolean)) } : r;
  const setView = (r, v) => { const all = { ...views.get() }; if (v) all[r.id] = v; else delete all[r.id]; views.set(all); };

  // ---- elenco
  const bakeText = (r) => r.baking.map((b) => [b.temp && `${b.temp}°`, b.time && `${b.time} min`].filter(Boolean).join(" · ")).filter(Boolean).join(", poi ");
  const yieldText = (r, f = 1) => !(r.yield > 0) ? "" : S.forPeople(r) ? `per ${nPeople(r.yield * f)}` : `${it(r.yield * f, 0)} ${r.yieldUnit}`;
  const KIND = { dolce: "Dolci", salato: "Salati", gelato: "Gelati", menu: "Menù" };
  const FALL = { dolce: "🍰", salato: "🥘", gelato: "🍨", menu: "🍽️" };
  const icon = (r) => S.kindOf(r) === "menu" ? FALL.menu : Cook.dishIcon(r.name, /sorbett|granit/i.test(r.cat ?? "") ? "🍧" : FALL[S.kindOf(r)]);
  const timeOf = (r) => S.kindOf(r) === "menu" ? null : recipeTime(r), totalOf = (r) => { const t = timeOf(r); return t ? totalText(t) : ""; };
  const card = (r, where = "") => {
    const f = S.factorOf(r, viewOf(r)), k = S.kindOf(r);
    return `<button class="meal sweet" data-id="${esc(r.id)}"><i class="pic" aria-hidden="true">${icon(r)}</i>
        <span class="meal-title">${esc(r.name)}</span>
        <span class="meal-sub">${esc((k === "menu" && r.dishes?.length ? r.dishes.map((d) => d.name) : r.ingredients.map((i) => i.food)).join(" · "))}</span>
        <span class="meal-time">${esc([where, yieldText(r, f), bakeText(r), totalOf(r) && `totale ${totalOf(r)}`].filter(Boolean).join(" · "))}${Math.abs(f - 1) > 0.001 ? ` <span class="tag new">dosi ×${it(f, 2)}</span>` : ""}</span>
      </button>`;
  };
  // indice: una riga per ricetta, con le iniziali nelle categorie lunghe
  const line = (r) => `<button class="idx-row" data-id="${esc(r.id)}"><i class="pic small" aria-hidden="true">${icon(r)}</i><span>${esc(r.name)}</span>${r.author ? `<small>${esc(r.author)}</small>` : ""}<em>${esc(totalOf(r))}</em></button>`;
  const lines = (rs) => {
    if (rs.length < 30) return rs.map(line).join("");
    let last = "", out = "";
    for (const r of rs) {
      const c = r.name.normalize("NFD").charAt(0).toUpperCase(), L = /[A-Z]/.test(c) ? c : "#";
      if (L !== last) { out += `<b class="idx-l">${L}</b>`; last = L; }
      out += line(r);
    }
    return out;
  };
  const wire = (el) => el.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => openRecipe(b.dataset.id));
  function render() {
    const all = list(), box = $("#sweet-list"), q = $("#sweet-q").value.trim();
    document.querySelectorAll("#sweet-kind [data-k]").forEach((b) => b.classList.toggle("on", !q && b.dataset.k === kind));
    $("#sweet-new").textContent = kind === "menu" ? "＋ Nuovo menù" : "＋ Nuova ricetta";
    const src = book.get();
    $("#sweet-book").hidden = !(src && kind === "gelato" && !q);
    if (src) $("#sweet-book-src").textContent = `${src.title}: ${src.recipes.length} ricette. Solo per uso personale.`;
    $("#sweet-restore").hidden = !Object.values(get()).some((r) => r?.deleted && S.isBase(r.id, bookOf()));
    if (q) {
      const rs = S.search(all, q);
      box.innerHTML = `<p class="meta">${rs.length === 1 ? "1 ricetta trovata" : `${rs.length} ricette trovate`}${rs.length > 60 ? ": ecco le prime 60, aggiungi una parola per restringere" : ""}.</p>${rs.slice(0, 60).map((r) => card(r, r.cat || KIND[S.kindOf(r)])).join("")}`;
      return wire(box);
    }
    const rs = all.filter((r) => S.kindOf(r) === kind), cats = new Map();
    for (const r of rs) if (!r.cat) (cats.get("") ?? cats.set("", []).get("")).push(r);
    if (rs.some((r) => r.cat)) {
      for (const c of new Set([...bookOf().map((r) => r.cat), ...rs.map((r) => r.cat)])) { const l = rs.filter((r) => r.cat && r.cat === c); if (l.length) cats.set(c, l); }
      box.innerHTML = [...cats].map(([c, l]) => c ? `<details class="idx" data-cat="${esc(c)}"${open.has(c) ? " open" : ""}><summary><span>${esc(c)}</span><span class="tag">${l.length}</span></summary><div class="idx-list">${open.has(c) ? lines(l) : ""}</div></details>` : l.map((r) => card(r)).join("")).join("");
      box.querySelectorAll("details").forEach((d) => d.addEventListener("toggle", () => {
        const c = d.dataset.cat, el = d.querySelector(".idx-list");
        if (!d.open) return void open.delete(c);
        open.add(c); if (!el.childElementCount) { el.innerHTML = lines(cats.get(c)); wire(el); }
      }));
    } else box.innerHTML = rs.map((r) => card(r)).join("") || `<p class="empty">${{ menu: "Nessun menù. Creane uno o importa un file Excel.", gelato: "Nessun gelato. Crea una ricetta o importa il PDF di Gelato Project." }[kind] ?? "Nessuna ricetta. Creane una o importa un file Excel."}</p>`;
    wire(box);
  }

  // ---- ricetta con le dosi
  function show() { dirty = false; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  function openRecipe(id, start) {
    const saved = find(id); if (!saved) return;
    const r = withItems(saved), menu = S.kindOf(r) === "menu", known = r.yield > 0;
    let v = { ...(start ?? viewOf(r)) };
    const people = S.forPeople(r), pieces = known && !people;
    const modes = [...(known ? [["people", "Persone"]] : []), ...(pieces ? [["pieces", r.yieldUnit === "g" ? "Peso" : r.yieldUnit.charAt(0).toUpperCase() + r.yieldUnit.slice(1)]] : []), ["mult", "× o ÷"]];
    if (!modes.some(([m]) => m === v.mode)) v = { mode: known ? "people" : "mult" };
    const grams = r.yieldUnit === "g";
    const stepper = (k, val, label, step) => `<div class="stepper"><button type="button" class="icon-btn" data-step="${-step}" data-for="${k}" aria-label="Meno">−</button>
      <input id="sw-${k}" inputmode="decimal" autocomplete="off" value="${esc(inp(val))}" aria-label="${esc(label)}"><button type="button" class="icon-btn" data-step="${step}" data-for="${k}" aria-label="Più">+</button><span>${esc(label)}</span></div>`;
    const controls = () => {
      const f = S.factorOf(r, v);
      if (v.mode === "people") return stepper("people", r.yield * f / (people ? 1 : v.per ?? r.per), "persone", 1) + (pieces ? stepper("per", v.per ?? r.per, `${r.yieldUnit} a testa`, grams ? 10 : 1) : "");
      if (v.mode === "pieces") return stepper("pieces", Math.round(r.yield * f), r.yieldUnit, grams ? 100 : r.yield >= 60 ? 10 : r.yield >= 24 ? 5 : 1);
      return `<div class="seg" id="sw-op"><button type="button" data-op="x" class="${v.op !== "/" ? "on" : ""}">× Moltiplica</button><button type="button" data-op="/" class="${v.op === "/" ? "on" : ""}">÷ Dividi</button></div>${stepper("n", v.n ?? 1, "volte", 1)}`;
    };
    const steps = Cook.withBaking(r.steps, r.baking), done = new Set(), tabbed = steps.length > 0 && !menu;
    body.innerHTML = `
      <div class="rc-hero"><i class="pic huge" aria-hidden="true">${icon(r)}</i><div><h3 class="meal-h">${esc(r.name)}</h3>${r.cat ? `<p class="meta">${esc([r.cat, r.author].filter(Boolean).join(" · "))}</p>` : ""}</div></div>
      <ul class="facts">${[[known ? "" : null, people ? "Persone" : "Dosi", "rc-dose"], [bakeText(r), "Cottura"], [r.kcal && `${it(r.kcal, 0)} kcal`, "Per 100 g"], [r.serve && `${r.serve.replace("-", "−")} °C`, "Da servire a"], [r.steps.length || "", "Passaggi"]].filter(([v, , id]) => id ? v != null : v).map(([v, l, id]) => `<li><b${id ? ` id="${id}"` : ""}>${esc(v)}</b><small>${esc(l)}</small></li>`).join("")}</ul>
      ${timeHtml(timeOf(r), esc)}
      <p class="meta">${known ? `Ricetta base: ${esc(yieldText(r))}` : `Non è indicato per quante persone sono le dosi. <button type="button" class="linkbtn" id="sw-setpeople">Indicalo</button>`}${pieces ? ` · ${esc(nPeople(S.basePeople(r)))} (${esc(it(r.per))}${grams ? " g" : ""} a testa)` : ""}</p>
      <div class="kb-card dose" id="sw-dose">
        <b>Quanto ne vuoi fare?</b>
        <div class="chips dose-quick">${[[0.5, "Metà"], [1, "Base"], [2, "Doppia"], [3, "Tripla"]].map(([f, t]) => `<button type="button" data-q="${f}">${t}</button>`).join("")}</div>
        <div class="seg dose-mode" id="sw-mode"${modes.length < 2 ? " hidden" : ""}>${modes.map(([m, t]) => `<button type="button" data-m="${m}"${m === "mult" ? ' title="Moltiplica o dividi le dosi" aria-label="Moltiplica o dividi"' : ""}>${esc(t)}</button>`).join("")}</div>
        <div id="sw-ctl"></div>
        <p class="dose-sum" id="sw-sum" aria-live="polite"></p>
      </div>
      ${menu && r.dishes?.length ? `<h4>Piatti</h4><ol class="dishes">${r.dishes.map((d, i) => `<li><span>${esc(d.name)}</span>${find(d.id) ? `<button type="button" class="linkbtn" data-dish="${i}">Ricetta</button>` : `<button type="button" class="linkbtn" data-newdish="${i}">＋ Crea ricetta</button>`}</li>`).join("")}</ol>` : ""}
      ${tabbed ? Cook.tabsHtml : ""}
      <section data-pane="ing">${r.ingredients.length ? `${tabbed ? "" : `<h4>${menu ? "Ingredienti di tutto il menù" : "Ingredienti"}</h4>`}` : ""}<ul class="ing tiles" id="sw-ing"></ul></section>
      ${tabbed ? `<section data-pane="steps" hidden>${Cook.stepList(steps, esc)}${bakeText(r) ? `<p class="hint" id="sw-bake" hidden>Temperatura e tempo del forno restano gli stessi: cambia il numero di teglie.</p>` : ""}${r.steps.length ? "" : `<p class="hint">Questa ricetta non ha ancora la preparazione: puoi scriverla con «Personalizza».</p>`}</section>` : ""}
      ${r.notes ? `<p class="kb-tip">${esc(r.notes)}</p>` : ""}
      ${r.src ? `<p class="hint">Fonte: ${esc(r.src)}</p>` : ""}
      <div class="sec-row"><button type="button" class="ghost" id="sw-edit">Personalizza</button><button type="button" class="ghost" id="sw-dup">Duplica</button></div>
      ${!menu && r.ingredients.length ? `<div class="rc-cook">${tabbed ? `<button type="button" class="primary" id="sw-cook">Cucina passo passo</button>` : ""}<button type="button" class="ghost" id="sw-tm" aria-label="Cucina con il Bimby TM7">Con Bimby</button></div>` : ""}`;
    const items = () => {
      const f = S.factorOf(r, v), same = Math.abs(f - 1) < 0.001;
      return S.scale(r, f).map((i, k) => ({ food: i.food, qty: S.qtyText(i), sub: [i.note, S.eggHint(i), !same && i.qty != null ? `base ${S.qtyText(r.ingredients[k])}` : ""].filter(Boolean).join(" · ") }));
    };
    // aggiorna dosi e riepilogo senza toccare il campo in cui si sta scrivendo
    const paint = () => {
      const f = S.factorOf(r, v), same = Math.abs(f - 1) < 0.001;
      $("#sw-ing").innerHTML = Cook.tiles(items(), esc, done);
      if ($("#rc-dose")) $("#rc-dose").textContent = people ? it(Math.round(r.yield * f), 0) : `${it(r.yield * f, 0)} ${r.yieldUnit}`;
      $("#sw-sum").innerHTML = `Dosi <b>×${it(f, 2)}</b>${known ? ` · ${esc(yieldText(r, f))}` : ""}${pieces ? ` · ${esc(nPeople(r.yield * f / (v.per ?? r.per)))}` : ""}`;
      if ($("#sw-bake")) $("#sw-bake").hidden = same;
      body.querySelectorAll("[data-q]").forEach((b) => b.classList.toggle("on", Math.abs(f - b.dataset.q) < 0.001));
    };
    const apply = (nv, redraw = true) => {
      v = nv; setView(r, v);
      if (redraw) {
        $("#sw-ctl").innerHTML = controls();
        body.querySelectorAll("#sw-mode button").forEach((b) => b.classList.toggle("on", b.dataset.m === v.mode));
      }
      paint();
    };
    // passando da un modo all'altro le dosi scelte restano le stesse
    const toMode = (mode, f = S.factorOf(r, v)) => {
      const per = v.per;
      const nv = { mode, ...(per ? { per } : {}) };
      if (mode === "people") nv.people = r.yield * f / (people ? 1 : per ?? r.per);
      if (mode === "pieces") nv.pieces = r.yield * f;
      if (mode === "mult") Object.assign(nv, f >= 0.999 ? { op: "x", n: f } : { op: "/", n: 1 / f });
      return nv;
    };
    const change = (k, n, redraw) => {
      if (n == null || n <= 0) return;
      const nv = { ...v };
      if (k === "per") nv.people ??= S.basePeople(r);
      nv[k] = n;
      apply(nv, redraw);
    };
    $("#sw-ctl").addEventListener("input", (e) => { if (e.target.id?.startsWith("sw-")) change(e.target.id.slice(3), S.num(e.target.value), false); });
    // valore non valido: torna l'ultimo buono (senza ridisegnare: il tocco su un pulsante vicino andrebbe perso)
    $("#sw-ctl").addEventListener("change", (e) => {
      if (S.num(e.target.value) > 0) return;
      const k = e.target.id.slice(3), f = S.factorOf(r, v);
      e.target.value = inp({ people: r.yield * f / (people ? 1 : v.per ?? r.per), per: v.per ?? r.per, pieces: r.yield * f, n: v.n ?? 1 }[k]);
    });
    $("#sw-ctl").addEventListener("click", (e) => {
      const b = e.target.closest("[data-step]"), o = e.target.closest("[data-op]");
      if (o) return apply({ ...v, op: o.dataset.op, n: v.n ?? 1 });
      if (!b) return;
      const k = b.dataset.for, st = Number(b.dataset.step), cur = S.num($(`#sw-${k}`).value) ?? 1;
      const next = st > 0 ? Math.floor(cur + st + 1e-6) : Math.ceil(cur + st - 1e-6);
      change(k, Math.max(1, next), true);
    });
    body.querySelectorAll("#sw-mode button").forEach((b) => b.onclick = () => apply(toMode(b.dataset.m)));
    body.querySelectorAll("[data-q]").forEach((b) => b.onclick = () => apply(toMode(v.mode, Number(b.dataset.q))));
    Cook.wireTiles($("#sw-ing"), done); Cook.wireTabs(body);
    const cook = (at) => { const f = S.factorOf(r, v); Cook.guide({ title: r.name, note: known ? `Dosi: ${yieldText(r, f)}.` : Math.abs(f - 1) < 0.001 ? "" : `Dosi ×${it(f, 2)}.`, items: items(), steps }, { esc, at, done }); };
    if ($("#sw-tm")) $("#sw-tm").onclick = () => { const f = S.factorOf(r, v); bimby.open({ id: r.id, title: r.name, note: [known ? `Dosi: ${yieldText(r, f)}` : Math.abs(f - 1) < 0.001 ? "" : `Dosi ×${it(f, 2)}`, totalOf(r) && `totale ${totalOf(r)}`].filter(Boolean).join(" · "), steps: r.steps, baking: r.baking, items: (k) => S.scale(r, f / k).map((i) => ({ ...i, text: S.qtyText(i) })) }); };
    if ($("#sw-cook")) $("#sw-cook").onclick = () => cook(0);
    body.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => cook(Number(b.dataset.go)));
    if ($("#sw-setpeople")) $("#sw-setpeople").onclick = () => {
      const a = prompt("Per quante persone sono le dosi base?", ""); if (a == null) return;
      const n = S.num(a); if (!(n > 0)) { alert("Scrivi un numero maggiore di zero."); return; }
      const f = S.factorOf(r, v);
      save({ ...saved, yield: n, yieldUnit: "persone", per: 1 }); setView(r, { mode: "people", people: n * f }); render(); openRecipe(id);
    };
    // la ricetta di un piatto si apre con le stesse dosi scelte per il menù
    body.querySelectorAll("[data-dish]").forEach((b) => b.onclick = () => {
      const d = find(r.dishes[b.dataset.dish].id), f = S.factorOf(r, v);
      openRecipe(d.id, Math.abs(f - 1) < 0.001 ? undefined : known && d.yield > 0 ? { mode: "people", people: r.yield * f / (people ? 1 : r.per) } : f > 1 ? { mode: "mult", op: "x", n: f } : { mode: "mult", op: "/", n: 1 / f });
    });
    body.querySelectorAll("[data-newdish]").forEach((b) => b.onclick = () => {
      const i = Number(b.dataset.newdish), nr = { ...S.blankRecipe("salato"), name: r.dishes[i].name, ...(known && people ? { yield: r.yield } : {}) };
      edit(nr, true, () => save({ ...find(id), dishes: r.dishes.map((d, k) => k === i ? { ...d, id: nr.id } : d) }));
    });
    $("#sw-edit").onclick = () => edit(saved);
    $("#sw-dup").onclick = () => edit({ ...saved, id: S.newId(), name: `${r.name} (copia)` }, true);
    $("#sw-ctl").innerHTML = controls();
    body.querySelectorAll("#sw-mode button").forEach((b) => b.classList.toggle("on", b.dataset.m === v.mode));
    paint(); show();
  }

  // ---- editor
  const ingRow = (i = { food: "", qty: null, unit: "g", note: "" }) => {
    const u = i.qty == null && i.food ? "" : i.unit || "g";
    const opts = UNITS.some(([k]) => k === u) ? UNITS : [...UNITS, [u, u]];
    return `<div class="ed-row" data-note="${esc(i.note ?? "")}"><input class="ed-food" value="${esc(i.food)}" placeholder="Ingrediente" aria-label="Ingrediente">
      <input class="ed-qty" inputmode="decimal" value="${esc(inp(i.qty))}" placeholder="${u ? "dose" : "q.b."}" aria-label="Dose">
      <select class="ed-unit" aria-label="Unità">${opts.map(([k, n]) => `<option value="${esc(k)}"${k === u ? " selected" : ""}>${esc(n)}</option>`).join("")}</select>
      <button type="button" class="icon-btn ed-del" aria-label="Elimina ingrediente">✕</button></div>`;
  };
  const bakeRow = (b = { temp: "", time: "" }) => `<div class="ed-row bake"><input class="bk-temp" inputmode="numeric" value="${esc(b.temp)}" placeholder="°C" aria-label="Temperatura in gradi"><span>°C per</span>
      <input class="bk-time" value="${esc(b.time)}" placeholder="min" aria-label="Minuti"><span>min</span><button type="button" class="icon-btn ed-del" aria-label="Elimina cottura">✕</button></div>`;
  const dishRow = (d = { name: "" }) => `<div class="ed-dish"><input class="ds-name" value="${esc(d.name)}" placeholder="Piatto" aria-label="Piatto"><button type="button" class="icon-btn ed-del" aria-label="Elimina piatto">✕</button>
      <select class="ds-id" aria-label="Ricetta collegata"><option value="">Nessuna ricetta collegata</option>${list().filter((x) => S.kindOf(x) !== "menu").map((x) => `<option value="${esc(x.id)}"${x.id === d.id ? " selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>`;
  function edit(r, isNew = false, onSaved) {
    const menu = S.kindOf(r) === "menu", auto = menu ? null : recipeTime({ ...r, time: null });
    const units = [...new Set([...(S.kindOf(r) === "gelato" ? ["g"] : []), "biscotti", "persone", "fette", "porzioni", "pezzi", r.yieldUnit])];
    body.innerHTML = `
      <h3 class="meal-h">${isNew ? (menu ? "Nuovo menù" : "Nuova ricetta") : "Personalizza"}</h3>
      <form id="sw-form" class="sw-form">
        <label>Nome<input id="se-name" value="${esc(r.name)}" placeholder="es. ${menu ? "Pranzo di Natale" : "Crostata di mele"}" required></label>
        <div class="sw-yield"><label>${menu ? "Per quante persone" : "Vengono"}<input id="se-yield" inputmode="decimal" value="${esc(inp(r.yield))}" placeholder="facoltativo"></label>
          <label${menu ? " hidden" : ""}>Unità<select id="se-unit">${units.map((u) => `<option${u === r.yieldUnit ? " selected" : ""}>${esc(u)}</option>`).join("")}</select></label>
          <label id="se-perbox">A testa<input id="se-per" inputmode="decimal" value="${esc(inp(r.per || 1))}"></label></div>
        ${menu ? `<h4>Piatti</h4><div class="ed-rows" id="se-dishes">${(r.dishes?.length ? r.dishes : [undefined, undefined, undefined]).map((d) => dishRow(d)).join("")}</div><button type="button" class="ghost" id="se-adddish">＋ Piatto</button>` : ""}
        <h4>Ingredienti</h4>${menu ? `<p class="hint">Facoltativi: se li lasci vuoti, l'app somma quelli delle ricette collegate.</p>` : ""}
        <div class="ed-rows" id="se-ing">${(r.ingredients.length ? r.ingredients : menu ? [] : [undefined, undefined, undefined]).map((i) => ingRow(i)).join("")}</div>
        <div class="sec-row"><button type="button" class="ghost" id="se-add">＋ Ingrediente</button><button type="button" class="ghost" id="se-paste">Incolla un elenco</button></div>
        <div id="se-pastebox" hidden><textarea id="se-text" rows="5" placeholder="Un ingrediente per riga:&#10;Farina 300 g&#10;2 uova&#10;Sale q.b." aria-label="Elenco di ingredienti"></textarea><button type="button" class="ghost" id="se-pasteok">Aggiungi alla ricetta</button></div>
        <div${menu ? " hidden" : ""}><h4>Cottura</h4>
        <div class="ed-rows" id="se-bake">${r.baking.map((b) => bakeRow(b)).join("")}</div>
        <button type="button" class="ghost" id="se-addbake">＋ Cottura</button></div>
        ${menu ? "" : `<h4>Tempi</h4><div class="sw-yield two"><label>Preparazione<input id="se-prep" value="${esc(r.time?.prep ? durationText(r.time.prep) : "")}" placeholder="${esc(auto ? `≈ ${durationText(auto.prep)}` : "es. 30 min")}" autocomplete="off"></label>
          <label>Tempo totale<input id="se-total" value="${esc(r.time?.total ? durationText(r.time.total) : "")}" placeholder="${esc(auto ? `≈ ${durationText(auto.total)}` : "es. 1 h 20")}" autocomplete="off"></label></div>
        <p class="hint">Facoltativi: se li lasci vuoti li calcola l'app dai passaggi e dalle cotture.</p>`}
        <h4>Preparazione</h4>
        <textarea id="se-steps" rows="5" placeholder="Un passaggio per riga (facoltativo)" aria-label="Preparazione">${esc(r.steps.join("\n"))}</textarea>
        <label>Note<input id="se-notes" value="${esc(r.notes ?? "")}" placeholder="facoltative"></label>
        <p class="err-text" id="se-err" role="alert"></p>
        <div class="sec-row"><button type="submit" class="primary">Salva</button><button type="button" class="ghost" id="se-cancel">Annulla</button>
          ${!isNew && S.isBase(r.id, bookOf()) && get()[r.id] ? `<button type="button" class="ghost" id="se-orig">Ripristina originale</button>` : ""}
          ${isNew ? "" : `<button type="button" class="ghost danger" id="se-del">Elimina</button>`}</div>
      </form>`;
    const perBox = () => { $("#se-perbox").hidden = $("#se-unit").value === "persone"; };
    perBox(); $("#se-unit").onchange = perBox;
    const back = () => { dirty = false; if (isNew) dlg.close(); else openRecipe(r.id); };
    $("#se-add").onclick = () => { $("#se-ing").insertAdjacentHTML("beforeend", ingRow()); $("#se-ing .ed-row:last-child .ed-food").focus(); };
    $("#se-addbake").onclick = () => { $("#se-bake").insertAdjacentHTML("beforeend", bakeRow()); $("#se-bake .ed-row:last-child .bk-temp").focus(); };
    if (menu) $("#se-adddish").onclick = () => { $("#se-dishes").insertAdjacentHTML("beforeend", dishRow()); $("#se-dishes .ed-dish:last-child .ds-name").focus(); };
    $("#se-paste").onclick = () => { $("#se-pastebox").hidden = false; $("#se-text").focus(); };
    $("#se-pasteok").onclick = () => {
      const items = S.parseText($("#se-text").value); if (!items.length) return;
      $("#se-ing").querySelectorAll(".ed-row").forEach((x) => { if (!x.querySelector(".ed-food").value.trim()) x.remove(); });
      $("#se-ing").insertAdjacentHTML("beforeend", items.map((i) => ingRow(i)).join(""));
      $("#se-text").value = ""; $("#se-pastebox").hidden = true; dirty = true;
    };
    const form = $("#sw-form");
    form.addEventListener("input", () => { dirty = true; });
    form.addEventListener("click", (e) => { if (e.target.closest(".ed-del")) { e.target.closest(".ed-row, .ed-dish").remove(); dirty = true; } });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fail = (m) => { $("#se-err").textContent = m; };
      const name = $("#se-name").value.trim(), y = S.num($("#se-yield").value), unit = $("#se-unit").value, per = S.num($("#se-per").value);
      if (!name) return fail("Scrivi il nome della ricetta.");
      if ($("#se-yield").value.trim() && !(y > 0)) return fail("Il numero di pezzi o persone non è valido: correggilo o lascialo vuoto.");
      if (y > 0 && unit !== "persone" && !(per > 0)) return fail("Indica quanti pezzi a testa.");
      const ingredients = [];
      for (const row of $("#se-ing").querySelectorAll(".ed-row")) {
        const food = row.querySelector(".ed-food").value.trim(), q = row.querySelector(".ed-qty").value.trim(), u = row.querySelector(".ed-unit").value;
        if (!food) continue;
        const n = S.num(q);
        if (u && q && !(n >= 0)) return fail(`Dose non valida per «${food}»: scrivi un numero.`);
        const qty = u && q ? n : null;
        ingredients.push({ food, qty, unit: qty == null ? "" : u, note: row.dataset.note });
      }
      const dishes = menu ? [...$("#se-dishes").querySelectorAll(".ed-dish")].map((x) => { const did = x.querySelector(".ds-id").value; return { name: x.querySelector(".ds-name").value.trim() || find(did)?.name || "", ...(did ? { id: did } : {}) }; }).filter((d) => d.name) : null;
      const [prep, total] = menu ? [null, null] : ["#se-prep", "#se-total"].map((k) => parseDuration($(k).value));
      if (Number.isNaN(prep) || Number.isNaN(total)) return fail("Il tempo non è valido: scrivi per esempio «45 min» o «1 h 20».");
      if (prep && total && prep > total) return fail("Il tempo totale non può essere più breve della preparazione.");
      if (!ingredients.length && !dishes?.length && !$("#se-steps").value.trim()) return fail(menu ? "Aggiungi almeno un piatto." : "Aggiungi almeno un ingrediente.");
      const baking = [...$("#se-bake").querySelectorAll(".ed-row")].map((x) => ({ temp: x.querySelector(".bk-temp").value.replace(/[^\d]/g, ""), time: x.querySelector(".bk-time").value.replace(/\s*min.*$/i, "").trim() })).filter((b) => b.temp || b.time);
      save({ id: r.id, kind: S.kindOf(r), name, ...Object.fromEntries(["cat", "author", "serve", "kcal", "src"].filter((k) => r[k]).map((k) => [k, r[k]])), yield: y, yieldUnit: unit, per: unit === "persone" ? 1 : per || 1, ...(menu ? { dishes } : {}), ...(prep || total ? { time: { ...(prep ? { prep } : {}), ...(total ? { total } : {}) } } : {}), ingredients, baking, steps: $("#se-steps").value.split("\n").map((s) => s.trim()).filter(Boolean), notes: $("#se-notes").value.trim() });
      onSaved?.();
      setView(r, null); render(); openRecipe(r.id);
    });
    $("#se-cancel").onclick = () => { if (!dirty || confirm("Annullare le modifiche?")) back(); };
    if ($("#se-orig")) $("#se-orig").onclick = () => { if (!confirm("Tornare alla ricetta originale? Le tue modifiche a questa ricetta andranno perse.")) return; save([...S.BASE, ...bookOf()].find((b) => b.id === r.id)); setView(r, null); render(); openRecipe(r.id); };
    if ($("#se-del")) $("#se-del").onclick = () => { if (!confirm(`Eliminare «${r.name}»?`)) return; save({ id: r.id, deleted: true }); setView(r, null); dirty = false; dlg.close(); render(); };
    show();
  }

  // chiusura con modifiche non salvate
  const guard = (e) => { if (dirty && !confirm("Chiudere senza salvare le modifiche?")) e.preventDefault(); else dirty = false; };
  dlg.addEventListener("cancel", guard);
  $("#sweet-x").addEventListener("submit", guard);
  dlg.addEventListener("close", render);

  document.querySelectorAll("#sweet-kind [data-k]").forEach((b) => b.onclick = () => { kind = b.dataset.k; $("#sweet-q").value = ""; render(); });
  $("#sweet-new").onclick = () => edit(S.blankRecipe(kind), true);
  $("#sweet-restore").onclick = () => { save(...[...S.BASE, ...bookOf()].filter((r) => get()[r.id]?.deleted)); render(); };
  $("#sweet-q").oninput = render;
  $("#sweet-book-del").onclick = () => {
    if (!confirm("Rimuovere il ricettario importato? Le ricette che hai personalizzato restano.")) return;
    book.set(null); open.clear(); render();
  };
  // ricettario in PDF o Markdown: letto sul dispositivo, resta tra i dati personali
  async function importBook(f, isPdf) {
    if (f.size > (isPdf ? 60e6 : 5e6)) throw new Error(`Il file supera ${isPdf ? 60 : 5} MB.`);
    status("Leggo il ricettario…");
    const C = await import("./cookbook.js");
    let fresh = [];
    if (isPdf) {
      const { extractPages } = await import("./pdfplan.js");
      const pages = await extractPages(new Uint8Array(await f.arrayBuffer()), (p, n) => status(`Leggo il ricettario… pagina ${p} di ${n}`), C.isCookbook);
      if (pages) fresh = C.parseCookbook(pages);
    } else { const text = await f.text(); if (C.isMarkdownBook(text)) fresh = C.parseMarkdownBook(text); }
    if (!fresh.length) throw new Error("In questo file non riconosco ricette: per ora leggo il ricettario «Gelato Project» in PDF o Markdown. Per una ricetta sola: «Nuova ricetta» e poi «Incolla un elenco».");
    const recipes = C.mergeBook(bookOf(), fresh), noDose = recipes.filter((r) => r.yield && !r.ingredients.length).map((r) => esc(r.name));
    if (book.set({ title: recipes[0].src.replace(/, p\. \d+$/, ""), recipes }) === false) throw new Error("Spazio insufficiente nel browser: il ricettario non è stato salvato.");
    kind = "gelato"; $("#sweet-q").value = ""; render();
    status(`Importate ${recipes.length} ricette: le trovi nell'indice qui sotto o con la ricerca. Restano tra i tuoi dati, non vengono pubblicate.${noDose.length ? ` Nel file mancano le dosi di: ${noDose.join(", ")}.` : ""}`);
  }
  $("#sweet-file").onchange = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ""; if (!f || busy) return;
    busy = true;
    try {
      if (/\.pdf$/i.test(f.name)) return await importBook(f, true);
      if (/\.(md|markdown|txt)$/i.test(f.name)) return await importBook(f, false);
      if (!/\.xlsx$/i.test(f.name)) throw new Error("Serve un file Excel .xlsx oppure un ricettario in PDF o Markdown (.md). Da un altro formato: «Nuova ricetta» e poi «Incolla un elenco».");
      if (f.size > 5e6) throw new Error("Il file supera 5 MB.");
      const { recipes, skipped } = await S.importXlsx(await f.arrayBuffer(), list());
      if (recipes.length) save(...recipes);
      render();
      if (recipes.length) status(`Importati ${recipes.length} elementi tra ricette e menù: ${recipes.map((r) => esc(r.name)).join(", ")}${skipped ? ` (${skipped} già presenti)` : ""}. Aprili e tocca «Personalizza» per modificarli.`);
      else if (skipped) status(`Nessuna novità: tutto il contenuto del file è già presente.`);
      else throw new Error("Non ho trovato ricette. Il foglio deve avere il nome nella prima riga e sotto due colonne: ingrediente e dose.");
    } catch (e) { status(esc(e?.message ?? String(e)), "err"); } finally { busy = false; }
  };
  return { render };
}
