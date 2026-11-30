// Chiamate a Claude dal browser, con la chiave API dell'utente.
// - lettura del piano dieta (PDF) → struttura JSON (output strutturato)
// - menu settimanale con dosi e ricette (output strutturato)
// - varianti dei pasti e lista della spesa con ricerca web (JSON nel testo: la ricerca web produce citazioni,
//   non compatibili con l'output strutturato)

let mod = null;
async function client(key) {
  mod ??= await import("./vendor/anthropic-sdk.js");
  const Anthropic = mod.default ?? mod.Anthropic;
  return new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

// ---------------------------------------------------------------- schemi JSON
const nullableNumber = { anyOf: [{ type: "number" }, { type: "null" }] };
const ALT = { type: "object", additionalProperties: false, required: ["food", "qty", "unit"],
  properties: { food: { type: "string" }, qty: nullableNumber, unit: { type: "string" } } };
const ITEM = { type: "object", additionalProperties: false, required: ["food", "qty", "unit", "note", "alternatives"],
  properties: { food: { type: "string" }, qty: nullableNumber, unit: { type: "string" }, note: { type: "string" },
    alternatives: { type: "array", items: ALT } } };

export const PLAN_SCHEMA = {
  type: "object", additionalProperties: false,
  required: ["title", "summary", "kcal", "slots", "days", "equivalences", "rules"],
  properties: {
    title: { type: "string" },
    summary: { type: "string" },
    kcal: nullableNumber,
    slots: { type: "array", items: { type: "object", additionalProperties: false, required: ["key", "name", "time"],
      properties: { key: { type: "string" }, name: { type: "string" }, time: { type: "string" } } } },
    days: { type: "array", items: { type: "object", additionalProperties: false, required: ["weekday", "meals"],
      properties: { weekday: { type: "integer" },
        meals: { type: "array", items: { type: "object", additionalProperties: false, required: ["slot", "items", "note"],
          properties: { slot: { type: "string" }, items: { type: "array", items: ITEM }, note: { type: "string" } } } } } } },
    equivalences: { type: "array", items: { type: "object", additionalProperties: false, required: ["group", "options"],
      properties: { group: { type: "string" }, options: { type: "array", items: ALT } } } },
    rules: { type: "array", items: { type: "string" } },
  },
};

export const WEEK_SCHEMA = {
  type: "object", additionalProperties: false, required: ["days"],
  properties: {
    days: { type: "array", items: { type: "object", additionalProperties: false, required: ["date", "meals"],
      properties: { date: { type: "string", format: "date" },
        meals: { type: "array", items: { type: "object", additionalProperties: false,
          required: ["slot", "title", "items", "recipe", "prep_min", "tips"],
          properties: { slot: { type: "string" }, title: { type: "string" }, items: { type: "array", items: ALT },
            recipe: { type: "array", items: { type: "string" } }, prep_min: { type: "integer" }, tips: { type: "string" } } } } } } },
  },
};

// ---------------------------------------------------------------- chiamata generica
async function run({ settings, system, content, schema, web, maxTokens = 32000, onProgress, signal }) {
  if (!settings.key) { const e = new Error("Manca la chiave API Anthropic: aprila dalle Impostazioni."); e.code = "nokey"; throw e; }
  const c = await client(settings.key);
  const model = settings.model || "claude-opus-5-5";
  const isHaiku = model.startsWith("claude-haiku");
  const messages = [{ role: "user", content }];
  const params = { model, max_tokens: maxTokens, system, output_config: { effort: "medium" }, messages };
  if (schema) params.output_config.format = { type: "json_schema", schema };
  if (web) params.tools = [{ type: isHaiku ? "web_search_20250305" : "web_search_20260209", name: "web_search", max_uses: 6 }];
  if (!isHaiku) { params.betas = ["server-side-fallback-2026-07-01"]; params.fallbacks = "default"; }
  let final, chars = 0;
  for (let turn = 0; turn < 5; turn++) {
    const stream = c.beta.messages.stream(params, { signal });
    stream.on("text", (d) => { chars += d.length; onProgress?.({ chars }); });
    stream.on("contentBlock", (b) => { if (b.type === "server_tool_use") onProgress?.({ chars, searching: true }); });
    final = await stream.finalMessage();
    if (final.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: final.content }); // la ricerca web continua nel turno successivo
  }
  if (final.stop_reason === "refusal") throw new Error("Claude ha rifiutato la richiesta.");
  if (final.stop_reason === "max_tokens") throw new Error("Risposta troppo lunga e interrotta: riprova o usa un piano più breve.");
  const blocks = final.content;
  const lastFb = blocks.map((b) => b.type).lastIndexOf("fallback");
  const text = blocks.slice(lastFb + 1).filter((b) => b.type === "text").map((b) => b.text).join("");
  const sources = new Map();
  for (const b of blocks) for (const s of b.citations ?? []) if (s.url) sources.set(s.url, s.title || s.url);
  return { text, sources: [...sources].map(([url, title]) => ({ url, title })) };
}

// JSON dentro il testo: blocco ```json``` (l'ultimo) oppure dal primo "{" all'ultimo "}"
export function extractJson(text) {
  const fences = [...text.matchAll(/```(?:json)?\s*([\s\S]*?)```/g)];
  const cands = fences.length ? fences.map((m) => m[1]).reverse() : [];
  const a = text.indexOf("{"), b = text.lastIndexOf("}");
  if (a >= 0 && b > a) cands.push(text.slice(a, b + 1));
  for (const s of cands) { try { return JSON.parse(s); } catch {} }
  throw new Error("Risposta di Claude non leggibile. Riprova.");
}

const today = () => new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

// ---------------------------------------------------------------- 1. piano dieta dal PDF
export async function parsePlan({ settings, pdfBase64, onProgress, signal }) {
  const system = `Sei un assistente che trascrive piani alimentari redatti da dietisti/nutrizionisti in una struttura dati fedele.
Regole:
- Trascrivi alimenti e grammature esattamente come nel documento. Non inventare alimenti, dosi o pasti assenti.
- "slots": i pasti della giornata nell'ordine del piano (es. colazione, spuntino, pranzo, merenda, cena), con una chiave breve in minuscolo senza spazi (es. "colazione", "spuntino_mattina") e un orario indicativo HH:MM (quello del piano o, se assente, uno tipico).
- "days": sempre 7 elementi, weekday 1=lunedì … 7=domenica. Se il piano è uguale per tutti i giorni o propone opzioni alternative senza indicare il giorno, distribuisci le opzioni sui 7 giorni ruotandole, così che ogni giorno abbia un menu completo.
- Per ogni alimento: qty numerica (null se "a piacere"/"q.b."), unit (g, ml, pz, cucchiaio, cucchiaino, fetta, …), note per indicazioni (es. "peso a crudo"), alternatives per le sostituzioni indicate per quell'alimento ("oppure …").
- "equivalences": tabelle di equivalenza o gruppi di sostituzione del piano (es. "Carboidrati: pasta 80 g = riso 80 g = pane 100 g").
- "rules": indicazioni generali del piano (acqua, condimenti, pasti liberi, alimenti da evitare, cotture).
- "kcal": calorie giornaliere se indicate, altrimenti null. "summary": 1-2 frasi sul tipo di piano.
Scrivi tutto in italiano.`;
  const content = [
    { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } },
    { type: "text", text: "Trascrivi questo piano alimentare nella struttura richiesta." },
  ];
  const { text } = await run({ settings, system, content, schema: PLAN_SCHEMA, maxTokens: 48000, onProgress, signal });
  return JSON.parse(text);
}

// ---------------------------------------------------------------- 2. menu della settimana con ricette
export async function planWeek({ settings, plan, dates, onProgress, signal }) {
  const system = `Sei un cuoco esperto di alimentazione controllata. Prepari il menu di una settimana rispettando in modo rigoroso un piano dieta personalizzato.
Regole obbligatorie:
- Per ogni data e ogni pasto usa gli alimenti e le grammature del piano previste per quel giorno della settimana (weekday 1=lunedì). Le dosi sono per UNA persona.
- Se il piano prevede alternative o equivalenze, scegline una e varia nel corso della settimana. Non aggiungere alimenti che il piano non prevede; sono ammessi solo spezie, erbe aromatiche, aglio, cipolla in piccola quantità, limone, aceto e brodo vegetale senza dado se compatibili con le regole del piano.
- L'olio e i condimenti grassi solo nelle quantità del piano.
- "title": nome del piatto appetibile e concreto. "items": alimenti con dose esatta (qty numerica, null solo se "q.b."). "recipe": passaggi brevi e pratici (vuoto per pasti che non richiedono preparazione, es. frutta). "prep_min": minuti totali. "tips": consiglio breve (conservazione, preparazione anticipata, cottura) o stringa vuota.
- Ottimizza la spesa: riutilizza ingredienti freschi tra giorni vicini e suggerisci preparazioni anticipate quando utile.
Scrivi in italiano.`;
  const text = `Piano dieta (JSON):
${JSON.stringify({ ...plan, file: undefined, loadedAt: undefined })}

Date della settimana (lunedì → domenica): ${dates.join(", ")}
Preferenze/allergie dell'utente: ${settings.prefs || "nessuna"}
Prepara il menu per tutte le date e tutti i pasti del piano.`;
  const res = await run({ settings, system, content: [{ type: "text", text }], schema: WEEK_SCHEMA, maxTokens: 64000, onProgress, signal });
  return JSON.parse(res.text);
}

// ---------------------------------------------------------------- 3. varianti di un pasto (ricerca web)
export async function suggestVariants({ settings, plan, meal, slotName, weekday, onProgress, signal }) {
  const system = `Sei un cuoco esperto di alimentazione controllata. Proponi varianti di un pasto che rispettino SEMPRE il piano dieta personalizzato fornito.
- Usa la ricerca web per trovare ricette reali e di stagione (oggi è ${today()}) da siti di cucina affidabili, poi adattale.
- Ogni variante deve usare solo alimenti previsti dal piano per quel pasto o loro equivalenti indicati nel piano, con grammature equivalenti. Mai superare le dosi.
- Rispetta le regole del piano e le preferenze dell'utente.
Rispondi con una frase introduttiva brevissima e poi SOLO un blocco \`\`\`json con questa forma:
{"variants":[{"title":"…","why":"perché rispetta il piano (equivalenze usate)","items":[{"food":"…","qty":80,"unit":"g"}],"recipe":["passo 1","…"],"prep_min":20,"source_title":"…","source_url":"https://…"}]}
Proponi 3 varianti. Scrivi in italiano.`;
  const dayPlan = plan.days?.find((d) => d.weekday === weekday);
  const text = `Piano dieta (JSON): ${JSON.stringify({ equivalences: plan.equivalences, rules: plan.rules, slots: plan.slots })}
Pasto previsto dal piano per questo giorno (${slotName}): ${JSON.stringify(dayPlan?.meals?.find((m) => m.slot === meal.slot) ?? null)}
Pasto attualmente in calendario: ${JSON.stringify({ title: meal.title, items: meal.items })}
Preferenze/allergie dell'utente: ${settings.prefs || "nessuna"}`;
  const res = await run({ settings, system, content: [{ type: "text", text }], web: true, maxTokens: 16000, onProgress, signal });
  const j = extractJson(res.text);
  return { variants: Array.isArray(j.variants) ? j.variants : [], sources: res.sources };
}

// ---------------------------------------------------------------- 4. lista della spesa organizzata (ricerca web)
export async function organizeShopping({ settings, items, people, dates, onProgress, signal }) {
  const system = `Sei un assistente per la spesa settimanale. Ricevi gli alimenti necessari per una settimana (quantità totali già calcolate dal menu) e li organizzi per fare la spesa in modo efficiente.
- Usa la ricerca web per verificare formati di vendita comuni e prezzi indicativi attuali in Italia${settings.city ? ` (zona: ${settings.city})` : ""}${settings.store ? `, preferibilmente presso ${settings.store}` : ""}. Oggi è ${today()}.
- Raggruppa per reparto del supermercato nell'ordine di un percorso tipico (Frutta e verdura, Pane e cereali, Carne, Pesce, Latticini e uova, Dispensa, Surgelati, Altro).
- Per ogni prodotto indica: quantità totale necessaria, confezioni consigliate da acquistare (formati reali), prezzo indicativo in euro (numero o null se non trovato), nota (es. "acquista a metà settimana per freschezza", "si può congelare").
- Non aggiungere prodotti non presenti nella lista, salvo indicare in "tips" quelli di base eventualmente da controllare in dispensa (sale, spezie).
Rispondi con una frase introduttiva brevissima e poi SOLO un blocco \`\`\`json con questa forma:
{"sections":[{"name":"Frutta e verdura","items":[{"name":"Zucchine","need":"800 g","buy":"4 zucchine medie (~800 g)","price_eur":2.4,"note":""}]}],"total_eur":45.5,"tips":["…"]}
Scrivi in italiano.`;
  const text = `Settimana: ${dates[0]} → ${dates[dates.length - 1]}
Persone: ${people}
Alimenti necessari (totali per ${people} persona/e):
${items.map((i) => `- ${i.food}: ${i.qty != null ? `${fmtQty(i.qty)} ${i.unit}` : "q.b."}`).join("\n")}`;
  const res = await run({ settings, system, content: [{ type: "text", text }], web: true, maxTokens: 16000, onProgress, signal });
  const j = extractJson(res.text);
  return { sections: Array.isArray(j.sections) ? j.sections : [], total: j.total_eur ?? null, tips: j.tips ?? [], sources: res.sources };
}

export const fmtQty = (q) => (Math.round(q * 10) / 10).toLocaleString("it-IT");

export function errorText(e) {
  const s = e?.status;
  if (e?.code === "nokey") return e.message;
  if (e?.name === "AbortError" || /abort/i.test(e?.message ?? "")) return "Operazione annullata.";
  if (s === 401 || s === 403) return "Chiave API Anthropic non valida o senza permessi. Controlla le Impostazioni.";
  if (s === 404) return "Modello non disponibile per il tuo account: scegline un altro nelle Impostazioni.";
  if (s === 429) return "Limite di richieste o credito esaurito. Riprova tra poco o controlla il tuo account Anthropic.";
  if (s === 413) return "Il PDF è troppo grande (massimo 32 MB).";
  if (s === 400) return `Richiesta rifiutata: ${e.message}`;
  if (s >= 500) return "Servizio Claude momentaneamente non disponibile. Riprova.";
  if (e?.name === "TypeError") return "Impossibile contattare Claude: controlla la connessione.";
  return e?.message ?? String(e);
}
