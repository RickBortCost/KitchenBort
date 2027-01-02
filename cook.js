// Visualizzazione delle ricette: ingredienti a riquadri, passaggi con tempi e temperature, cucina guidata a tutto schermo.
import { findFood } from "./foods.js";
import { slide, burst } from "./motion.js";

const plain = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// ---------------------------------------------------------------- immagini degli ingredienti (emoji del sistema: nessun file da scaricare)
// l'ordine conta: prima i nomi più specifici
const ICONS = [
  [/latte di cocco|\bcocco/, "🥥"], [/burro d.arachidi|arachid/, "🥜"], [/aceto|balsamic/, "🍾"], [/estratto|acqua di|essenza|aroma/, "💧"],
  [/pistacch|nocciol|mandorl|\bnoci?\b|pinol|anacard|macadamia|pecan|sesamo|\bsemi\b|gianduia/, "🌰"], [/panettone|pandoro/, "🍞"], [/gelato|sorbetto/, "🍨"],
  [/cacao|cioccolat|nutella|kinder|ovomaltina|\bovo\b/, "🍫"], [/caffe|espresso/, "☕"], [/\bte\b|\bthe\b|matcha|tisana/, "🍵"], [/miele|sciroppo|agave|melassa/, "🍯"],
  [/limon|lime|bergamott|cedro/, "🍋"], [/aranc|mandarin|kumquat|clementin|pompelm/, "🍊"], [/fragol/, "🍓"], [/lampon|\bmora\b|\bmore\b|mirtill|cassis|ribes|gelso|gelsi|frutti di bosco/, "🫐"],
  [/ciliegi|amaren|viscio/, "🍒"], [/banan/, "🍌"], [/mango|litchi|pitaya|guanabana|feijoa|cupuacu|papaya|cachi|passion|guava/, "🥭"], [/anguria/, "🍉"], [/melone/, "🍈"], [/ananas/, "🍍"], [/kiwi/, "🥝"], [/avocado/, "🥑"], [/pesc(a|he)\b|albicocc|prugn/, "🍑"],
  [/melanzan/, "🍆"], [/melagran|melograno/, "🔴"], [/\bmel[ae]\b/, "🍎"], [/\bper[ae]\b/, "🍐"], [/\buva\b|uvetta|\bvino\b|marsala|\bmosto/, "🍇"], [/\bfic(o|hi)\b/, "🟣"], [/castagn|marron/, "🌰"],
  [/rum\b|rhum|liquore|grappa|cognac|vodka|\bgin\b|amaretto|marnier|ratafia|tequila|whisk|scotch|spumante|prosecco|champagne|liquor|brandy|vermouth|campari|aperol|sambuca|baileys|kirsch|william|assenzio|alchermes/, "🥃"], [/birra/, "🍺"],
  [/uov|tuorl|album/, "🥚"], [/\bburro/, "🧈"], [/yogurt|kefir|skyr/, "🥣"], [/formagg|stracchin|provol|mozzarell|ricott|parmigian|\bgrana\b|gorgonzol|mascarpon|philadelphia|caprino|feta|pecorin|burrata|casera|taleggio|sbrinz|gruyere|spalmabile|fiocchi di latte/, "🧀"],
  [/panna|latte|besciamell|bevanda (vegetale|di)/, "🥛"], [/olio.*oliv|\boliv/, "🫒"], [/\bolio/, "🫙"], [/ghiaccio/, "🧊"], [/brodo|zuppa|minestr|passato|vellutat/, "🥣"], [/\bacqua/, "💧"],
  [/\bsale\b/, "🧂"], [/vaniglia|fiori|lavanda|gelsomin|petali|sambuco|ibisco|karkade|zafferano/, "🌼"], [/cannella|zenzero|cardamom|spezi|curcuma|curry|noce moscata|chiodi/, "🌿"], [/pepe\b|peperoncin/, "🌶️"], [/menta|basilico|rosmarin|salvia|timo|prezzemol|verbena|erbe|alloro|origano|foglie/, "🌿"],
  [/lievit|bicarbonat|neutro|inulina|agar|gomma|carrub|guar|xantan|lecitin|\bfos\b|proteine|esteri|gelatina/, "⚗️"],
  [/zuccher|saccaros|destros|glucos|trealos|maltodestr|eritrit|fruttos|isomalt|stevia|maltitol|xilitol/, "🍚"], [/farina|fecola|amido|semol|grano/, "🌾"], [/biscott|amarett|cialda|savoiard|cookies|cantucc|frolla/, "🍪"],
  [/sfoglia|croissant|brioch|cornett/, "🥐"], [/pasta (di|al)\b/, "🫙"], [/lasagn|pasta|spaghett|penne|fusill|gnocch|tagliatell/, "🍝"], [/\briso|risott|basmati/, "🍚"], [/polenta|mais|popcorn/, "🌽"], [/\bpane\b|panko|pangratt|crostin|tramezzin|fett[ae] biscott|cracker|grissin|toast/, "🍞"],
  [/avena|farro|orzo|quinoa|cous|bulgur|muesli|cereali|fiocchi/, "🌾"], [/fagiol|ceci|lenticch|piselli|legum|soia|edamame|fave/, "🫘"], [/tofu|tempeh|seitan/, "🥡"],
  [/salam|prosciutt|speck|bresaola|mortadella|pancetta|bacon|guancial/, "🥓"], [/salsicci|wurstel/, "🌭"], [/pollo|tacchin|fagiano|anatra/, "🍗"], [/cinghial|manzo|vitell|maial|pork|agnell|bistecc|carne|coniglio|hamburger|macinat/, "🥩"],
  [/gamber|scamp|mazzancoll/, "🦐"], [/calamar|seppi|polpo|totan/, "🦑"], [/cozz|vongol|ostric/, "🦪"], [/salmon|merluzz|tonno|acciug|alici|orat|branzin|sgombr|pesce|baccal|trota|platess|sogliol|sardin|nasell/, "🐟"],
  [/pomodor|passata/, "🍅"], [/carot/, "🥕"], [/zucchin|cetriol/, "🥒"], [/zucca/, "🎃"], [/patat|pure\b/, "🥔"], [/cipoll|scalogn|porr/, "🧅"], [/\baglio/, "🧄"], [/broccol|cavol|verz/, "🥦"], [/peperon/, "🫑"], [/fungh|porcin|champignon|tartufo/, "🍄"],
  [/insalat|lattug|radicch|rucol|spinac|bietol|verdur|cicori|finocch|asparag|sedano|fagiolin|carciof|alga/, "🥬"], [/barbabietol|rapa|ravanell/, "🥕"], [/frutt/, "🍏"], [/butterscotch|meringa|marshmallow|canditi|caramell|marmellat|confettur|salsa|crema|variegatur|topping/, "🍮"], [/torta|crostata|cheesecake|pan di spagna/, "🍰"], [/granita|ghiacciol/, "🍧"],
];
const GROUP_ICON = { cereale: "🌾", amido: "🥔", pane: "🍞", colazione: "🥣", legumi: "🫘", pesce_bianco: "🐟", pesce_azzurro: "🐟", pesce_scatola: "🐟", molluschi: "🦐", carne_bianca: "🍗", carne_rossa: "🥩", salumi: "🥓", uova: "🥚", formaggio: "🧀", latte: "🥛", yogurt: "🥣", frutta: "🍏", frutta_trasf: "🍏", guscio: "🌰", verdura: "🥬", olio: "🫒", sugo: "🍅" };
export function foodIcon(name, fallback = "") {
  const n = plain(name);
  let best = null;
  for (const [re, e] of ICONS) if (re.test(n)) { best = e; break; }
  return best ?? GROUP_ICON[findFood(name)?.group] ?? fallback;
}
// nei nomi delle ricette conta la prima parola riconosciuta ("Lasagne radicchio e provola" → lasagne)
export function dishIcon(name, fallback = "🍽️") {
  const n = plain(name);
  let at = Infinity, icon = null;
  for (const [re, e] of ICONS) { const m = n.match(re); if (m && m.index < at) { at = m.index; icon = e; } }
  return icon ?? fallback;
}
const pic = (esc, food) => { const e = foodIcon(food); return `<i class="pic${e ? "" : " letter"}" aria-hidden="true">${e || esc(String(food).trim().charAt(0).toUpperCase())}</i>`; };

// riquadri degli ingredienti: items [{ food, qty (testo), sub, pre (html) }], done = indici già pesati
export const tiles = (items, esc, done = new Set()) => items.map((i, k) => `<li class="tile"><button type="button" data-ck="${k}" aria-pressed="${done.has(k)}">${pic(esc, i.food)}<b>${esc(i.qty)}</b><span>${esc(i.food)}${i.sub ? `<small class="alt">${esc(i.sub)}</small>` : ""}</span></button></li>`).join("");
export function wireTiles(el, done, onChange) {
  el.onclick = (e) => {
    const b = e.target.closest("[data-ck]"); if (!b) return;
    const k = Number(b.dataset.ck); if (done.has(k)) done.delete(k); else done.add(k);
    b.setAttribute("aria-pressed", String(done.has(k))); onChange?.();
  };
}

// ---------------------------------------------------------------- tempi e temperature nel testo di un passaggio
const WORDS = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, dieci: 10, quindici: 15, venti: 20, trenta: 30 };
const n = (s) => Number(String(s).replace(",", "."));
export function stepInfo(text, limit = 2) {
  const t = String(text ?? ""), temps = [], times = [];
  for (const m of t.matchAll(/([-−–+]?\s?\d+)(?:\s?°?\s?C?\s?[-–/]\s?([-−–]?\d+))?\s?°\s?C?(?![a-z])/g)) {
    const a = m[1].replace(/\s/g, "").replace(/[–-]/, "−"), b = m[2]?.replace(/[–-]/, "−"), v = `${a}${b ? `${b.startsWith("−") ? " / " : "–"}${b}` : ""}°`;
    if (!temps.includes(v)) temps.push(v);
  }
  const re = /(?:(\d+(?:[.,]\d+)?)(?:\s?(?:[-–/]|a|o)\s?(\d+(?:[.,]\d+)?))?\s?(secondi|secondo|sec|minuti|minuto|min|ore|ora|h)\b\.?(?:\s?e\s(\d+)\s?(secondi|secondo|sec|minuti|minuto|min)\b)?)|\b(un paio di|un|uno|una|due|tre|quattro|cinque|dieci|quindici|venti|trenta)\s(secondi|secondo|minuti|minuto|ore|ora)\b|\b(un.ora)\b|\b(mezz.?ora)\b/gi;
  const unit = (u) => /^s/i.test(u) ? 1 : /^m/i.test(u) ? 60 : 3600, name = { 1: "sec", 60: "min", 3600: "h" };
  for (const m of t.matchAll(re)) {
    let sec, label, max;
    if (m[1]) { const u = unit(m[3]), extra = m[4] ? n(m[4]) * unit(m[5]) : 0; sec = n(m[1]) * u + extra; max = m[2] ? n(m[2]) * u : sec; label = `${m[1]}${m[2] ? `–${m[2]}` : ""} ${name[u]}${extra ? ` ${m[4]} ${name[unit(m[5])]}` : ""}`; }
    else if (m[6]) { const u = unit(m[7]), k = /paio/i.test(m[6]) ? 2 : WORDS[m[6].toLowerCase()]; sec = k * u; label = `${k} ${name[u]}`; }
    else if (m[8]) { sec = 3600; label = "1 h"; } else { sec = 1800; label = "30 min"; }
    if (sec > 0 && !times.some((x) => x.label === label)) times.push({ sec, label, max: max ?? sec });
  }
  return { temps: temps.slice(0, limit), times: times.slice(0, limit) };
}

// ---------------------------------------------------------------- ingredienti citati in un passaggio
const GENERIC = new Set("intero intera interi pastorizzato pastorizzata fresco fresca freschi magro magra bianco bianca atomizzato polvere grassa grassi pasta succo scorza purea farina olio della delle degli dello dalla nero nera puro pura naturale tostate tostato fondente grattugiata circa sciroppo tipo foglie semi crema acqua gomma dolce extravergine secco secca integrale medie grande grandi piccolo".split(" "));
const stem = (w) => w.replace(/[aeiou]+$/, "").replace(/h$/, "");
const SUGAR = /saccaros|destros|glucos|trealos|fruttos|eritrit|maltodestr|zuccher|isomalt|maltitol|xilitol|sorbitol/, POWDER = /polvere|neutro|inulina|\bsale\b|farina|fecola|amido|agar|gomma|proteine|\bfos\b|lievito/;
export function mentioned(step, items) {
  const cut = plain(step).split(/\b(?:tranne|eccetto|esclus[oaei]|a parte)\b/), text = cut[0], excl = cut[1]?.split(/[.;:]|,? (?:poi|e (?:frullare|mescolare|scaldare|portare))\b/)[0] ?? "";
  const words = (s) => new Set(s.split(/[^a-z0-9]+/).filter(Boolean).map(stem));
  const inText = words(text.replace(/latte in polvere/g, "lattepolvere")), inExcl = words(excl.replace(/latte in polvere/g, "lattepolvere"));
  const allOf = /tutt[iaeo] (gli |il resto degli )?ingredienti/.test(text), powders = /\bpolveri\b/.test(text), sugars = /\bzuccheri\b|\bpolioli\b/.test(text);
  return items.map((i, k) => [i, k]).filter(([i]) => {
    const f = plain(i.food).replace(/latte in polvere( magro| intero)?/, "lattepolvere"), all = f.split(/[^a-z]+/).filter((w) => w.length > 3 || /^(te|the|rum|gin|fos)$/.test(w));
    const own = all.filter((w) => !GENERIC.has(w)), keys = (own.length ? own : all).map(stem);
    const hit = (set) => keys.some((w) => w.length > 1 && set.has(w)) && (!/condensat/.test(f) || [...set].some((w) => w.startsWith("condensat")));
    if (hit(inExcl)) return false;
    return allOf || hit(inText) || (powders && (SUGAR.test(f) || POWDER.test(f) || f === "lattepolvere") && !/pasta/.test(f)) || (sugars && SUGAR.test(f));
  }).map(([, k]) => k);
}

// passaggi della cucina guidata: preparazione e poi cotture in forno non già descritte
export const withBaking = (steps, baking = []) => {
  const told = steps.some((s) => /forno|infornar|cuocer/i.test(s) && stepInfo(s).temps.length);
  return told ? [...steps] : [...steps, ...baking.map((b, i) => `${baking.length > 1 ? `${i + 1}ª cottura: cuocere` : "Cuocere"} in forno${b.temp ? ` a ${b.temp}°C` : ""}${b.time ? ` per ${b.time} minuti` : ""}`)];
};
const chips = (s, esc) => { const i = stepInfo(s); return i.temps.length || i.times.length ? `<span class="st-info">${i.times.map((t) => `<span>⏱ ${esc(t.label)}</span>`).join("")}${i.temps.map((t) => `<span>🌡 ${esc(t)}</span>`).join("")}</span>` : ""; };
export const stepList = (steps, esc) => `<ol class="steps big">${steps.map((s, k) => `<li><button type="button" data-go="${k + 1}" aria-label="Passaggio ${k + 1}: apri nella cucina guidata"><span>${esc(s)}</span>${chips(s, esc)}</button></li>`).join("")}</ol>`;

// schede Ingredienti | Preparazione: bodyEl contiene [data-pane]
export const tabsHtml = `<div class="seg rc-tabs" role="tablist"><button type="button" role="tab" data-tabto="ing" class="on" aria-selected="true">Ingredienti</button><button type="button" role="tab" data-tabto="steps" aria-selected="false">Preparazione</button></div>`;
export function wireTabs(root) {
  root.querySelectorAll("[data-tabto]").forEach((b) => b.onclick = () => {
    root.querySelectorAll("[data-tabto]").forEach((x) => { x.classList.toggle("on", x === b); x.setAttribute("aria-selected", String(x === b)); });
    root.querySelectorAll("[data-pane]").forEach((x) => { x.hidden = x.dataset.pane !== b.dataset.tabto; });
  });
}

// ---------------------------------------------------------------- cucina guidata
const clock = (s) => { s = Math.max(0, Math.ceil(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = String(s % 60).padStart(2, "0"); return h ? `${h}:${String(m).padStart(2, "0")}:${x}` : `${m}:${x}`; };
let g = null, audio = null, wake = null;
function beep() {
  try {
    navigator.vibrate?.([300, 150, 300, 150, 300]);
    if (!audio) return;
    for (let i = 0; i < 4; i++) {
      const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * 0.45;
      o.frequency.value = i % 2 ? 660 : 880; v.gain.setValueAtTime(0.25, t); v.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      o.connect(v).connect(audio.destination); o.start(t); o.stop(t + 0.42);
    }
  } catch { /* senza suono resta l'avviso a schermo */ }
}
const keepOn = async () => { try { if (g && !document.hidden) wake = await navigator.wakeLock?.request("screen"); } catch { /* non supportato */ } };
const left = (t) => t.end ? (t.end - Date.now()) / 1000 : t.rest;

// recipe: { title, note, items: [{ food, qty, sub }], steps: [testo] }; at = passaggio iniziale (0 = ingredienti)
export function guide(recipe, { esc, at = 0, done = new Set() }) {
  const dlg = document.querySelector("#cook-dlg");
  const first = recipe.items.length ? 0 : 1, last = recipe.steps.length + 1; // last = schermata finale
  g = { at: Math.max(first, at), timers: [] };
  const mine = g;
  const timerOf = (step, k) => mine.timers.find((t) => t.step === step && t.k === k);
  const paintTimers = () => {
    for (const t of mine.timers) if (t.end && left(t) <= 0) { t.end = 0; t.rest = 0; t.over = true; beep(); }
    dlg.querySelectorAll("[data-timer]").forEach((b) => {
      const t = timerOf(mine.at, Number(b.dataset.timer)), sec = Number(b.dataset.sec), r = t ? left(t) : sec;
      b.style.setProperty("--p", `${Math.max(0, Math.min(1, r / sec)) * 360}deg`);
      b.classList.toggle("run", !!t?.end); b.classList.toggle("over", !!t?.over);
      b.querySelector("b").textContent = t ? clock(r) : b.dataset.label;
      b.querySelector("small").textContent = t?.over ? "Tempo scaduto" : t?.end ? "Tocca per la pausa" : t ? "In pausa" : "Avvia il timer";
    });
    const others = mine.timers.filter((t) => t.step !== mine.at && (t.end || t.over));
    const html = others.map((t) => `<button type="button" data-jump="${t.step}" class="${t.over ? "over" : ""}">⏱ Passaggio ${t.step}: ${t.over ? "tempo scaduto" : clock(left(t))}</button>`).join("");
    const box = dlg.querySelector(".ck-running"); if (box && box.innerHTML !== html) box.innerHTML = html;
  };
  const go = (k) => {
    const from = mine.at; mine.at = Math.max(first, Math.min(last, k)); draw(); slide(dlg, Math.sign(mine.at - from));
    if (mine.at === last && from !== last) burst(dlg, [dishIcon(recipe.title), ...new Set(recipe.items.map((i) => foodIcon(i.food)))]);
  };
  function draw() {
    const k = mine.at, step = recipe.steps[k - 1], info = step ? stepInfo(step) : null, used = step ? mentioned(step, recipe.items).map((x) => recipe.items[x]) : [];
    const total = recipe.steps.length;
    dlg.innerHTML = `
      <header class="ck-top"><div><small>${esc(recipe.title)}</small><b>${k === 0 ? "Ingredienti" : k === last ? "Fine" : `Passaggio ${k} di ${total}`}</b></div><button type="button" class="icon-btn" data-close aria-label="Chiudi la cucina guidata">✕</button></header>
      <div class="ck-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${Math.min(k, total)}">${recipe.steps.map((_, i) => `<i class="${i < k ? "on" : ""}"></i>`).join("")}</div>
      <div class="ck-running" aria-live="polite"></div>
      <main class="ck-main" tabindex="-1">${k === 0 ? `<h2>Prepara gli ingredienti</h2><p class="meta">${esc(recipe.note ?? "")} Tocca un ingrediente quando l'hai pesato.</p><ul class="ing tiles">${tiles(recipe.items, esc, done)}</ul>`
      : k === last ? `<div class="ck-end"><i class="pic huge" aria-hidden="true">${dishIcon(recipe.title)}</i><h2>Ricetta completata</h2><p class="meta">${esc(recipe.title)}</p></div>`
      : `<p class="ck-step">${esc(step)}</p>
        ${info.times.length || info.temps.length ? `<div class="ck-dials">${info.times.map((t, i) => t.sec <= 4 * 3600 ? `<button type="button" class="dial" data-timer="${i}" data-sec="${t.sec}" data-label="${esc(t.label)}"><span><b></b><small></small></span></button>` : `<div class="dial still"><span><b>${esc(t.label)}</b><small>Tempo</small></span></div>`).join("")}${info.temps.map((t) => `<div class="dial still heat"><span><b>${esc(t)}</b><small>Temperatura</small></span></div>`).join("")}</div>` : ""}
        ${used.length ? `<h4>Ingredienti di questo passaggio <small class="meta">(dosi totali della ricetta)</small></h4><ul class="ck-used">${used.map((i) => `<li>${pic(esc, i.food)}<span>${esc(i.food)}</span><b>${esc(i.qty)}</b></li>`).join("")}</ul>` : ""}`}</main>
      <footer class="ck-nav"><button type="button" class="ghost" data-prev${k === first ? " disabled" : ""}>Indietro</button><button type="button" class="primary" data-next>${k === last ? "Chiudi" : k === 0 ? "Inizia" : k === total ? "Fine" : "Avanti"}</button></footer>`;
    const list = dlg.querySelector(".tiles"); if (list) wireTiles(list, done);
    paintTimers(); dlg.querySelector(".ck-main").focus({ preventScroll: true });
  }
  const close = () => { if (mine.timers.some((t) => t.end) && !confirm("Un timer è ancora attivo. Chiudere la cucina guidata?")) return; dlg.close(); };
  dlg.onclick = (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if ("close" in b.dataset) return close();
    if ("prev" in b.dataset) return go(mine.at - 1);
    if ("next" in b.dataset) return mine.at === last ? close() : go(mine.at + 1);
    if (b.dataset.jump) return go(Number(b.dataset.jump));
    if (b.dataset.timer) {
      try { audio ??= new (window.AudioContext ?? window.webkitAudioContext)(); audio.resume?.(); } catch { /* senza suono */ }
      const k = Number(b.dataset.timer), sec = Number(b.dataset.sec), t = timerOf(mine.at, k);
      if (!t) mine.timers.push({ step: mine.at, k, end: Date.now() + sec * 1000, rest: sec });
      else if (t.over) mine.timers.splice(mine.timers.indexOf(t), 1);
      else if (t.end) { t.rest = left(t); t.end = 0; } else t.end = Date.now() + t.rest * 1000;
      paintTimers();
    }
  };
  dlg.onkeydown = (e) => { if (e.key === "ArrowRight") go(mine.at + 1); if (e.key === "ArrowLeft") go(mine.at - 1); };
  dlg.oncancel = (e) => { e.preventDefault(); close(); };
  let x0 = null, y0 = 0;
  dlg.ontouchstart = (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; };
  dlg.ontouchend = (e) => {
    if (x0 == null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 2) { if (dx < 0 && mine.at < last) go(mine.at + 1); else if (dx > 0) go(mine.at - 1); }
  };
  const tick = setInterval(paintTimers, 250);
  document.addEventListener("visibilitychange", keepOn);
  dlg.onclose = () => { clearInterval(tick); document.removeEventListener("visibilitychange", keepOn); g = null; wake?.release?.().catch(() => {}); wake = null; };
  draw(); dlg.showModal(); keepOn();
}
