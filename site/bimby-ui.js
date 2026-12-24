// Finestra "Bimby TM7": si apre come guida, un passaggio per schermata con i valori da impostare sul robot.
// L'elenco serve a stampare, condividere o copiare. Le correzioni restano salvate per ricetta.
import * as B from "./bimby.js";
import { foodIcon } from "./cook.js";
import { slide, blades } from "./motion.js";

const EST = { time: "tempo", temp: "temperatura", speed: "velocità", add: "acqua e sale" };

// deps: { esc, get() → { id: { t, fx } }, set(v) }
// recipe: { id, title, note, items(divisore) → [{ food, qty, unit, text }], steps, baking, hint }
export function initBimby({ esc, get, set }) {
  const dlg = document.querySelector("#tm-dlg");
  let wake = null;
  const keepOn = async () => { try { if (dlg.open && !document.hidden) wake = await navigator.wakeLock?.request("screen"); } catch { /* non supportato */ } };
  document.addEventListener("visibilitychange", keepOn);
  dlg.addEventListener("close", () => { wake?.release?.().catch(() => {}); wake = null; });

  function open(recipe) {
    const items = recipe.items(1), done = new Set(), copied = new Set();
    let edit = null, p, view = "step", at = 0;
    const steps = () => p.cards.filter((c) => c.where !== "nota");
    const fxOf = () => get()[recipe.id]?.fx ?? {};
    const calc = () => { p = B.plan({ items, split: recipe.items, steps: recipe.steps, baking: recipe.baking }, fxOf()); };
    const saveFix = (key, v) => {
      const fx = { ...fxOf() }; if (v) fx[key] = v; else delete fx[key];
      set({ ...get(), [recipe.id]: { t: Date.now(), fx } }); calc(); edit = null; draw();
    };
    const dial = (l, v, est, extra = "") => `<div class="tm-v"><small>${l}</small><b>${est ? "≈ " : ""}${esc(v)}</b>${extra}</div>`;
    const setHtml = (c) => { const s = c.set, e = (k) => c.est.includes(k); return s.mode ? `<div class="tm-set">${dial("Modalità", s.mode.replace("Modalità ", ""))}${dial("Tempo", B.timeText(s.time), e("time"))}</div>`
      : `<div class="tm-set">${dial("Tempo", s.time != null ? B.timeText(s.time) : "confezione", e("time"))}${dial("Temperatura", s.temp != null ? `${s.temp} °C` : "—", e("temp"))}${dial("Velocità", B.speedText(s.speed), e("speed"))}${dial("Lame", s.reverse ? "↺ Antiorario" : "↻ Orario", false, blades(s.speed, s.reverse))}</div>`; };
    const editHtml = (c) => { const s = c.set; return `<form class="tm-edit" data-key="${esc(c.key)}">
      <label>Minuti<input name="m" inputmode="numeric" value="${s.time != null ? Math.floor(s.time / 60) : ""}" autocomplete="off"></label>
      <label>Secondi<input name="s" inputmode="numeric" value="${s.time != null ? Math.round(s.time % 60) : ""}" autocomplete="off"></label>
      <label>Temperatura<select name="temp"><option value="">Nessuna</option>${B.TEMPS.map((t) => `<option${t === s.temp ? " selected" : ""}>${t}</option>`).join("")}</select></label>
      <label>Velocità<select name="speed">${s.mode ? `<option value="" selected>Impasto</option>` : ""}${B.SPEEDS.map((v) => `<option value="${v}"${!s.mode && String(v) === String(s.speed) ? " selected" : ""}>${B.speedText(v)}</option>`).join("")}</select></label>
      <label class="tm-rev"><input type="checkbox" name="rev"${s.reverse ? " checked" : ""}> Antiorario</label>
      <p class="hint">Con la temperatura la velocità arriva al massimo a 6; con la farfalla a 4.</p>
      <div class="sec-row"><button class="primary">Salva</button><button type="button" class="ghost" data-cancel>Annulla</button>${c.fixed ? `<button type="button" class="ghost" data-reset>Torna al valore proposto</button>` : ""}</div></form>`; };
    const addHtml = (c) => `<ul class="tm-add">${c.add.map((a) => `<li><i aria-hidden="true">${foodIcon(a.food, "🥣")}</i><span>${esc(a.food)}${a.late ? " <small>(dal foro, a lame in movimento)</small>" : ""}</span><b>${esc(a.qty)}</b></li>`).join("")}</ul>`;
    const footHtml = (c) => `<div class="tm-foot"><small>${c.fixed ? "Corretto da te" : c.est.length ? `≈ stimati: ${c.est.map((e) => EST[e]).join(", ")}` : "Dalla ricetta"}</small><button type="button" class="linkbtn" data-edit="${esc(c.key)}">Modifica</button></div>`;
    const copyBtn = (c) => { const ok = copied.has(c.key), l = ok ? "Testo copiato: copia di nuovo" : `Copia il testo del passaggio ${c.n}`; return `<button type="button" class="icon-btn tm-copy${ok ? " ok" : ""}" data-text="${esc(c.key)}" aria-label="${l}" title="${l}"><svg class="ic" aria-hidden="true"><use href="#${ok ? "i-check" : "i-copy"}"/></svg></button>`; };
    const card = (c) => c.where === "nota" ? `<li class="tm-note">${esc(c.text)}</li>` : `<li class="tm-card ${c.where}${done.has(c.key) ? " done" : ""}">
      <button type="button" class="tm-n" data-done="${esc(c.key)}" aria-pressed="${done.has(c.key)}" aria-label="Passaggio ${c.n}: segna come fatto">${done.has(c.key) ? "✓" : c.n}</button>
      <div><div class="tm-hd"><b class="tm-h">${esc(B.HOW[c.how])}</b>${copyBtn(c)}</div>
      ${c.set?.acc ? `<p class="tm-acc">${c.set.acc === "Farfalla" ? "Inserisci la farfalla" : "Usa il cestello"}</p>` : ""}
      <p>${esc(c.text)}</p>
      ${c.add.length ? addHtml(c) : ""}
      ${c.set ? edit === c.key ? editHtml(c) : `${setHtml(c)}${footHtml(c)}` : ""}
      ${c.tips.map((t) => `<p class="hint">${esc(t)}</p>`).join("")}</div></li>`;
    const why = () => recipe.steps?.length ? "In questa ricetta nessun passaggio si fa con il Bimby." : "Questa ricetta non ha la preparazione: scrivila con «Personalizza» e qui compariranno le impostazioni.";
    const notices = () => `${p.suggested ? `<p class="kb-tip">La ricetta non ha la preparazione: questo è un procedimento standard per impasti di farina e burro, proposto dall'app. Controllalo prima di usarlo.</p>` : ""}${p.warn.map((w) => `<p class="tm-warn">${esc(w)}</p>`).join("")}`;
    // guida: prima cosa aggiungere, poi cosa impostare
    function drawStep() {
      const list = steps(), c = list[at], k = p.cards.indexOf(c), notes = [];
      for (let i = k + 1; p.cards[i]?.where === "nota"; i++) notes.push(p.cards[i].text);
      if (at === 0) for (let i = k - 1; i >= 0; i--) notes.unshift(p.cards[i].text);
      dlg.innerHTML = `<header class="ck-top"><div><small>${esc(recipe.title)}${recipe.note ? ` · ${esc(recipe.note)}` : ""}</small><b>Passaggio ${at + 1} di ${list.length}</b></div><button type="button" class="ghost tm-view" data-view="list">Elenco</button><button type="button" class="icon-btn" data-close aria-label="Chiudi">✕</button></header>
        <div class="ck-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${at + 1}">${list.map((_, i) => `<i class="${i <= at ? "on" : ""}"></i>`).join("")}</div>
        <main class="ck-main tm-one ${c.where}" tabindex="-1">
          ${at === 0 ? notices() : ""}
          <div class="tm-hd"><h2>${esc(B.HOW[c.how])}</h2>${copyBtn(c)}</div>
          ${c.set?.acc ? `<p class="tm-acc">${c.set.acc === "Farfalla" ? "Inserisci la farfalla" : "Usa il cestello"}</p>` : ""}
          ${c.where === "fuori" ? `<p class="ck-step">${esc(c.text)}</p>` : ""}
          ${c.add.length ? `<h4>${c.where === "fuori" ? "Ingredienti" : "Aggiungi nel boccale"}</h4>${addHtml(c)}` : ""}
          ${c.set ? `<h4>Imposta</h4>${edit === c.key ? editHtml(c) : `${setHtml(c)}${footHtml(c)}`}` : ""}
          ${c.tips.map((t) => `<p class="hint">${esc(t)}</p>`).join("")}
          ${c.where === "bimby" ? `<p class="tm-src">${esc(c.text)}</p>` : ""}
          ${notes.map((t) => `<p class="tm-note">${esc(t)}</p>`).join("")}
        </main>
        <footer class="ck-nav"><button type="button" class="ghost" data-prev${at ? "" : " disabled"}>Indietro</button><button type="button" class="primary" data-next>${at === list.length - 1 ? "Fine" : "Avanti"}</button></footer>`;
    }
    function draw() {
      dlg.classList.toggle("list", view === "list" || p.empty);
      if (view === "step" && !p.empty) return drawStep();
      const top = dlg.querySelector(".ck-main")?.scrollTop ?? 0;
      dlg.innerHTML = `<header class="ck-top"><div><small>${esc(recipe.title)}</small><b>Bimby TM7</b></div>${p.empty ? "" : `<button type="button" class="ghost tm-view" data-view="step">Guida</button>`}<button type="button" class="icon-btn" data-close aria-label="Chiudi">✕</button></header>
        <main class="ck-main" tabindex="-1">
          ${recipe.note ? `<p class="meta">${esc(recipe.note)}</p>` : ""}
          ${notices()}
          ${p.empty ? `<p class="kb-tip">${why()}</p>` : `<p class="hint">I valori con ≈ non sono scritti nella ricetta: sono stime da controllare la prima volta. Se li correggi restano salvati.</p>`}
          <ol class="tm-list">${p.cards.map(card).join("")}</ol>
          ${p.empty ? "" : `<details class="kb-card"><summary>Salvarla anche in Cookidoo</summary><p class="hint">Cookidoo non importa testi o file: crea una ricetta in «Ricette create» e incolla gli ingredienti, poi i passaggi uno alla volta con il simbolo di copia accanto a ciascuno. Quelli già copiati hanno la spunta. Per cucinare non serve: basta la guida.</p>
          <div class="sec-row"><button type="button" class="ghost" data-copy="items">Copia ingredienti</button><button type="button" class="ghost" data-copy="steps">Copia tutti i passaggi</button></div></details>`}
        </main>
        <footer class="ck-nav tm-nav">${p.empty ? "" : `<button type="button" class="ghost" data-print>Stampa o PDF</button><button type="button" class="primary" data-share>Condividi</button>`}</footer>`;
      dlg.querySelector(".ck-main").scrollTop = top;
    }
    const text = () => B.shareText(recipe.title, recipe.note, items, p);
    // copia senza uscire dalla schermata; se gli appunti moderni non sono disponibili usa il metodo classico
    const toClipboard = async (t) => {
      try { await navigator.clipboard.writeText(t); return true; } catch { /* sotto */ }
      const a = document.createElement("textarea"); a.value = t; a.readOnly = true; a.style.cssText = "position:fixed;top:0;left:0;opacity:0;font-size:16px";
      dlg.append(a); a.select(); a.setSelectionRange(0, t.length);
      let ok = false; try { ok = document.execCommand("copy"); } catch { /* resta false */ }
      a.remove(); return ok;
    };
    const copy = async (b, t) => {
      const old = b.textContent;
      if (!await toClipboard(t)) return prompt("Copia il testo:", t);
      b.textContent = "Copiato"; setTimeout(() => { b.textContent = old; }, 1800);
    };
    // stampa: solo la scheda, fuori dalla finestra (le finestre a schermo intero stampano una pagina sola)
    const print = () => {
      const el = document.createElement("section"); el.id = "tm-print";
      el.innerHTML = `<h1>${esc(recipe.title)}</h1><p>Bimby TM7${recipe.note ? ` · ${esc(recipe.note)}` : ""}</p>${p.suggested ? "<p>Procedimento standard proposto dall'app: controllalo prima di usarlo.</p>" : ""}${p.warn.map((w) => `<p><b>Attenzione:</b> ${esc(w)}</p>`).join("")}
        <table><thead><tr><th></th><th>Passaggio</th><th>Aggiungi</th><th>Tempo</th><th>Temp.</th><th>Vel.</th><th>Lame</th></tr></thead><tbody>${p.cards.map((c) => { const s = c.set, e = (k) => c.est.includes(k) ? "≈ " : ""; return `<tr><td>${c.n ?? ""}</td><td${s ? "" : ' colspan="6"'}>${s ? `<b>${esc(B.HOW[c.how])}.</b> ` : c.where === "fuori" ? "<b>Fuori dal Bimby.</b> " : ""}${esc(c.text)}${s?.acc ? ` <i>(${esc(s.acc.toLowerCase())})</i>` : ""}${c.tips.map((t) => `<br><small>${esc(t)}</small>`).join("")}</td>${s ? `<td>${c.add.map((a) => `${esc(a.food)} <b>${esc(a.qty)}</b>`).join("<br>")}</td><td>${e("time")}${s.time != null ? B.timeText(s.time) : "confezione"}</td><td>${s.temp != null ? `${e("temp")}${s.temp}°` : "—"}</td><td>${s.mode ? "Impasto" : e("speed") + B.speedText(s.speed)}</td><td>${s.mode ? "—" : s.reverse ? "antiorario" : "orario"}</td>` : ""}</tr>`; }).join("")}</tbody></table>
        <p><small>≈ valore stimato, non indicato nella ricetta.</small></p>`;
      document.body.append(el); document.body.classList.add("tm-printing");
      const end = () => { document.body.classList.remove("tm-printing"); el.remove(); };
      window.addEventListener("afterprint", end, { once: true });
      window.print();
    };
    dlg.onclick = async (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const d = b.dataset;
      if ("close" in d) return dlg.close();
      if (d.view) { view = d.view; edit = null; return draw(); }
      if ("prev" in d) return go(at - 1);
      if ("next" in d) return at === steps().length - 1 ? dlg.close() : go(at + 1);
      if (d.done) { if (done.has(d.done)) done.delete(d.done); else done.add(d.done); return draw(); }
      if (d.edit) { edit = d.edit; return draw(); }
      if ("cancel" in d) { edit = null; return draw(); }
      if ("reset" in d) return saveFix(edit, null);
      if (d.text) {
        const c = p.cards.find((x) => x.key === d.text), t = B.stepCopy(c);
        if (!await toClipboard(t)) return prompt("Copia il testo:", t);
        copied.add(c.key); if (b.isConnected) b.outerHTML = copyBtn(c); // la spunta resta: tornando da Cookidoo si vede dove si era arrivati
        return dlg.querySelector(`[data-text="${CSS.escape(c.key)}"]`)?.focus({ preventScroll: true });
      }
      if (d.copy) return copy(b, d.copy === "items" ? B.itemsText(p.batches > 1 ? recipe.items(p.batches) : items) : B.stepsText(p));
      if ("print" in d) return print();
      if ("share" in d) {
        try { if (navigator.share) { await navigator.share({ title: `${recipe.title} · Bimby TM7`, text: text() }); return; } } catch (x) { if (x?.name === "AbortError") return; }
        copy(b, text());
      }
    };
    const go = (k) => { const from = at; at = Math.max(0, Math.min(steps().length - 1, k)); edit = null; draw(); dlg.querySelector(".ck-main").scrollTop = 0; slide(dlg, Math.sign(at - from)); };
    const sliding = () => view === "step" && !p.empty && !edit;
    dlg.onkeydown = (e) => { if (sliding() && e.key === "ArrowRight") go(at + 1); if (sliding() && e.key === "ArrowLeft") go(at - 1); };
    let x0 = null, y0 = 0;
    dlg.ontouchstart = (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; };
    dlg.ontouchend = (e) => {
      if (x0 == null || !sliding()) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) go(at + (dx < 0 ? 1 : -1));
    };
    dlg.onsubmit = (e) => {
      e.preventDefault();
      const f = e.target, n = (k) => Math.max(0, parseInt(f.elements[k].value, 10) || 0), sp = f.elements.speed.value;
      const time = n("m") * 60 + n("s"), cur = p.cards.find((c) => c.key === f.dataset.key)?.set;
      if (!time && cur?.time != null) { alert("Scrivi un tempo maggiore di zero."); return; }
      saveFix(f.dataset.key, { time: time || null, temp: Number(f.elements.temp.value) || null, speed: sp === "" ? null : sp === "Soft" ? sp : Number(sp), reverse: f.elements.rev.checked });
    };
    calc(); dlg.innerHTML = ""; draw(); dlg.showModal(); keepOn();
  }
  return { open };
}
