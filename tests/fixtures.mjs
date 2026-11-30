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
