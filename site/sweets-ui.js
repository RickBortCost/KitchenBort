// Scheda Dolci: elenco delle ricette, dosi per persone / pezzi / moltiplica-dividi, editor e importazione.
import * as S from "./sweets.js";

const UNITS = [["g", "g"], ["ml", "ml"], ["pz", "pz"], ["cucchiaio", "cucchiai"], ["cucchiaino", "cucchiaini"], ["", "q.b."]];
const it = (n, d = 1) => (Math.round(n * 10 ** d) / 10 ** d).toLocaleString("it-IT");
const inp = (n) => n == null ? "" : String(Math.round(n * 1000) / 1000).replace(".", ",");
const nPeople = (n) => { const k = Math.max(1, Math.round(n)); return `${Math.abs(n - k) > 0.01 ? "circa " : ""}${it(k, 0)} ${k === 1 ? "persona" : "persone"}`; };

// deps: { $, esc, get(), set(recipes), views: { get(), set(v) }, status(html, kind) }
export function initSweets({ $, esc, get, set, views, status }) {
  const dlg = $("#sweet-dlg"), body = $("#sweet-body");
  let dirty = false;
  const list = () => S.allRecipes(get());
  const find = (id) => list().find((r) => r.id === id);
  const save = (...rs) => { const all = { ...get() }; for (const r of rs) all[r.id] = { ...r, t: Date.now() }; set(all); };
  const viewOf = (r) => views.get()[r.id] ?? { mode: "people" };
  const setView = (r, v) => { const all = { ...views.get() }; if (v) all[r.id] = v; else delete all[r.id]; views.set(all); };

  // ---- elenco
  const bakeText = (r) => r.baking.map((b) => [b.temp && `${b.temp}°`, b.time && `${b.time} min`].filter(Boolean).join(" · ")).filter(Boolean).join(", poi ");
  const yieldText = (r, f = 1) => S.forPeople(r) ? `per ${nPeople(r.yield * f)}` : `${it(r.yield * f, 0)} ${r.yieldUnit}`;
  function render() {
    const rs = list();
    $("#sweet-list").innerHTML = rs.map((r) => {
      const f = S.factorOf(r, viewOf(r));
      return `<button class="meal sweet" data-id="${esc(r.id)}">
        <span class="meal-title">${esc(r.name)}</span>
        <span class="meal-sub">${esc(r.ingredients.map((i) => i.food).join(" · "))}</span>
        <span class="meal-time">${esc([yieldText(r, f), bakeText(r)].filter(Boolean).join(" · "))}${Math.abs(f - 1) > 0.001 ? ` <span class="tag new">dosi ×${it(f, 2)}</span>` : ""}</span>
      </button>`;
    }).join("") || `<p class="empty">Nessuna ricetta. Creane una o importa un file Excel.</p>`;
    $("#sweet-list").querySelectorAll("[data-id]").forEach((b) => b.onclick = () => openRecipe(b.dataset.id));
    $("#sweet-restore").hidden = !S.BASE.some((r) => get()[r.id]?.deleted);
  }

  // ---- ricetta con le dosi
  function show() { dirty = false; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; }
  function openRecipe(id) {
    const r = find(id); if (!r) return;
    let v = { ...viewOf(r) };
    const people = S.forPeople(r), pieces = !people;
    const modes = [["people", "Persone"], ...(pieces ? [["pieces", r.yieldUnit.charAt(0).toUpperCase() + r.yieldUnit.slice(1)]] : []), ["mult", "× o ÷"]];
    if (!modes.some(([m]) => m === v.mode)) v = { mode: "people" };
    const stepper = (k, val, label, step) => `<div class="stepper"><button type="button" class="icon-btn" data-step="${-step}" data-for="${k}" aria-label="Meno">−</button>
      <input id="sw-${k}" inputmode="decimal" autocomplete="off" value="${esc(inp(val))}" aria-label="${esc(label)}"><button type="button" class="icon-btn" data-step="${step}" data-for="${k}" aria-label="Più">+</button><span>${esc(label)}</span></div>`;
    const controls = () => {
      const f = S.factorOf(r, v);
      if (v.mode === "people") return stepper("people", r.yield * f / (people ? 1 : v.per ?? r.per), "persone", 1) + (pieces ? stepper("per", v.per ?? r.per, `${r.yieldUnit} a testa`, 1) : "");
      if (v.mode === "pieces") return stepper("pieces", Math.round(r.yield * f), r.yieldUnit, r.yield >= 60 ? 10 : r.yield >= 24 ? 5 : 1);
      return `<div class="seg" id="sw-op"><button type="button" data-op="x" class="${v.op !== "/" ? "on" : ""}">× Moltiplica</button><button type="button" data-op="/" class="${v.op === "/" ? "on" : ""}">÷ Dividi</button></div>${stepper("n", v.n ?? 1, "volte", 1)}`;
    };
    body.innerHTML = `
      <h3 class="meal-h">${esc(r.name)}</h3>
      <p class="meta">Ricetta base: ${esc(yieldText(r))}${pieces ? ` · ${esc(nPeople(S.basePeople(r)))} (${esc(it(r.per))} a testa)` : ""}</p>
      <div class="kb-card dose" id="sw-dose">
        <b>Quanto ne vuoi fare?</b>
        <div class="chips dose-quick">${[[0.5, "Metà"], [1, "Base"], [2, "Doppia"], [3, "Tripla"]].map(([f, t]) => `<button type="button" data-q="${f}">${t}</button>`).join("")}</div>
        <div class="seg dose-mode" id="sw-mode">${modes.map(([m, t]) => `<button type="button" data-m="${m}"${m === "mult" ? ' title="Moltiplica o dividi le dosi" aria-label="Moltiplica o dividi"' : ""}>${esc(t)}</button>`).join("")}</div>
        <div id="sw-ctl"></div>
        <p class="dose-sum" id="sw-sum" aria-live="polite"></p>
      </div>
      <h4>Ingredienti</h4><ul class="ing" id="sw-ing"></ul>
      ${bakeText(r) ? `<h4>Cottura</h4><ul class="eq">${r.baking.map((b, i) => `<li>${r.baking.length > 1 ? `${i + 1}ª cottura: ` : ""}<b>${esc([b.temp && `${b.temp}°`, b.time && `${b.time} min`].filter(Boolean).join(" · "))}</b></li>`).join("")}</ul><p class="hint" id="sw-bake" hidden>Temperatura e tempo restano gli stessi: cambia il numero di teglie.</p>` : ""}
      ${r.steps.length ? `<h4>Preparazione</h4><ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol>` : ""}
      ${r.notes ? `<p class="kb-tip">${esc(r.notes)}</p>` : ""}
      <div class="sec-row"><button type="button" class="primary" id="sw-edit">Personalizza</button><button type="button" class="ghost" id="sw-dup">Duplica</button></div>`;
    // aggiorna dosi e riepilogo senza toccare il campo in cui si sta scrivendo
    const paint = () => {
      const f = S.factorOf(r, v), same = Math.abs(f - 1) < 0.001;
      $("#sw-ing").innerHTML = S.scale(r, f).map((i, k) => {
        const sub = [i.note, S.eggHint(i), !same && i.qty != null ? `base ${S.qtyText(r.ingredients[k])}` : ""].filter(Boolean).join(" · ");
        return `<li><span>${esc(i.food)}${sub ? `<small class="alt">${esc(sub)}</small>` : ""}</span><b>${esc(S.qtyText(i))}</b></li>`;
      }).join("");
      $("#sw-sum").innerHTML = `Dosi <b>×${it(f, 2)}</b> · ${esc(yieldText(r, f))}${pieces ? ` · ${esc(nPeople(r.yield * f / (v.per ?? r.per)))}` : ""}`;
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
    $("#sw-edit").onclick = () => edit(r);
    $("#sw-dup").onclick = () => edit({ ...r, id: S.newId(), name: `${r.name} (copia)` }, true);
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
  function edit(r, isNew = false) {
    const units = [...new Set(["biscotti", "persone", "fette", "porzioni", "pezzi", r.yieldUnit])];
    body.innerHTML = `
      <h3 class="meal-h">${isNew ? "Nuova ricetta" : "Personalizza"}</h3>
      <form id="sw-form" class="sw-form">
        <label>Nome<input id="se-name" value="${esc(r.name)}" placeholder="es. Crostata di mele" required></label>
        <div class="sw-yield"><label>Vengono<input id="se-yield" inputmode="decimal" value="${esc(inp(r.yield))}" required></label>
          <label>Unità<select id="se-unit">${units.map((u) => `<option${u === r.yieldUnit ? " selected" : ""}>${esc(u)}</option>`).join("")}</select></label>
          <label id="se-perbox">A testa<input id="se-per" inputmode="decimal" value="${esc(inp(r.per || 1))}"></label></div>
        <h4>Ingredienti</h4>
        <div class="ed-rows" id="se-ing">${(r.ingredients.length ? r.ingredients : [undefined, undefined, undefined]).map((i) => ingRow(i)).join("")}</div>
        <div class="sec-row"><button type="button" class="ghost" id="se-add">＋ Ingrediente</button><button type="button" class="ghost" id="se-paste">Incolla un elenco</button></div>
        <div id="se-pastebox" hidden><textarea id="se-text" rows="5" placeholder="Un ingrediente per riga:&#10;Farina 300 g&#10;2 uova&#10;Sale q.b." aria-label="Elenco di ingredienti"></textarea><button type="button" class="ghost" id="se-pasteok">Aggiungi alla ricetta</button></div>
        <h4>Cottura</h4>
        <div class="ed-rows" id="se-bake">${r.baking.map((b) => bakeRow(b)).join("")}</div>
        <button type="button" class="ghost" id="se-addbake">＋ Cottura</button>
        <h4>Preparazione</h4>
        <textarea id="se-steps" rows="5" placeholder="Un passaggio per riga (facoltativo)" aria-label="Preparazione">${esc(r.steps.join("\n"))}</textarea>
        <label>Note<input id="se-notes" value="${esc(r.notes ?? "")}" placeholder="facoltative"></label>
        <p class="err-text" id="se-err" role="alert"></p>
        <div class="sec-row"><button type="submit" class="primary">Salva</button><button type="button" class="ghost" id="se-cancel">Annulla</button>
          ${!isNew && S.isBase(r.id) && get()[r.id] ? `<button type="button" class="ghost" id="se-orig">Ripristina originale</button>` : ""}
          ${isNew ? "" : `<button type="button" class="ghost danger" id="se-del">Elimina</button>`}</div>
      </form>`;
    const perBox = () => { $("#se-perbox").hidden = $("#se-unit").value === "persone"; };
    perBox(); $("#se-unit").onchange = perBox;
    const back = () => { dirty = false; if (isNew) dlg.close(); else openRecipe(r.id); };
    $("#se-add").onclick = () => { $("#se-ing").insertAdjacentHTML("beforeend", ingRow()); $("#se-ing .ed-row:last-child .ed-food").focus(); };
    $("#se-addbake").onclick = () => { $("#se-bake").insertAdjacentHTML("beforeend", bakeRow()); $("#se-bake .ed-row:last-child .bk-temp").focus(); };
    $("#se-paste").onclick = () => { $("#se-pastebox").hidden = false; $("#se-text").focus(); };
    $("#se-pasteok").onclick = () => {
      const items = S.parseText($("#se-text").value); if (!items.length) return;
      $("#se-ing").querySelectorAll(".ed-row").forEach((x) => { if (!x.querySelector(".ed-food").value.trim()) x.remove(); });
      $("#se-ing").insertAdjacentHTML("beforeend", items.map((i) => ingRow(i)).join(""));
      $("#se-text").value = ""; $("#se-pastebox").hidden = true; dirty = true;
    };
    const form = $("#sw-form");
    form.addEventListener("input", () => { dirty = true; });
    form.addEventListener("click", (e) => { if (e.target.closest(".ed-del")) { e.target.closest(".ed-row").remove(); dirty = true; } });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const fail = (m) => { $("#se-err").textContent = m; };
      const name = $("#se-name").value.trim(), y = S.num($("#se-yield").value), unit = $("#se-unit").value, per = S.num($("#se-per").value);
      if (!name) return fail("Scrivi il nome della ricetta.");
      if (!(y > 0)) return fail("Indica quanti pezzi o persone vengono con queste dosi.");
      if (unit !== "persone" && !(per > 0)) return fail("Indica quanti pezzi a testa.");
      const ingredients = [];
      for (const row of $("#se-ing").querySelectorAll(".ed-row")) {
        const food = row.querySelector(".ed-food").value.trim(), q = row.querySelector(".ed-qty").value.trim(), u = row.querySelector(".ed-unit").value;
        if (!food) continue;
        const n = S.num(q);
        if (u && q && !(n >= 0)) return fail(`Dose non valida per «${food}»: scrivi un numero.`);
        const qty = u && q ? n : null;
        ingredients.push({ food, qty, unit: qty == null ? "" : u, note: row.dataset.note });
      }
      if (!ingredients.length) return fail("Aggiungi almeno un ingrediente.");
      const baking = [...$("#se-bake").querySelectorAll(".ed-row")].map((x) => ({ temp: x.querySelector(".bk-temp").value.replace(/[^\d]/g, ""), time: x.querySelector(".bk-time").value.replace(/\s*min.*$/i, "").trim() })).filter((b) => b.temp || b.time);
      save({ id: r.id, name, yield: y, yieldUnit: unit, per: unit === "persone" ? 1 : per, ingredients, baking, steps: $("#se-steps").value.split("\n").map((s) => s.trim()).filter(Boolean), notes: $("#se-notes").value.trim() });
      setView(r, null); render(); openRecipe(r.id);
    });
    $("#se-cancel").onclick = () => { if (!dirty || confirm("Annullare le modifiche?")) back(); };
    if ($("#se-orig")) $("#se-orig").onclick = () => { if (!confirm("Tornare alla ricetta originale? Le tue modifiche a questa ricetta andranno perse.")) return; save(S.BASE.find((b) => b.id === r.id)); setView(r, null); render(); openRecipe(r.id); };
    if ($("#se-del")) $("#se-del").onclick = () => { if (!confirm(`Eliminare «${r.name}»?`)) return; save({ id: r.id, deleted: true }); setView(r, null); dirty = false; dlg.close(); render(); };
    show();
  }

  // chiusura con modifiche non salvate
  const guard = (e) => { if (dirty && !confirm("Chiudere senza salvare le modifiche?")) e.preventDefault(); else dirty = false; };
  dlg.addEventListener("cancel", guard);
  $("#sweet-x").addEventListener("submit", guard);
  dlg.addEventListener("close", render);

  $("#sweet-new").onclick = () => edit(S.blankRecipe(), true);
  $("#sweet-restore").onclick = () => { save(...S.BASE.filter((r) => get()[r.id]?.deleted)); render(); };
  $("#sweet-file").onchange = async (ev) => {
    const f = ev.target.files?.[0]; ev.target.value = ""; if (!f) return;
    try {
      if (!/\.xlsx$/i.test(f.name)) throw new Error("Serve un file Excel .xlsx. Da un altro formato: «Nuova ricetta» e poi «Incolla un elenco».");
      if (f.size > 5e6) throw new Error("Il file supera 5 MB.");
      const { recipes, skipped } = await S.importXlsx(await f.arrayBuffer(), list());
      if (recipes.length) save(...recipes);
      render();
      if (recipes.length) status(`Importate ${recipes.length} ricette: ${recipes.map((r) => esc(r.name)).join(", ")}${skipped ? ` (${skipped} erano già presenti)` : ""}. Apri una ricetta e tocca «Personalizza» per modificarla.`);
      else if (skipped) status(`Nessuna novità: le ${skipped} ricette del file sono già presenti.`);
      else throw new Error("Non ho trovato ricette. Il foglio deve avere il nome nella prima riga e sotto due colonne: ingrediente e dose.");
    } catch (e) { status(esc(e?.message ?? String(e)), "err"); }
  };
  return { render };
}
