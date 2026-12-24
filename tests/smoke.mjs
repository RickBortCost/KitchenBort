// Test end-to-end dell'interfaccia (Playwright, viewport mobile): PDF reali letti in locale, Claude simulato. Uso: node tests/smoke.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium, devices } from "playwright";
import { weekFor, VARIANTS, SHOPPING, sse, PDF_LIST_HTML, PDF_TABLE_HTML, SCHEMA_HTML, SCHEMA_DAYS, COOKBOOK_HTML } from "./fixtures.mjs";
import { parseItem } from "../site/pdfplan.js";
import { findFood } from "../site/foods.js";

const ROOT = "site";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2", ".mjs": "text/javascript" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = join(ROOT, path.endsWith("/") ? `${path}index.html` : path);
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;

const results = [];
let page;
// ONLY="testo" esegue solo i test il cui nome lo contiene (utile per quelli indipendenti dagli altri)
async function test(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return;
  if (process.env.ONLY && page.url() === "about:blank") await page.goto(BASE);
  const t = Date.now();
  try { await fn(); results.push([true, name]); console.log(`✓ ${name} (${Date.now() - t} ms)`); }
  catch (e) {
    results.push([false, name]); console.log(`✗ ${name}\n    ${String(e.message).split("\n")[0]}`);
    // diagnosi: messaggi di stato visibili nella pagina
    const st = await page.$$eval(".status:not([hidden])", (l) => l.map((x) => x.textContent.trim()).filter(Boolean)).catch(() => []);
    if (st.length) console.log(`    stato: ${st.join(" | ")}`);
    if (process.env.DEBUG) console.log(e.stack);
  }
  await page.evaluate(() => { document.querySelectorAll("dialog[open]").forEach((d) => d.close()); }).catch(() => {});
}
const shot = (n) => process.env.SHOTDIR ? page.screenshot({ path: `${process.env.SHOTDIR}/${n}.png` }) : null;
const assert = (cond, msg) => { if (!cond) throw new Error(msg); };

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ ...devices["iPhone 13"], acceptDownloads: true });
const requests = [];
// API di Claude simulata: la risposta dipende dal compito (riconosciuto dal prompt di sistema)
const CORS = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS", "access-control-max-age": "600" };
await ctx.route("https://api.anthropic.com/**", async (route) => {
  // risposta di preflight CORS (il browser la chiede per le intestazioni personalizzate dell'SDK)
  if (route.request().method() === "OPTIONS") { await route.fulfill({ status: 204, headers: CORS }); return; }
  const body = JSON.parse(route.request().postData() ?? "{}");
  requests.push(body);
  const sys = String(body.system ?? "");
  let text;
  if (sys.includes("menu di una settimana")) text = JSON.stringify(weekFor(body.messages[0].content[0].text.split("Date della settimana")[1].match(/\d{4}-\d{2}-\d{2}/g).slice(0, 7)));
  else if (sys.includes("varianti")) text = VARIANTS;
  else if (sys.includes("spesa")) text = SHOPPING;
  else text = "?";
  await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", ...CORS }, body: sse(text) });
});
// server di sincronizzazione simulato (contenitori cifrati in memoria)
const syncStore = new Map();
const syncRoute = async (route) => {
  const req = route.request(), id = new URL(req.url()).pathname.split("/").pop();
  const h = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, PUT, DELETE, OPTIONS", "access-control-allow-headers": "content-type", "content-type": "application/json" };
  if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: h });
  if (req.method() === "GET") return syncStore.has(id) ? route.fulfill({ status: 200, headers: h, body: syncStore.get(id) }) : route.fulfill({ status: 404, headers: h, body: '{"error":"Nessun dato"}' });
  if (req.method() === "PUT") { const box = JSON.parse(req.postData()).box; syncStore.set(id, JSON.stringify({ box, updated: new Date().toISOString() })); return route.fulfill({ status: 200, headers: h, body: '{"ok":true}' }); }
  syncStore.delete(id); return route.fulfill({ status: 200, headers: h, body: '{"ok":true}' });
};
await ctx.route("https://borteconomy.pages.dev/api/sync/**", syncRoute);
page = await ctx.newPage();
page.setDefaultTimeout(10000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("dialog", (d) => d.accept());

await test("primo avvio: scheda Piano, nessun piano", async () => {
  await page.goto(BASE);
  await page.waitForSelector("#tab-plan.active");
  assert((await page.textContent("#plan-view")).includes("Nessun piano"), "messaggio assente");
  assert((await page.textContent("#foot")).includes("v1."), "versione assente");
});

// PDF reali generati con Chromium
const pdfPage = await browser.newPage();
const makePdf = async (html) => { await pdfPage.setContent(html); return pdfPage.pdf({ format: "A4", landscape: html.includes("<table") }); };
const PDF_LIST = await makePdf(PDF_LIST_HTML), PDF_TABLE = await makePdf(PDF_TABLE_HTML);
// "foto" del piano (immagine PNG) e PDF scansionato (solo immagine, senza testo)
await pdfPage.setViewportSize({ width: 900, height: 1300 });
await pdfPage.setContent(PDF_LIST_HTML);
const PHOTO = await pdfPage.screenshot({ fullPage: true });
await pdfPage.setContent(`<html><body style="margin:0"><img style="width:100%" src="data:image/png;base64,${PHOTO.toString("base64")}"></body></html>`);
const PDF_SCAN = await pdfPage.pdf({ format: "A4", printBackground: true });
// schema "a colonne" come PDF (testo) e come foto (OCR)
await pdfPage.setViewportSize({ width: 1320, height: 900 });
await pdfPage.setContent(SCHEMA_HTML);
const SCHEMA_PNG = await pdfPage.screenshot({ fullPage: true });
const SCHEMA_PDF = await pdfPage.pdf({ width: "1400px", height: "1000px", printBackground: true });
const COOKBOOK_PDF = await makePdf(COOKBOOK_HTML.replaceAll("<table", "<table "));
await pdfPage.close();
const planText = () => page.textContent("#plan-view");
const pickDay = async (n) => { await page.click(`#plan-days button[data-v="${n}"]`); await page.waitForSelector(`#plan-days button[data-v="${n}"].on`); };

await test("PDF a elenco letto sul dispositivo, senza AI", async () => {
  await page.setInputFiles("#plan-file", { name: "piano.pdf", mimeType: "application/pdf", buffer: PDF_LIST });
  await page.waitForSelector("#plan-days"); await pickDay(1); // il piano di prova ha solo lunedì e martedì
  await page.waitForSelector("#plan-view .ing li");
  assert(requests.length === 0, "il PDF non deve passare da Claude");
  assert((await page.textContent("#plan-status")).includes("Letti dal PDF"), "riepilogo lettura assente");
  await pickDay(1);
  const t = await planText();
  for (const s of ["Latte parzialmente scremato", "200 ml", "oppure Pane integrale 40 g", "Pasta integrale", "peso a crudo", "Zucchine", "Petto di pollo", "Frutta fresca di stagione"])
    assert(t.includes(s), `manca «${s}»`);
  assert(await page.inputValue('[data-time="cena"]') === "20:15", "orario cena non letto");
  assert(await page.inputValue('[data-time="colazione"]') === "07:30", "orario colazione non letto");
  assert(t.includes("1800 kcal"), "kcal non lette");
  assert(t.includes("Bere almeno 2 litri"), "indicazioni assenti");
  assert(t.includes("Carboidrati"), "equivalenze assenti");
  await pickDay(2);
  assert((await planText()).includes("Merluzzo"), "martedì non letto");
  await shot("plan");
});

await test("PDF con tabella settimanale (giorni in colonna)", async () => {
  await page.setInputFiles("#plan-file", { name: "tabella.pdf", mimeType: "application/pdf", buffer: PDF_TABLE });
  await page.waitForFunction(() => document.querySelector("#plan-status")?.textContent.includes("tabella") || document.querySelector("#plan-view h3")?.textContent.includes("Schema"));
  assert((await page.textContent("#plan-status")).includes("7 giorni, 3 pasti, 21 alimenti"), `lettura tabella incompleta: ${await page.textContent("#plan-status")}`);
  await pickDay(4);
  let t = await planText();
  assert(t.includes("Tacchino") && t.includes("Riso"), `giovedì errato: ${t.slice(0, 300)}`);
  await pickDay(3);
  t = await planText();
  assert(t.includes("Uova") && t.includes("2 pz") && t.includes("Pasta"), "mercoledì errato");
  assert(requests.length === 0, "il PDF non deve passare da Claude");
});

await test("editor del piano: modifica dosi, aggiunge alimento, copia su tutti i giorni", async () => {
  await pickDay(1);
  await page.click('#plan-meals .kb-card[data-slot="pranzo"] .ed-open');
  await page.fill('#plan-meals .editing .ed-row:first-child .ed-qty', "90");
  await page.click("#plan-meals .editing .ed-add");
  await page.fill("#plan-meals .editing .ed-row:last-child .ed-food", "Zucchine");
  await page.fill("#plan-meals .editing .ed-row:last-child .ed-qty", "150");
  await shot("editor");
  await page.click("#plan-meals .editing .ed-copy");
  await pickDay(6);
  const t = await planText();
  assert(t.includes("90 g") && t.includes("Zucchine") && t.includes("150 g"), "modifica non copiata su sabato");
  await page.reload();
  await page.click("[data-tab=plan]");
  await pickDay(6);
  assert((await planText()).includes("Zucchine"), "modifica non salvata");
});

const OCR_TIMEOUT = 180000;
const checkOcrPlan = async (label) => {
  await page.waitForFunction(() => /Letti|Non ho/.test(document.querySelector("#plan-status")?.textContent ?? ""), null, { timeout: OCR_TIMEOUT });
  const st = await page.textContent("#plan-status");
  assert(st.includes("Letti") && st.includes("OCR"), `${label}: ${st}`);
  assert(requests.length === 0, "nessun file deve passare da Claude");
  await pickDay(1);
  const t = await planText();
  for (const s of ["Latte", "200 ml", "Pasta integrale", "80 g", "Petto di pollo", "150 g"]) assert(t.includes(s), `${label}: manca «${s}»`);
  await pickDay(2);
  assert((await planText()).includes("Merluzzo"), `${label}: martedì non letto`);
};

await test("foto del piano letta con OCR sul dispositivo", async () => {
  await page.setInputFiles("#plan-img", { name: "foto-piano.png", mimeType: "image/png", buffer: PHOTO });
  await checkOcrPlan("foto");
  await shot("ocr");
});

await test("PDF scansionato (senza testo) letto con OCR", async () => {
  await page.setInputFiles("#plan-file", { name: "scansione.pdf", mimeType: "application/pdf", buffer: PDF_SCAN });
  await checkOcrPlan("scansione");
  assert((await page.textContent("#plan-status")).includes("dal PDF (con OCR)"), "origine OCR non indicata");
});

await test("immagine senza testo: messaggio chiaro, piano precedente conservato", async () => {
  const blank = await (async () => { const p = await browser.newPage(); await p.setViewportSize({ width: 400, height: 400 }); await p.setContent('<div style="width:400px;height:400px;background:#fff"></div>'); const b = await p.screenshot(); await p.close(); return b; })();
  await page.setInputFiles("#plan-img", { name: "vuota.png", mimeType: "image/png", buffer: blank });
  await page.waitForSelector("#plan-status .err-text", { timeout: OCR_TIMEOUT });
  assert((await page.textContent("#plan-status")).includes("Non ho riconosciuto testo"), "messaggio assente");
  assert((await planText()).includes("Merluzzo"), "piano precedente perso");
});

// confronto del piano letto con lo schema: alimenti (riconosciuti dalla banca dati) e quantità, cella per cella
async function checkSchema(label, maxMiss) {
  await page.waitForFunction(() => /Letti|Non ho/.test(document.querySelector("#plan-status")?.textContent ?? "") && !document.querySelector("#plan-status .spin"), null, { timeout: OCR_TIMEOUT });
  const plan = await page.evaluate(() => JSON.parse(localStorage.getItem("kb.plan")));
  const key = (f) => findFood(f)?.key ?? f.toLowerCase();
  const miss = [];
  let tot = 0;
  SCHEMA_DAYS.forEach((d, i) => {
    const got = plan.days.find((x) => x.weekday === i + 1);
    for (const slot of ["pre_colazione", "colazione", "spuntino_mattina", "pre_pranzo", "pranzo", "merenda", "cena"]) {
      const g = got?.meals.find((m) => m.slot === slot)?.items ?? [];
      d[slot].forEach((t, j) => { tot++; const x = parseItem(t), y = g[j]; if (!y || key(y.food) !== key(x.food) || y.qty !== x.qty) miss.push(`${d.day} ${slot}: ${x.food} ${x.qty} → ${y ? `${y.food} ${y.qty}` : "—"}`); });
      if (g.length > d[slot].length) miss.push(`${d.day} ${slot}: in più ${g.slice(d[slot].length).map((y) => y.food).join(", ")}`);
    }
    tot++; if ((plan.activities?.[i + 1] ?? "") !== d.act) miss.push(`${d.day} attività: ${plan.activities?.[i + 1]}`);
  });
  console.log(`    ${label}: ${tot - miss.length}/${tot} corretti`);
  if (miss.length > maxMiss) {
    // diagnosi per la CI: cosa è stato letto il lunedì e le righe non riconosciute
    console.log(`    lunedì: ${JSON.stringify(plan.days[0]?.meals.map((m) => [m.slot, m.items.map((i) => `${i.food} ${i.qty}`)]))}`);
    console.log(`    non riconosciute: ${JSON.stringify(plan.unparsed?.slice(0, 12))}`);
    if (label === "foto") {
      const dump = await page.evaluate(async (b64) => {
        const m = await import("./pdfplan.js");
        const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
        const { lines } = await m.extractImageLines([new File([u8], "s.png", { type: "image/png" })]);
        return lines.slice(0, 8).map((l) => `${Math.round(l.y)} ${l.cells.map((c) => `${Math.round(c.x)}-${Math.round(c.x2)}:${c.text}`).join(" | ")}`);
      }, SCHEMA_PNG.toString("base64"));
      console.log(`    righe OCR:\n      ${dump.join("\n      ")}`);
    }
  }
  assert(miss.length <= maxMiss, `${label}: ${miss.length} differenze: ${miss.slice(0, 4).join(" | ")}`);
  assert(requests.length === 0, "nessun file deve passare da Claude");
}

await test("schema a colonne (pasti dentro i giorni) da PDF: lettura esatta", async () => {
  await page.setInputFiles("#plan-file", { name: "schema.pdf", mimeType: "application/pdf", buffer: SCHEMA_PDF });
  await checkSchema("PDF", 0);
  await pickDay(2);
  const t = await planText();
  assert(t.includes("Prima di colazione") && t.includes("Prima di pranzo"), "pasti «prima di» assenti");
  assert(await page.inputValue("#plan-act") === "Pausa", "attività del giorno assente nel piano");
});

await test("schema a colonne da foto: OCR con intestazioni e celle a capo", async () => {
  await page.setInputFiles("#plan-img", { name: "schema.png", mimeType: "image/png", buffer: SCHEMA_PNG });
  await checkSchema("foto", 3);
  await shot("schema");
});

await test("impostazioni: chiave API e preferenze salvate subito", async () => {
  await page.click("#set-btn");
  await page.fill("#set-key", "sk-ant-test");
  await page.fill("#set-people", "2");
  await page.fill("#set-city", "Milano");
  await page.click("#set-save");
  assert(!(await page.$("#set-dlg[open]")), "impostazioni ancora aperte");
  assert(await page.evaluate(() => sessionStorage.getItem("kb.key")) === "sk-ant-test", "chiave non salvata");
});

await test("settimana: menu con ricette da Claude", async () => {
  await page.click("[data-tab=week]");
  await page.click("#wk-gen");
  await page.waitForSelector("#wk-grid .meal");
  assert(await page.$$eval("#wk-grid .wk-day", (l) => l.length) === 7, "non 7 giorni");
  assert(await page.$$eval("#wk-grid .meal", (l) => l.length) === 21, "non 21 pasti");
  await shot("week");
});

await test("dettaglio pasto: dosi, ricetta, Google Calendar, varianti dal web", async () => {
  await page.click("#wk-grid .wk-day:first-child .meal:nth-of-type(2)");
  await page.waitForSelector("#meal-dlg[open]");
  const txt = await page.textContent("#meal-body");
  assert(txt.includes("Pasta integrale") && txt.includes("80 g") && txt.includes("Cuoci la pasta"), "dosi o ricetta assenti");
  const g = await page.getAttribute("#meal-body a[href*='calendar.google.com']", "href");
  assert(g.includes("action=TEMPLATE"), "link Google Calendar errato");
  await page.click("#mv-var");
  await page.waitForSelector("#mv-list .variant");
  await shot("variants");
  assert(requests.at(-1).tools?.[0]?.name === "web_search", "ricerca web non attiva");
  await page.click("#mv-list [data-use='0']");
  await page.waitForSelector("#meal-body .meal-h");
  assert((await page.textContent("#meal-body .meal-h")).includes("Risotto basmati"), "variante non applicata");
  assert(await page.$("#mv-reset"), "manca ripristino");
});

await test("esportazione calendario .ics", async () => {
  await page.evaluate(() => document.querySelector("#meal-dlg").close());
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#wk-ics")]);
  const ics = await readFile(await dl.path(), "utf8");
  assert(ics.startsWith("BEGIN:VCALENDAR") && (ics.match(/BEGIN:VEVENT/g) ?? []).length === 21, "ics non valido");
  assert(ics.includes("Risotto basmati"), "variante non esportata");
});

await test("lista della spesa: semplice, con AI, spunta e persistenza", async () => {
  await page.click("[data-tab=shop]");
  await page.click("#shop-basic");
  await page.waitForSelector("#shop-list .rows li");
  const t1 = await page.textContent("#shop-list");
  assert(t1.includes("Zucchine") && t1.includes("2,8 kg"), "somma per 2 persone errata");
  await page.click("#shop-gen");
  await page.waitForFunction(() => document.querySelector("#shop-meta")?.textContent.includes("9,80"));
  assert(String(requests.at(-1).system).includes("Milano"), "città non usata");
  assert((await page.textContent("#shop-meta")).includes("9,80"), "totale assente");
  await shot("shop");
  await page.check("#shop-list input[data-item='Zucchine']");
  await page.reload();
  await page.click("[data-tab=shop]");
  assert(await page.isChecked("#shop-list input[data-item='Zucchine']"), "spunta non salvata");
  await page.click("#shop-clear");
  assert(!(await page.$("#shop-list input[data-item='Zucchine']")), "articolo spuntato non rimosso");
});

await test("Oggi mostra i pasti del giorno; tema e larghezza mobile", async () => {
  await page.click("[data-tab=today]");
  await page.waitForSelector("#today-list .meal");
  await page.click("#theme-btn");
  const w = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(w <= 0, `scorrimento orizzontale di ${w}px`);
  await shot("today");
});

await test("senza AI: settimana dal ricettario, piatti simili, valori indicativi, spesa per reparto", async () => {
  const before = requests.length;
  await page.click("[data-tab=week]");
  await page.click("#wk-gen-basic");
  await page.waitForFunction(() => document.querySelector("#wk-meta")?.textContent.includes("ricettario"));
  const titles = await page.$$eval("#wk-grid .meal-title", (l) => l.map((x) => x.textContent));
  assert(titles.length >= 6 && titles.every((t) => t.trim()), "titoli dei piatti assenti");
  assert(titles.some((t) => /forno|piastra|cartoccio|padella|frittata|insalata|zuppa|minestra/i.test(t)), `nessuna preparazione: ${titles.slice(0, 5).join(" | ")}`);
  await page.locator("#wk-grid .wk-day:first-child .meal").filter({ has: page.locator(".meal-slot", { hasText: /^Pranzo/ }) }).click();
  await page.waitForSelector("#meal-dlg[open] .nutri");
  assert((await page.textContent("#meal-body .nutri")).includes("kcal"), "valori nutrizionali assenti");
  assert(await page.$$eval("#meal-body .steps li", (l) => l.length) >= 2, "ricetta assente");
  await shot("pasto-riquadri");
  await page.click("#mv-cook"); await page.click("[data-next]");
  assert((await page.textContent(".ck-top b")).startsWith("Passaggio 1 di"), "cucina guidata del pasto");
  await page.click("[data-close]");
  await page.click("#mv-tm");
  assert(await page.isVisible("#tm-dlg .ck-main"), "Bimby: passaggi del pasto assenti");
  await page.click("#tm-dlg [data-close]");
  await page.click("#mv-sim");
  await page.waitForSelector("#mv-list .variant");
  const n = await page.$$eval("#mv-list .variant", (l) => l.length);
  assert(n >= 3, `pochi piatti simili: ${n}`);
  assert((await page.textContent("#mv-list")).match(/stessi alimenti|equivalente calcolato|dal tuo piano/), "etichette assenti");
  assert(await page.$$eval("#mv-list .variant", (l) => l.every((v) => v.querySelector(".kcal-delta"))), "calorie dei piatti simili assenti");
  const sameKcal = await page.$$eval("#mv-list .variant", (l) => l.filter((v) => v.querySelector(".tag")?.textContent === "stessi alimenti").map((v) => v.querySelector(".kcal-delta").textContent));
  assert(sameKcal.every((t) => t.includes("stesse calorie")), `stessi alimenti con calorie diverse: ${sameKcal.join(" | ")}`);
  await shot("similar");
  const t = await page.textContent("#mv-list .variant:first-child b");
  await page.click("#mv-list .variant:first-child [data-use]");
  await page.waitForFunction((x) => document.querySelector("#meal-body .meal-h")?.textContent === x, t);
  assert(await page.isVisible("#meal-body .kcal-delta"), "confronto calorico con il pasto originale assente");
  await page.evaluate(() => document.querySelector("#meal-dlg").close());
  await page.click("[data-tab=shop]");
  await page.click("#shop-basic");
  await page.waitForSelector("#shop-list h2");
  const sec = await page.$$eval("#shop-list h2", (l) => l.map((x) => x.textContent));
  assert(sec.includes("Frutta e verdura") && sec.length >= 3, `reparti: ${sec.join(", ")}`);
  assert((await page.textContent("#shop-list")).includes("×"), "confezioni assenti");
  // dispensa: "ce l'ho già" sposta l'articolo e la lista si aggiorna
  const first = await page.getAttribute("#shop-list [data-have]", "data-have");
  await page.click("#shop-list [data-have]");
  await page.waitForSelector("#shop-list .covered");
  assert((await page.textContent("#shop-list .covered")).includes(first), "articolo non in «Già in dispensa»");
  assert((await page.textContent("#pantry-list")).includes(first), "articolo non in dispensa");
  await page.click("#pantry summary");
  await page.fill("#pantry-food", "Olio extravergine d'oliva");
  await page.click("#pantry-form button");
  assert((await page.textContent("#pantry-list")).includes("sempre in casa"), "dispensa: voce «sempre in casa» assente");
  // preparazioni anticipate nella settimana
  await page.click("[data-tab=week]");
  assert(await page.isVisible("#wk-prep"), "preparazioni anticipate assenti");
  await page.click("#wk-prep summary");
  assert((await page.textContent("#wk-prep-body")).includes("Domenica"), "sessione della domenica assente");
  await page.click("[data-tab=today]");
  assert(requests.length === before, "nessuna richiesta a Claude senza AI");
});

await test("diario: pasti segnati in Oggi, aderenza, peso, riepilogo", async () => {
  await page.click("[data-tab=today]");
  await page.waitForSelector("#today-list .st-bar");
  await (await page.$$("#today-list .st-bar"))[0].$eval('[data-st="done"]', (b) => b.click());
  await page.waitForSelector("#today-list .st-chip.st-done");
  await (await page.$$("#today-list .st-bar"))[1].$eval('[data-st="skip"]', (b) => b.click());
  await page.click("[data-tab=diary]");
  await page.waitForSelector("#dy-stats .tile");
  const stats = await page.textContent("#dy-stats");
  assert(stats.includes("50%"), `aderenza attesa 50%: ${stats}`);
  await page.fill("#dy-wkg", "72.4");
  await page.click("#dy-wform button");
  await page.waitForFunction(() => document.querySelector("#dy-wmeta")?.textContent.includes("72,4"));
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#dy-csv")]);
  const csvText = await readFile(await dl.path(), "utf8");
  assert(csvText.includes("Fatto") && csvText.includes("Saltato") && csvText.includes("72,4"), "CSV incompleto");
  await shot("diary");
});

await test("promemoria: impostazioni, notifiche autorizzate, avviso nel calendario", async () => {
  await ctx.grantPermissions(["notifications"]);
  await page.click("#set-btn");
  await page.selectOption("#set-alarm", "15");
  await page.check("#set-notify");
  await page.click("#set-save");
  assert(await page.evaluate(() => JSON.parse(localStorage.getItem("kb.settings")).notify === true), "notifiche non salvate");
  await page.click("[data-tab=week]");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.click("#wk-ics")]);
  const ics = await readFile(await dl.path(), "utf8");
  assert(ics.includes("BEGIN:VALARM") && ics.includes("TRIGGER:-PT15M"), "avviso assente nel calendario");
});

await test("sincronizzazione cifrata tra due dispositivi", async () => {
  // dispositivo A: attiva e ottiene la chiave
  await page.click("#set-btn");
  await page.click("#sync-new");
  await page.waitForFunction(() => document.querySelector("#sync-status")?.textContent.includes("ultima sincronizzazione"), null, { timeout: 20000 });
  const key = await page.evaluate(() => localStorage.getItem("kb.synckey"));
  await page.click("#set-dlg .actions .ghost");
  assert(syncStore.size === 1, "nessun dato sul server");
  const stored = [...syncStore.values()][0];
  assert(!stored.includes("Schema") && !stored.includes("Pasta") && !stored.includes("sk-ant"), "dati in chiaro sul server");
  // dispositivo B: nuovo browser, collega con la chiave e riceve il piano
  const ctx2 = await browser.newContext({ ...devices["iPhone 13"] });
  await ctx2.route("https://borteconomy.pages.dev/api/sync/**", syncRoute);
  const p2 = await ctx2.newPage();
  p2.on("dialog", (d) => d.type() === "prompt" ? d.accept(key) : d.accept());
  await p2.goto(BASE);
  await p2.click("#set-btn");
  await p2.click("#sync-link");
  await p2.waitForFunction(() => !!localStorage.getItem("kb.plan"), null, { timeout: 20000 });
  const planA = await page.evaluate(() => JSON.parse(localStorage.getItem("kb.plan")).title);
  assert(await p2.evaluate(() => JSON.parse(localStorage.getItem("kb.plan")).title) === planA, "piano non ricevuto");
  assert(await p2.evaluate(() => !localStorage.getItem("kb.key")), "la chiave API non deve sincronizzarsi senza consenso");
  // all'apertura B si sincronizza da solo: un nuovo dato di A arriva ricaricando la pagina
  await page.evaluate(() => { const d = JSON.parse(localStorage.getItem("kb.diary") ?? "{}"); d["2026-01-05"] = { meals: {}, weight: 70.5, t: Date.now() }; localStorage.setItem("kb.diary", JSON.stringify(d)); });
  await page.click("#set-btn");
  await page.click("#sync-now");
  await page.waitForTimeout(1500);
  await page.click("#set-dlg .actions .ghost");
  await p2.reload();
  await p2.waitForFunction(() => JSON.parse(localStorage.getItem("kb.diary") ?? "{}")["2026-01-05"]?.weight === 70.5, null, { timeout: 15000 });
  await p2.click("#set-btn");
  // B registra un peso: arriva su A
  await p2.click("#set-dlg .actions .ghost");
  await p2.click("[data-tab=diary]");
  await p2.fill("#dy-wkg", "71.8");
  await p2.click("#dy-wform button");
  await p2.waitForTimeout(3500);
  await p2.evaluate(() => document.querySelector("#sync-now").click());
  await p2.waitForTimeout(1500);
  await page.click("#set-btn");
  await page.click("#sync-now");
  await page.waitForFunction(() => Object.values(JSON.parse(localStorage.getItem("kb.diary") ?? "{}")).some((d) => d.weight === 71.8), null, { timeout: 20000 });
  await page.click("#set-dlg .actions .ghost");
  await ctx2.close();
});

await test("lista della spesa condivisa con un link", async () => {
  await page.click("[data-tab=shop]");
  await page.waitForSelector("#shop-list input[data-item]");
  await page.click("#shop-live");
  await page.waitForSelector("#share-dlg[open]");
  const url = await page.inputValue("#share-url");
  assert(/#lista=[A-Z2-9]{25}$/.test(url), `link non valido: ${url}`);
  await page.click("#share-dlg .actions .ghost");
  const firstItem = await page.getAttribute("#shop-list input[data-item]", "data-item");
  // un'altra persona apre il link (nessun dato di KitchenBort sul suo telefono)
  const ctx3 = await browser.newContext({ ...devices["iPhone 13"] });
  await ctx3.route("https://borteconomy.pages.dev/api/sync/**", syncRoute);
  const p3 = await ctx3.newPage();
  await p3.goto(url.replace("https://rickbortcost.github.io/KitchenBort/", BASE));
  const p3err = []; p3.on("pageerror", (e) => p3err.push(e.message)); p3.on("console", (m) => m.type() === "error" && p3err.push(m.text()));
  await p3.waitForSelector("#shared:not([hidden]) #sh-list input[data-sh]").catch(async (e) => { throw new Error(`${e.message.split("\n")[0]} · meta: ${await p3.textContent("#sh-meta").catch(() => "?")} · errori: ${p3err.join(" | ")} · url: ${p3.url()}`); });
  assert(await p3.isHidden(".tabs"), "l'app completa non deve comparire");
  await p3.check(`#sh-list input[data-sh="${firstItem}"]`);
  await p3.fill("#sh-food", "Pane di segale");
  await p3.click("#sh-form button");
  await p3.waitForSelector('#sh-list input[data-sh="Pane di segale"]');
  await p3.waitForTimeout(800);
  // il proprietario vede la spunta e l'articolo aggiunto
  await page.click("[data-tab=today]");
  await page.click("[data-tab=shop]");
  await page.waitForFunction((n) => document.querySelector(`#shop-list input[data-item="${n}"]`)?.checked, firstItem, { timeout: 15000 });
  await page.waitForSelector('#shop-list input[data-item="Pane di segale"]');
  assert((await page.textContent("#shop-meta")).includes("condivisa"), "stato condiviso assente");
  // il proprietario spunta il pane: arriva all'altra persona
  await page.check('#shop-list input[data-item="Pane di segale"]');
  await page.waitForTimeout(1500);
  await p3.reload();
  await p3.waitForFunction(() => document.querySelector('#sh-list input[data-sh="Pane di segale"]')?.checked, null, { timeout: 15000 });
  await ctx3.close();
});

await test("colori: palette scelta nelle impostazioni e pallini dei gruppi di alimenti", async () => {
  await page.click("#set-btn");
  await page.click('#pal-pick [data-pal="salvia"]');
  assert(await page.evaluate(() => document.documentElement.dataset.palette) === "salvia", "palette non applicata");
  await page.click("#set-dlg .actions .ghost");
  await page.reload();
  assert(await page.evaluate(() => document.documentElement.dataset.palette) === "salvia", "palette non conservata");
  const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim());
  assert(accent && accent !== "#4f46e5", `colore principale invariato: ${accent}`);
  await page.click("[data-tab=week]");
  assert(await page.$$eval("#wk-grid .fg", (l) => l.length) > 5, "pallini dei gruppi assenti");
  await page.click("#set-btn");
  await page.click('#pal-pick [data-pal="indaco"]');
  await page.click("#set-dlg .actions .ghost");
});

await test("nozione del giorno con fonte e notizie selezionate", async () => {
  await ctx.route("**/data/news.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ updated: "2026-12-01T05:00:00Z", items: [
    { title: "Dieta mediterranea, cinque consigli per mangiare bene anche quando si ha poco tempo", url: "https://news.google.com/rss/articles/a", source: "Istituto Superiore di Sanità", host: "iss.it", date: "2026-11-16T10:00:00Z", lang: "it" },
    { title: "Diet and cancer: food additives, coffee, and alcohol", url: "https://news.google.com/rss/articles/b", source: "NIH", host: "nih.gov", date: "2026-11-30T10:00:00Z", lang: "en" },
  ] }) }));
  await page.reload();
  await page.click("[data-tab=today]");
  await page.waitForFunction(() => document.querySelector("#tip-title")?.textContent.length > 5);
  const src = await page.getAttribute("#tip-src", "href");
  assert(/^https:\/\/(www\.who\.int|www\.crea\.gov\.it|www\.efsa\.europa\.eu|nutritionsource\.hsph\.harvard\.edu|www\.wcrf\.org)\//.test(src), `fonte non ammessa: ${src}`);
  const first = await page.textContent("#tip-title");
  await page.click("#tip-next");
  await page.waitForFunction((f) => document.querySelector("#tip-title").textContent !== f, first, { timeout: 5000 });
  await page.waitForSelector("#news-box:not([hidden]) #news-list li");
  assert(await page.$$eval("#news-list li", (l) => l.length) === 1, "predefinite in italiano");
  await page.click('#news-lang [data-v="all"]');
  assert(await page.$$eval("#news-list li", (l) => l.length) === 2, "tutte le notizie");
  await page.unroute("**/data/news.json");
});

await test("dolci: dosi per persone, moltiplica/dividi, creazione, modifica e importazione da Excel", async () => {
  const qty = (food) => page.$$eval("#sw-ing li", (l, f) => l.find((x) => x.querySelector("span").firstChild.textContent === f)?.querySelector("b").textContent, food);
  await page.click("[data-tab=sweets]");
  assert(await page.$$eval("#sweet-list .sweet", (l) => l.length) === 7, "ricette di partenza");
  await page.click('#sweet-list .sweet:has-text("Cantucci")');
  assert(await page.inputValue("#sw-people") === "30", "persone di partenza");
  assert(await qty("Zucchero") === "450 g", "dose base");
  await page.fill("#sw-people", "15");
  assert(await qty("Zucchero") === "225 g" && await qty("Uova") === "1½" && await qty("Sale") === "q.b.", "dosi per 15 persone");
  await page.click('#sw-mode [data-m="mult"]');
  assert(await page.inputValue("#sw-n") === "2" && await page.isVisible('#sw-op [data-op="/"].on'), "cambiando modo le dosi restano (÷2)");
  await page.fill("#sw-n", "3");
  assert(await qty("Zucchero") === "150 g", "diviso 3");
  await page.click('#sw-op [data-op="x"]');
  await page.fill("#sw-n", "1,5");
  assert(await qty("Zucchero") === "675 g", "moltiplicato 1,5");
  await page.click('[data-q="2"]');
  assert(await page.inputValue("#sw-n") === "2" && await qty("Zucchero") === "900 g" && (await page.textContent("#sw-sum")).includes("240 biscotti"), "dose doppia");
  await page.click('#sw-mode [data-m="pieces"]');
  await page.click('#sw-ctl [data-step="10"]');
  assert(await page.inputValue("#sw-pieces") === "250", "pulsante +");
  await shot("sweets");
  await page.click('[data-q="1"]');
  assert(await page.inputValue("#sw-pieces") === "120" && await qty("Zucchero") === "450 g", "ritorno alle dosi base");
  // personalizzazione e ripristino
  await page.click("#sw-edit");
  await page.fill("#se-ing .ed-row:first-child .ed-qty", "400");
  await shot("sweets-edit");
  await page.click("#sw-form [type=submit]");
  assert(await qty("Zucchero") === "400 g", "modifica non salvata");
  await page.click("#sw-edit");
  await page.click("#se-orig");
  assert(await qty("Zucchero") === "450 g", "originale non ripristinato");
  await page.click("#sweet-x button");
  // nuova ricetta con elenco incollato
  await page.click("#sweet-new");
  await page.fill("#se-name", "Torta <b>di mele</b>");
  await page.fill("#se-yield", "8");
  await page.selectOption("#se-unit", "persone");
  await page.click("#se-paste");
  await page.fill("#se-text", "Farina 200 g\n3 uova\nCannella q.b.");
  await page.click("#se-pasteok");
  await page.click("#sw-form [type=submit]");
  assert(await page.inputValue("#sw-people") === "8" && await qty("Farina") === "200 g", "nuova ricetta");
  await page.fill("#sw-people", "4");
  assert(await qty("Farina") === "100 g" && await qty("Uova") === "1½", "nuova ricetta per 4");
  await page.click("#sweet-x button");
  assert((await page.textContent("#sweet-list")).includes("Torta <b>di mele</b>"), "nome della ricetta non trattato come testo");
  // importazione, senza doppioni
  await page.setInputFiles("#sweet-file", "tests/dolci.xlsx");
  await page.waitForFunction(() => document.querySelector("#sweet-status").textContent.includes("Importati 3 elementi"));
  await page.setInputFiles("#sweet-file", "tests/dolci.xlsx");
  await page.waitForFunction(() => document.querySelector("#sweet-status").textContent.includes("già presente"));
  await page.reload();
  await page.click("[data-tab=sweets]");
  assert(await page.$$eval("#sweet-list .sweet", (l) => l.length) === 10, "ricette non conservate");
  await shot("sweets-list");
  // eliminazione e ripristino di una ricetta di partenza
  await page.click('#sweet-list .sweet:has-text("Frolla")');
  await page.click("#sw-edit"); await page.click("#se-del");
  assert(!(await page.textContent("#sweet-list")).includes("Frolla"), "ricetta non eliminata");
  await page.click("#sweet-restore");
  assert((await page.textContent("#sweet-list")).includes("Frolla"), "ricetta non ripristinata");
  assert(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, "scorrimento orizzontale");
});

await test("ricette salate e menù: piatti collegati, dosi, persone, nuovo menù", async () => {
  const qty = (food) => page.$$eval("#sw-ing li", (l, f) => l.find((x) => x.querySelector("span").firstChild.textContent === f)?.querySelector("b").textContent, food);
  await page.click("[data-tab=sweets]");
  await page.click('#sweet-kind [data-k="salato"]');
  assert(await page.$$eval("#sweet-list .sweet", (l) => l.length) === 7, "ricette salate");
  await page.click('#sweet-kind [data-k="menu"]');
  await page.click('#sweet-list .sweet:has-text("Menù 2026")');
  assert(await page.$$eval(".dishes li", (l) => l.length) === 8 && await qty("Salsiccia") === "600 g", "piatti o ingredienti del menù");
  assert(await page.isHidden("#sw-mode"), "senza numero di persone si può solo moltiplicare o dividere");
  await page.click('[data-q="2"]');
  assert(await qty("Salsiccia") === "1200 g", "menù doppio");
  await shot("menu");
  await page.click('[data-dish="1"]');
  assert((await page.textContent(".meal-h")).includes("Sfoglia stracchino") && await qty("Salsiccia") === "1200 g", "il piatto si apre con le dosi del menù");
  await page.click("#sweet-x button");
  // indicando le persone si passa alle dosi per persona (il dialogo di prova risponde con il testo vuoto: si usa l'editor)
  await page.click('#sweet-list .sweet:has-text("Menù 2026")');
  await page.click("#sw-edit");
  await page.fill("#se-yield", "10");
  await shot("menu-edit");
  await page.click("#sw-form [type=submit]");
  await page.fill("#sw-people", "5");
  assert(await qty("Salsiccia") === "300 g" && await page.$$eval(".dishes li", (l) => l.length) === 8, "menù per 5 persone");
  await page.click("#sweet-x button");
  // nuovo menù: ingredienti sommati dalle ricette collegate
  await page.click("#sweet-new");
  await page.fill("#se-name", "Cena");
  await page.fill("#se-dishes .ed-dish:nth-child(1) .ds-name", "Focaccia");
  await page.selectOption("#se-dishes .ed-dish:nth-child(2) .ds-id", { label: "Cantucci" });
  await page.click("#sw-form [type=submit]");
  assert(await qty("Zucchero") === "450 g", "somma delle ricette collegate");
  await page.click("[data-newdish]");
  assert(await page.inputValue("#se-name") === "Focaccia", "nuova ricetta dal piatto");
  await page.fill("#se-ing .ed-row:first-child .ed-food", "Farina"); await page.fill("#se-ing .ed-row:first-child .ed-qty", "500");
  await page.click("#sw-form [type=submit]");
  await page.click("#sweet-x button");
  await page.click('#sweet-list .sweet:has-text("Cena")');
  assert(await page.$$eval("[data-dish]", (l) => l.length) === 2 && await qty("Farina") === "1138 g", "ricetta collegata e sommata");
  await page.click("#sweet-x button");
});

await test("gelati: ricettario in PDF, indice per categoria, ricerca, dosi a peso, personalizzazione, rimozione", async () => {
  await page.click("[data-tab=sweets]");
  await page.setInputFiles("#sweet-file", { name: "piano.pdf", mimeType: "application/pdf", buffer: PDF_LIST });
  await page.waitForFunction(() => document.querySelector("#sweet-status").textContent.includes("non riconosco"), null, { timeout: 20000 });
  await page.setInputFiles("#sweet-file", { name: "gelati.pdf", mimeType: "application/pdf", buffer: COOKBOOK_PDF });
  await page.waitForFunction(() => document.querySelector("#sweet-status").textContent.includes("Importate 3 ricette"), null, { timeout: 20000 });
  assert((await page.$$eval(".idx summary", (l) => l.map((x) => x.innerText.replace(/\s+/g, " ")).join("|"))) === "Gelato Artigianale 1|Coperture & Variegati 1|Ricette d’Autore 1", "indice");
  await page.click('.idx[data-cat="Gelato Artigianale"] summary');
  await page.click('.idx-row:has-text("Crema di prova")');
  const qty = (food) => page.$$eval("#sw-ing li", (l, f) => l.find((x) => x.querySelector("span").firstChild.textContent === f)?.querySelector("b").textContent, food);
  assert(await qty("Latte Intero") === "700 g" && (await page.textContent("#sweet-body")).includes("180 kcal"), "ricetta del libro");
  await page.fill("#sw-people", "5");
  assert(await qty("Latte Intero") === "350 g", "100 g a testa per 5 persone");
  await page.click('#sw-mode [data-m="pieces"]'); await page.fill("#sw-pieces", "2000");
  assert(await qty("Zucchero") === "400 g", "dosi per peso");
  await page.click("#sw-edit"); await page.fill("#se-name", "Crema mia"); await page.click("#sw-form [type=submit]");
  await page.click("#sweet-x button");
  assert(await page.isVisible('.idx-row:has-text("Crema mia")'), "la categoria resta aperta e mostra la modifica");
  await page.fill("#sweet-q", "pistacchio autrice");
  assert(await page.$$eval("#sweet-list .sweet", (l) => l.length) === 1, "ricerca per ingrediente e autore");
  await page.fill("#sweet-q", "cantucci");
  assert((await page.textContent("#sweet-list")).includes("Cantucci"), "ricerca in tutte le ricette");
  await page.fill("#sweet-q", "");
  await page.reload(); await page.click("[data-tab=sweets]"); await page.click('#sweet-kind [data-k="gelato"]');
  assert(await page.$$eval(".idx", (l) => l.length) === 3, "ricettario conservato");
  // ricettario in Markdown: prende il posto di quello importato prima; un file qualsiasi viene rifiutato
  await page.setInputFiles("#sweet-file", { name: "note.md", mimeType: "text/markdown", buffer: Buffer.from("# Appunti\n\n- latte") });
  await page.waitForFunction(() => document.querySelector("#sweet-status").textContent.includes("non riconosco"));
  await page.setInputFiles("#sweet-file", { name: "gelati.md", mimeType: "text/markdown", buffer: Buffer.from("# Ricette Gelato Artigianale\n\n## Crema in Markdown (p. 9)\n\n| Ingredienti | 500 g | 1’000 g |\n|---|---|---|\n| Latte Intero | 350.00 | 700.00 |\n\n**Preparazione**\n\n- Mantecare\n") });
  await page.waitForFunction(() => document.querySelector("#sweet-status").textContent.includes("Importate 1 ricette"));
  assert((await page.textContent("#sweet-book-src")).includes("Gelato Project di Andrea Rapanaro"), "fonte citata");
  await page.click("#sweet-book-del");
  assert(await page.isHidden("#sweet-book") && await page.$$eval(".idx", (l) => l.length) === 1, "resta la ricetta personalizzata");
});

await test("Bimby: esportazione con le dosi scelte, correzione salvata, copia, stampa, pasti e biscotti", async () => {
  await page.click("[data-tab=sweets]"); await page.click('#sweet-kind [data-k="dolce"]');
  await page.click("#sweet-new"); await page.fill("#se-name", "Crema Bimby"); await page.fill("#se-yield", "4"); await page.selectOption("#se-unit", "persone");
  await page.click("#se-paste"); await page.fill("#se-text", "Latte 300 g\nZucchero 100 g\nFarina 30 g"); await page.click("#se-pasteok");
  await page.fill("#se-steps", "Scaldare il latte a 40°C\nAggiungere zucchero e farina\nCuocere a 90°C per 7 minuti\nVersare nelle coppette e servire");
  await page.fill("#se-total", "boh"); await page.click("#sw-form [type=submit]");
  assert((await page.textContent("#se-err")).includes("tempo"), "tempo non valido rifiutato"); await page.fill("#se-total", "");
  await page.click("#sw-form [type=submit]");
  // tempi calcolati dai passaggi, poi scritti a mano
  const time = () => page.$eval("#sweet-body .rc-tv", (e) => e.innerText.replace(/\s+/g, " "));
  assert(/Preparazione ≈ \d+ min Tempo totale ≈ \d+ min/i.test(await time()), `tempi: ${await time()}`);
  await page.click("#sweet-body summary.rc-tv"); assert(await page.isVisible("#sweet-body .rc-time li"), "dettaglio dei tempi"); await page.waitForTimeout(200); await shot("tempi");
  await page.click("#sw-edit"); await page.fill("#se-prep", "20"); await page.fill("#se-total", "1 h 30"); await page.click("#sw-form [type=submit]");
  assert(/Preparazione 20 min Tempo totale 1 h 30 min/i.test(await time()), `tempi scritti a mano: ${await time()}`);
  await page.click('[data-q="2"]'); await page.click("#sw-tm");
  // guida: un passaggio per schermata, con cosa aggiungere e cosa impostare
  const one = async () => (await page.textContent("#tm-dlg")).replace(/\s+/g, " ");
  let g = await one(); assert(g.includes("Passaggio 1 di 4") && g.includes("600 g") && g.includes("40 °C"), `guida, passaggio 1: ${g}`);
  // copia del singolo passaggio: testo, dose scelta e impostazioni, senza uscire dalla guida
  const clip = () => page.evaluate(() => window.__clip);
  await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (t) => { window.__clip = t; } } }); });
  await page.click("#tm-dlg [data-text]"); await page.waitForSelector("#tm-dlg .tm-copy.ok");
  assert(/^Scaldare il latte a 40°C\. Aggiungere: 600 g latte\. .*\/40°C\/vel\. 2$/.test(await clip()) && (await one()).includes("Passaggio 1 di 4"), `testo copiato: ${await clip()}`);
  await page.waitForTimeout(300); await shot("bimby-guida");
  await page.click("#tm-dlg [data-next]"); await page.click("#tm-dlg [data-next]"); g = await one(); assert(g.includes("Passaggio 3 di 4") && g.includes("90 °C") && g.includes("7 min"), `guida, passaggio 3: ${g}`);
  await page.click("#tm-dlg [data-next]"); assert((await one()).includes("Fuori dal Bimby"), "guida: passaggio fuori dal robot");
  await page.click("#tm-dlg [data-prev]"); await page.click("#tm-dlg [data-view=list]");
  assert((await page.textContent("#tm-dlg .tm-card:nth-child(1)")).includes("600 g") && await page.$$eval("#tm-dlg .tm-card.bimby", (l) => l.length) === 3, "dosi o passaggi del Bimby");
  assert((await page.textContent("#tm-dlg .tm-card:nth-child(3) .tm-set")).replace(/\s+/g, " ").includes("7 min") && (await page.textContent("#tm-dlg .tm-card:nth-child(3) .tm-set")).includes("90 °C"), "tempo e temperatura della ricetta");
  assert(await page.$$eval("#tm-dlg .tm-copy", (l) => l.map((b) => b.classList.contains("ok")).join()) === "true,false,false,false", "spunta dei passaggi copiati");
  // senza gli appunti moderni resta il metodo classico
  await page.evaluate(() => { navigator.clipboard.writeText = async () => { throw new Error("no"); }; document.addEventListener("copy", () => { window.__clip = document.activeElement.value; }, { once: true }); });
  await page.click("#tm-dlg .tm-card:nth-child(4) .tm-copy"); await page.waitForSelector("#tm-dlg .tm-card:nth-child(4) .tm-copy.ok");
  assert(await clip() === "Versare nelle coppette, servire.", `copia classica: ${await clip()}`);
  await page.waitForTimeout(300); await shot("bimby");
  await page.click("#tm-dlg .tm-card:nth-child(3) [data-edit]");
  await page.fill(".tm-edit [name=m]", "9"); await page.selectOption(".tm-edit [name=speed]", "9"); await page.check(".tm-edit [name=rev]"); await shot("bimby-modifica");
  await page.click(".tm-edit .primary");
  const set3 = await page.textContent("#tm-dlg .tm-card:nth-child(3)");
  assert(set3.includes("9 min") && set3.includes("Antiorario") && set3.includes("Corretto da te") && set3.includes("Velocità6"), `correzione o limite di velocità: ${set3}`);
  await page.click("#tm-dlg [data-done]"); assert(await page.getAttribute("#tm-dlg [data-done]", "aria-pressed") === "true", "passaggio non segnato");
  // stampa: scheda presente mentre si stampa e poi rimossa
  const printed = await page.evaluate(() => { let t = ""; window.print = () => { t = document.querySelector("#tm-print").textContent; window.dispatchEvent(new Event("afterprint")); }; document.querySelector("[data-print]").click(); return [t, !!document.querySelector("#tm-print")]; });
  assert(printed[0].includes("Crema Bimby") && printed[0].includes("9 min") && !printed[1], "scheda di stampa");
  const shared = await page.evaluate(async () => { let t = ""; Object.defineProperty(navigator, "share", { configurable: true, value: async (d) => { t = d.text; } }); document.querySelector("[data-share]").click(); await new Promise((r) => setTimeout(r, 50)); delete navigator.share; return t; });
  assert(shared.includes("9 min/90°C/antiorario/vel. 6") && shared.includes("Fuori dal Bimby: Versare"), `testo condiviso: ${shared}`);
  await page.click("#tm-dlg [data-close]"); await page.click("#sw-tm"); await page.click("#tm-dlg [data-view=list]");
  assert((await page.textContent("#tm-dlg .tm-card:nth-child(3)")).includes("Corretto da te"), "correzione non salvata");
  await page.click("#tm-dlg .tm-card:nth-child(3) [data-edit]"); await page.click(".tm-edit [data-reset]");
  assert((await page.textContent("#tm-dlg .tm-card:nth-child(3) .tm-set")).includes("7 min"), "valore proposto non ripristinato");
  await page.click("#tm-dlg [data-close]");
  await page.click("#sw-edit"); await page.click("#se-del");
  await page.evaluate(() => document.querySelector("#sweet-dlg").open && document.querySelector("#sweet-dlg").close());
  await page.click('#sweet-list [data-id="base-cantucci"]'); await page.click("#sw-tm"); assert((await one()).includes("procedimento standard"), "avviso nella guida"); await page.click("#tm-dlg [data-view=list]");
  assert((await page.textContent("#tm-dlg")).includes("procedimento standard") && await page.$$eval("#tm-dlg .tm-card.bimby", (l) => l.length) === 2, "impasto suggerito");
  await page.waitForTimeout(300); await shot("bimby-biscotti");
  await page.click("#tm-dlg [data-close]"); await page.evaluate(() => document.querySelector("#sweet-dlg").close());
});
await test("schermata fissa: niente zoom con due dita, niente scorrimento laterale, un dito scorre ancora", async () => {
  const cdp = await page.context().newCDPSession(page), scale = () => page.evaluate(() => visualViewport.scale);
  const touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  const pinch = async () => { await touch("touchStart", [[170, 400], [220, 400]]); for (let i = 1; i <= 12; i++) { await touch("touchMove", [[170 - i * 10, 400], [220 + i * 10, 400]]); await page.waitForTimeout(16); } await touch("touchEnd", []); await page.waitForTimeout(150); };
  const swipe = async () => { await touch("touchStart", [[195, 560]]); for (let i = 1; i <= 15; i++) { await touch("touchMove", [[195, 560 - i * 20]]); await page.waitForTimeout(16); } await touch("touchEnd", []); await page.waitForTimeout(250); };
  for (const tab of ["today", "week", "shop", "diary", "plan", "sweets"]) {
    await page.click(`[data-tab=${tab}]`);
    const w = await page.evaluate(() => { window.scrollTo(60, 0); return [scrollX, document.documentElement.scrollWidth - innerWidth]; });
    assert(w[0] === 0 && w[1] <= 0, `scorrimento laterale in ${tab}: ${w}`);
  }
  await page.click('#sweet-kind [data-k="dolce"]'); await page.evaluate(() => scrollTo(0, 0));
  await swipe(); assert(await page.evaluate(() => scrollY) > 100, "la pagina non scorre più");
  await pinch(); assert(await scale() === 1, `zoom della pagina: ${await scale()}`);
  await page.click('#sweet-list [data-id="base-cantucci"]'); await page.waitForTimeout(300);
  await swipe(); assert(await page.evaluate(() => document.querySelector("#sweet-dlg").scrollTop) > 100, "la ricetta non scorre più");
  await pinch(); assert(await scale() === 1, `zoom della ricetta: ${await scale()}`);
  await page.click("#sweet-x button"); await cdp.detach();
});
await test("animazioni: schede, guida, lame del Bimby, festa finale, opzione per spegnerle", async () => {
  const names = (sel) => page.evaluate((q) => document.querySelector(q)?.getAnimations({ subtree: true }).map((a) => a.animationName).join() ?? "", sel);
  await page.click("[data-tab=today]"); await page.click("[data-tab=sweets]");
  assert((await names("#tab-sweets")).includes("panel-in"), "transizione della scheda");
  assert((await names(".steam")).includes("steam"), "vapore della pentola");
  await page.click('#sweet-kind [data-k="dolce"]'); await page.click("#sweet-new"); await page.fill("#se-name", "Crema animata"); await page.click("#se-paste"); await page.fill("#se-text", "Latte 300 g\nRiso 100 g"); await page.click("#se-pasteok");
  await page.fill("#se-steps", "Scaldare il latte a 90°C\nUnire il riso e cuocere per 5 minuti a velocità 1 antiorario"); await page.click("#sw-form [type=submit]");
  await page.click("#sw-tm");
  const turn = () => page.evaluate(() => { const b = document.querySelector("#tm-dlg .blades"); return b && [b.classList.contains("rev"), b.querySelector("g").getAnimations()[0]?.animationName].join(); });
  assert(await turn() === "false,turn", `lame in senso orario: ${await turn()}`);
  await page.click("#tm-dlg [data-next]"); await page.click("#tm-dlg [data-next]");
  assert(await turn() === "true,turn", `lame in senso antiorario: ${await turn()}`);
  assert((await names("#tm-dlg")).includes("step-in"), "scorrimento del passaggio");
  await page.waitForTimeout(400); await shot("lame"); await page.click("#tm-dlg [data-close]");
  await page.click("#sw-cook"); for (let i = 0; i < 3; i++) await page.click("#cook-dlg [data-next]");
  assert(await page.$$eval("#cook-dlg .burst i", (l) => l.length) === 16, "festa a fine ricetta"); await page.waitForTimeout(500); await shot("festa");
  await page.waitForSelector("#cook-dlg .burst", { state: "detached", timeout: 6000 });
  await page.click("#cook-dlg [data-next]"); await page.waitForSelector("#cook-dlg", { state: "hidden", timeout: 1500 });
  await page.click("#sweet-x button"); await page.waitForSelector("#sweet-dlg", { state: "hidden", timeout: 1500 });
  // spente dalle impostazioni: niente si muove, anche dopo aver riaperto l'app
  await page.click("#set-btn"); await page.uncheck("#set-motion"); await page.click('#set-dlg [value="cancel"]');
  await page.reload(); await page.click("[data-tab=today]"); await page.click("[data-tab=sweets]");
  assert(await page.evaluate(() => document.getAnimations().length) === 0, "animazioni ancora attive");
  await page.click("#set-btn"); await page.check("#set-motion"); await page.click('#set-dlg [value="cancel"]');
  assert(await page.evaluate(() => document.getAnimations().length) > 0, "animazioni non riattivate");
});

await test("finestre: X raggiungibile sotto la barra di stato del telefono, anche scorrendo", async () => {
  const size = page.viewportSize(), cdp = await page.context().newCDPSession(page);
  await page.setViewportSize({ width: 393, height: 700 });
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, bottom: 34 } });
  await page.click("[data-tab=sweets]"); await page.click('#sweet-kind [data-k="dolce"]');
  await page.click('#sweet-list [data-id="base-cantucci"]'); await page.waitForTimeout(500);
  const probe = () => page.evaluate(() => { const b = document.querySelector("#sweet-x button"), r = b.getBoundingClientRect(), d = document.querySelector("#sweet-dlg").getBoundingClientRect(); return { top: r.top, h: r.height, dt: d.top, db: d.bottom, hit: b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)) }; });
  for (const y of [0, 500]) {
    await page.evaluate((v) => document.querySelector("#sweet-dlg").scrollTo(0, v), y);
    const q = await probe();
    assert(q.top >= 59 && q.h >= 44 && q.dt >= 59 && q.db <= 700 - 34 && q.hit, `X non raggiungibile (scorrimento ${y}): ${JSON.stringify(q)}`);
  }
  await page.click("#sweet-x button"); assert(!await page.evaluate(() => document.querySelector("#sweet-dlg").open), "la X non chiude");
  await page.click('#sweet-list [data-id="base-cantucci"]'); await page.waitForTimeout(500); await page.mouse.click(4, 300);
  assert(!await page.evaluate(() => document.querySelector("#sweet-dlg").open), "il tocco fuori non chiude");
  // le altre finestre, anche piene, restano nell'area visibile
  for (const id of ["#meal-dlg", "#set-dlg", "#share-dlg"]) {
    const r = await page.evaluate((x) => { const d = document.querySelector(x), f = document.createElement("div"); f.style.height = "2000px"; d.append(f); d.showModal(); d.style.animation = "none"; const b = d.getBoundingClientRect(); d.close(); f.remove(); d.style.animation = ""; return [b.top, b.bottom]; }, id);
    assert(r[0] >= 59 && r[1] <= 700 - 34, `${id} fuori dall'area visibile: ${r}`);
  }
  await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} }); await cdp.detach(); await page.setViewportSize(size);
});
await test("cucina guidata: riquadri, schede, passaggi con timer e dosi scelte", async () => {
  await page.click("[data-tab=sweets]"); await page.click('#sweet-kind [data-k="dolce"]');
  await page.click("#sweet-new"); await page.fill("#se-name", "Torta guidata"); await page.fill("#se-yield", "4"); await page.selectOption("#se-unit", "persone");
  await page.click("#se-paste"); await page.fill("#se-text", "Farina 200 g\nZucchero 100 g\nLatte 300 ml"); await page.click("#se-pasteok");
  await page.fill("#se-steps", "Mescolare farina e zucchero\nScaldare il latte a 40°C per 1 secondo\nCuocere in forno a 180°C per 30-35 minuti");
  await page.click("#sw-form [type=submit]");
  await page.click('[data-q="2"]');
  await page.click("#sw-ing .tile:first-child button");
  assert(await page.getAttribute("#sw-ing .tile:first-child button", "aria-pressed") === "true", "ingrediente non spuntato");
  await shot("ricetta-riquadri");
  await page.click('[data-tabto="steps"]');
  assert(await page.isHidden("#sw-ing") && await page.$$eval(".steps.big li", (l) => l.length) === 3 && (await page.textContent(".steps.big li:nth-child(3)")).includes("30–35 min"), "scheda preparazione");
  await shot("ricetta-passaggi");
  await page.click("#sw-cook");
  assert(await page.$$eval("#cook-dlg .tile", (l) => l.length) === 3 && await page.getAttribute("#cook-dlg .tile:first-child button", "aria-pressed") === "true", "ingredienti già pesati");
  await page.waitForTimeout(300); await shot("guida-ingredienti");
  await page.click("[data-next]");
  assert((await page.$$eval(".ck-used li", (l) => l.map((x) => x.querySelector("span").textContent + " " + x.querySelector("b").textContent).join("|"))) === "Farina 400 g|Zucchero 200 g", "dosi del passaggio");
  await page.click("[data-next]");
  await page.click("[data-timer]");
  await page.click("[data-next]");
  await page.waitForSelector('.ck-running .over');
  await page.click("[data-timer]");
  await page.waitForFunction(() => /^29:5\d$/.test(document.querySelector("[data-timer] b").textContent));
  await shot("guida-passaggio");
  await page.click(".ck-running button");
  assert((await page.textContent(".ck-top b")).includes("Passaggio 2") && (await page.textContent(".ck-dials")).includes("Tempo scaduto"), "ritorno al passaggio del timer");
  await page.keyboard.press("ArrowRight"); await page.keyboard.press("ArrowRight");
  assert((await page.textContent(".ck-main")).includes("Ricetta completata"), "fine");
  await page.click("[data-next]"); // timer attivo: chiede conferma (accettata)
  assert(await page.$eval("#cook-dlg", (d) => !d.open) && await page.$eval("#sweet-dlg", (d) => d.open), "si torna alla ricetta");
  await page.click("#sweet-x button");
});

await test("nessun errore JavaScript", async () => { assert(errors.length === 0, errors.join(" | ")); });

await browser.close();
server.close();
const failed = results.filter(([ok]) => !ok).length;
console.log(failed ? `${failed} test falliti` : `${results.length} test superati`);
process.exit(failed ? 1 : 0);
