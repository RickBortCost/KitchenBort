// Test end-to-end dell'interfaccia (Playwright, viewport mobile), con Claude simulato. Uso: node tests/smoke.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { chromium, devices } from "playwright";
import { PLAN, weekFor, VARIANTS, SHOPPING, sse } from "./fixtures.mjs";

const ROOT = "site";
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json", ".png": "image/png", ".woff2": "font/woff2" };
const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = join(ROOT, path.endsWith("/") ? `${path}index.html` : path);
  try { const body = await readFile(file); res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" }); res.end(body); }
  catch { res.writeHead(404); res.end("not found"); }
}).listen(0);
const BASE = `http://localhost:${server.address().port}/`;

const results = [];
let page;
async function test(name, fn) {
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
  if (sys.includes("trascrivi") || sys.includes("trascrive")) text = JSON.stringify(PLAN);
  else if (sys.includes("menu di una settimana")) text = JSON.stringify(weekFor(body.messages[0].content[0].text.split("Date della settimana")[1].match(/\d{4}-\d{2}-\d{2}/g).slice(0, 7)));
  else if (sys.includes("varianti")) text = VARIANTS;
  else if (sys.includes("spesa")) text = SHOPPING;
  else text = "?";
  await route.fulfill({ status: 200, headers: { "content-type": "text/event-stream", ...CORS }, body: sse(text) });
});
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

await test("senza chiave il caricamento apre le impostazioni; salvataggio chiave", async () => {
  await page.setInputFiles("#plan-file", { name: "piano.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  await page.waitForSelector("#set-dlg[open]");
  await page.fill("#set-key", "sk-ant-test");
  await page.fill("#set-people", "2");
  await page.fill("#set-city", "Milano");
  await page.click("#set-save");
  assert(!(await page.$("#set-dlg[open]")), "impostazioni ancora aperte");
});

await test("PDF del piano letto da Claude (documento PDF + output strutturato)", async () => {
  await page.setInputFiles("#plan-file", { name: "piano.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF") });
  assert(!(await page.$("#set-dlg[open]")), "chiave non salvata: impostazioni riaperte");
  await page.waitForSelector("#plan-view .ing li");
  const req = requests.at(-1);
  assert(req.messages[0].content[0].type === "document", "PDF non inviato come documento");
  assert(req.output_config?.format?.type === "json_schema", "output strutturato assente");
  assert(req.model === "claude-opus-5-5", "modello inatteso");
  assert((await page.textContent("#plan-view")).includes("Piano ipocalorico 1600 kcal"), "titolo piano assente");
  assert((await page.textContent("#plan-view")).includes("oppure Riso basmati"), "alternative assenti");
  await shot("plan");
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
  await page.waitForSelector("#shop-list h2:has-text('Frutta e verdura')");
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

await test("nessun errore JavaScript", async () => { assert(errors.length === 0, errors.join(" | ")); });

await browser.close();
server.close();
const failed = results.filter(([ok]) => !ok).length;
console.log(failed ? `${failed} test falliti` : `${results.length} test superati`);
process.exit(failed ? 1 : 0);
