// Dati di prova: piano dieta e risposte simulate di Claude.
export const PLAN = {
  title: "Piano ipocalorico 1600 kcal", summary: "Piano mediterraneo bilanciato.", kcal: 1600,
  slots: [{ key: "colazione", name: "Colazione", time: "07:30" }, { key: "pranzo", name: "Pranzo", time: "13:00" }, { key: "cena", name: "Cena", time: "20:00" }],
  days: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, meals: [
    { slot: "colazione", note: "", items: [{ food: "Yogurt greco 0%", qty: 150, unit: "g", note: "", alternatives: [] }, { food: "Fiocchi d'avena", qty: 30, unit: "g", note: "", alternatives: [] }] },
    { slot: "pranzo", note: "", items: [{ food: "Pasta integrale", qty: 80, unit: "g", note: "peso a crudo", alternatives: [{ food: "Riso basmati", qty: 80, unit: "g" }] }, { food: "Zucchine", qty: 200, unit: "g", note: "", alternatives: [] }, { food: "Olio extravergine d'oliva", qty: 10, unit: "g", note: "", alternatives: [] }] },
    { slot: "cena", note: "", items: [{ food: weekday % 2 ? "Petto di pollo" : "Merluzzo", qty: 150, unit: "g", note: "", alternatives: [] }, { food: "Insalata mista", qty: null, unit: "", note: "a piacere", alternatives: [] }] },
  ] })),
  equivalences: [{ group: "Carboidrati", options: [{ food: "Pasta", qty: 80, unit: "g" }, { food: "Pane", qty: 100, unit: "g" }] }],
  rules: ["Bere almeno 2 litri d'acqua al giorno"],
};

export function weekFor(dates) {
  return { days: dates.map((date, i) => ({ date, meals: [
    { slot: "colazione", title: "Yogurt con avena", items: [{ food: "Yogurt greco 0%", qty: 150, unit: "g" }, { food: "Fiocchi d'avena", qty: 30, unit: "g" }], recipe: ["Unisci yogurt e avena."], prep_min: 2, tips: "" },
    { slot: "pranzo", title: "Pasta integrale con zucchine", items: [{ food: "Pasta integrale", qty: 80, unit: "g" }, { food: "Zucchine", qty: 200, unit: "g" }, { food: "Olio extravergine d'oliva", qty: 10, unit: "g" }], recipe: ["Cuoci la pasta.", "Salta le zucchine.", "Condisci con l'olio a crudo."], prep_min: 20, tips: "Prepara le zucchine la sera prima." },
    { slot: "cena", title: i % 2 ? "Merluzzo al forno" : "Pollo alla piastra", items: [{ food: i % 2 ? "Merluzzo" : "Petto di pollo", qty: 150, unit: "g" }, { food: "Insalata mista", qty: null, unit: "" }], recipe: ["Cuoci alla piastra o al forno."], prep_min: 15, tips: "" },
  ] })) };
}

export const VARIANTS = "Ecco tre varianti.\n```json\n" + JSON.stringify({ variants: [
  { title: "Risotto basmati con zucchine e menta", why: "Riso basmati 80 g equivalente alla pasta 80 g", items: [{ food: "Riso basmati", qty: 80, unit: "g" }, { food: "Zucchine", qty: 200, unit: "g" }, { food: "Olio extravergine d'oliva", qty: 10, unit: "g" }], recipe: ["Tosta il riso.", "Aggiungi le zucchine."], prep_min: 25, source_title: "Ricetta di esempio", source_url: "https://example.com/risotto" },
] }) + "\n```";

export const SHOPPING = "Lista pronta.\n```json\n" + JSON.stringify({ sections: [
  { name: "Frutta e verdura", items: [{ name: "Zucchine", need: "1,4 kg", buy: "7 zucchine medie", price_eur: 3.5, note: "" }] },
  { name: "Latticini e uova", items: [{ name: "Yogurt greco 0%", need: "1.050 g", buy: "7 vasetti da 150 g", price_eur: 6.3, note: "" }] },
], total_eur: 9.8, tips: ["Controlla sale e spezie in dispensa."] }) + "\n```";

// Risposta in streaming (SSE) nel formato dell'API Messages
export function sse(text, model = "claude-opus-5-5") {
  const ev = (type, data) => `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`;
  const parts = text.match(/[\s\S]{1,400}/g) ?? [""];
  return ev("message_start", { message: { id: "msg_test", type: "message", role: "assistant", model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } })
    + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } })
    + parts.map((p) => ev("content_block_delta", { index: 0, delta: { type: "text_delta", text: p } })).join("")
    + ev("content_block_stop", { index: 0 })
    + ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 100 } })
    + ev("message_stop", {});
}

// ---------------------------------------------------------------- PDF di prova (HTML → PDF con Chromium)
export const PDF_LIST_HTML = `<html><body style="font-family:Arial;font-size:12pt">
<h1>Piano alimentare personalizzato</h1>
<p>Paziente: Mario Bianchi — fabbisogno 1800 kcal</p>
<h2>LUNEDÌ</h2>
<p><b>Colazione (ore 7:30)</b></p>
<ul><li>Latte parzialmente scremato 200 ml</li><li>Fette biscottate integrali 30 g oppure pane integrale 40 g</li></ul>
<p><b>Spuntino</b></p><p>Frutta fresca di stagione 150 g</p>
<p><b>Pranzo</b></p><p>Pasta integrale 80 g (peso a crudo) + zucchine 200 g</p><p>Olio extravergine d'oliva 10 g</p>
<p><b>Cena ore 20:15</b></p><p>Petto di pollo 150 g</p><p>Verdure miste a piacere</p><p>Pane integrale 50 g</p>
<h2>MARTEDÌ</h2>
<p><b>Colazione</b></p><p>Yogurt bianco 125 g, fiocchi d'avena 30 g</p>
<p><b>Pranzo</b></p><p>Riso basmati 70 g, piselli 100 g</p>
<p><b>Cena</b></p><p>Merluzzo 200 g</p><p>2 uova</p>
<h2>Indicazioni generali</h2>
<p>Bere almeno 2 litri di acqua al giorno.</p>
<h2>Tabella delle equivalenze</h2>
<p>Carboidrati: pasta 80 g = riso 80 g = pane 100 g</p>
</body></html>`;

const D = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
export const PDF_TABLE_HTML = `<html><body style="font-family:Arial;font-size:9pt">
<h1>Schema settimanale</h1>
<table style="border-collapse:collapse;width:100%;table-layout:fixed" border="1" cellpadding="4">
<tr><th style="width:12%"></th>${D.map((d) => `<th>${d}</th>`).join("")}</tr>
<tr><td><b>Colazione</b></td>${D.map(() => `<td>Yogurt 125 g</td>`).join("")}</tr>
<tr><td><b>Pranzo</b></td>${D.map((d, i) => `<td>${i % 2 ? "Riso" : "Pasta"} 80 g</td>`).join("")}</tr>
<tr><td><b>Cena</b></td>${D.map((d, i) => `<td>${["Pollo", "Pesce", "Uova", "Tacchino", "Legumi", "Formaggio", "Pizza"][i]} ${[150, 200, 2, 150, 120, 60, 1][i]} ${[2, 6].includes(i) ? "pz" : "g"}</td>`).join("")}</tr>
</table></body></html>`;

// ---------------------------------------------------------------- schema settimanale "a colonne" (pasti dentro le colonne dei giorni)
const CENE = ["Merluzzo 200g", "Tacchino 150g", "Uova 120g", "Ceci In Scatola 150g", "Salmone 150g", "Tonno Sott'Olio, Sgocciolato 80g", "Pollo 150g"];
const ACTS = ["Corsa", "Pausa", "Nuoto", "Pausa", "Corsa", "Camminata", "Pausa"];
export const SCHEMA_DAYS = D.map((day, i) => ({
  day, act: ACTS[i],
  pre_colazione: ["Acqua Pre-Colazione 300g"],
  colazione: ["Yogurt Greco 150g", i % 2 ? "Fiocchi Di Mais (Cornflakes) 30g" : "Fette Biscottate Integrali 30g"],
  spuntino_mattina: ["Frutto Fresco 150g"],
  pre_pranzo: ["Verdura Cruda 100g"],
  pranzo: ["Olio D'Oliva Extrav. 10g", "Sugo/Condimento Di Verdure 100g", i % 2 ? "Riso (O Pasta Di Riso 100%) 80g" : "Pasta Integrale 70g", ...(i === 1 ? ["Sgombro O Maccarello In Scatola 100g"] : [])],
  merenda: ["Frutta A Guscio 20g"],
  cena: ["Olio D'Oliva Extrav. 10g", CENE[i]],
}));
const SECTIONS = [["pre_colazione", "Prima di Colazione.."], ["colazione", "Colazione"], ["spuntino_mattina", "Spuntino"], ["pre_pranzo", "Prima di Pranzo.."], ["pranzo", "Pranzo"], ["merenda", "Merenda"], ["cena", "Cena"], ["act", "Attività fisica"]];
export const SCHEMA_HTML = `<html><head><style>
body{font-family:Arial,sans-serif;margin:16px;background:#fff;color:#000}
h1{text-align:center;font-size:20px;font-style:italic;text-decoration:underline;background:#c6efce;width:40%;margin:0 auto 12px;padding:6px}
table{border-collapse:separate;border-spacing:6px 0;table-layout:fixed;width:1280px;font-size:12.5px}
th{background:#d9d9d9;border:1px solid #888;padding:3px;font-size:12.5px}
td.h{background:#c6efce;border:1px solid #2e7d32;font-weight:bold;padding:3px 5px}
td.a{background:#d9d9d9;font-weight:bold;padding:3px 5px}
td.i{vertical-align:top;padding:4px 5px 10px}
td.i div{margin:2px 0 4px;padding-left:13px;text-indent:-13px}
</style></head><body><h1>Schema Riassuntivo</h1><table>
<tr>${D.map((d) => `<th>${d}</th>`).join("")}</tr>
${SECTIONS.map(([k, name]) => `<tr>${SCHEMA_DAYS.map(() => `<td class="${k === "act" ? "a" : "h"}">${name}</td>`).join("")}</tr>
<tr>${SCHEMA_DAYS.map((d) => `<td class="i">${k === "act" ? d.act : d[k].map((t) => `<div>▶ ${t}</div>`).join("")}</td>`).join("")}</tr>`).join("\n")}
</table></body></html>`;

// Ricettario di prova nel formato di "Gelato Project": ricette inventate
const cbTable = (rows) => `<table>${[["Tipo di preparazione: Gelato", "", "Zuccheri", "20.0%"], ["Temperatura di servizio", "-13 °C", "Altri Solidi", "3.0%"], ["Calorie", "180 kcal", "Solidi Totali", "35.0%"]].map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>
  <table><tr><td></td><td>Peso Miscela</td></tr>${[["Ingredienti", "500 g", "1’000 g", "2’000 g"], ...rows].map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</table>`;
const cbPage = (n, chapter, html) => `<section><p>${chapter}</p>${html}<p class="foot">Gelato Project v0.1 &nbsp; ${n} &nbsp; www.cucina.li</p></section>`;
export const COOKBOOK_HTML = `<html><style>@page{size:A4;margin:0}body{margin:0;font:12pt Arial}section{height:1080px;padding:30px 45px;break-after:page;box-sizing:border-box}h1{font:32pt Arial;margin:4px 0}h2{font:22pt Arial;margin:4px 0}p{margin:3px 0}td{width:110px;padding:2px 4px;white-space:nowrap}td:first-child{width:200px}ul{list-style:none;padding:0 0 0 14px;margin:4px 0;width:420px}</style><body>
${cbPage(1, "Introduzione", "<h1>Come usare il libro</h1><h2>Ingredienti necessari</h2><ul><li>• Un frigorifero</li></ul>")}
${cbPage(2, "Ricette Gelato Artigianale", `<h1>Crema di prova [new]</h1>${cbTable([["Latte Intero", "350.00", "700.00", "1’400.00"], ["Zucchero", "100.00", "200.00", "400.00"], ["Panna 35%", "50.00", "100.00", "200.00"]])}<p>Un gelato inventato per i test.</p><h2>Preparazione</h2><ul><li>• Unire le polveri</li><li>• Scaldare il latte</li></ul>`)}
${cbPage(3, "Ricette Coperture & Variegati", "<h1>Salsa finta</h1><h2>Ingredienti</h2><ul><li>• 80 g di zucchero</li><li>• 2 uova medie (ca. 100 g)</li><li>• Sale q.b.</li></ul><h2>Procedimento</h2><ul><li>• Mescolare tutto</li></ul>")}
${cbPage(4, "Ricette d’Autore", "<h1>Autrice Inventata</h1><p>Presentazione dell’autrice.</p>")}
${cbPage(5, "Ricette d’Autore", `<h2>Sorbetto immaginario</h2>${cbTable([["Acqua", "400.00", "800.00", "1’600.00"], ["Pistacchio", "100.00", "200.00", "400.00"]])}<h2>Procedimento</h2><ul><li>• Frullare tutto</li></ul>`)}
</body></html>`;
