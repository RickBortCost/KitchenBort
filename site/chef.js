// "Chef" locale, senza AI: sostituzioni equivalenti, piatti dal ricettario, menu della settimana e spesa per reparto.
// Regole: si usano solo alimenti dello stesso gruppo di quello del piano (pesce con pesce, legumi con legumi, …),
// con grammi ricalcolati a parità di carboidrati, proteine o calorie; le equivalenze e alternative scritte
// nel piano hanno sempre la precedenza.
import { FOODS, GROUPS, findFood, grams, inSeason, seasonal } from "./foods.js";

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const lc = (s) => s.charAt(0).toLowerCase() + s.slice(1);
const clean = (s) => String(s ?? "").replace(/\(.*?\)/g, "").replace(/\s+/g, " ").trim();
const STORAGE = /\s+(in scatola|sott'olio|sottolio|all'olio|sgocciolat[oaie]|al naturale|surgelat[oaie]|in vetro|100%|in brick|lessat[oaie])\b/gi;
const nm = (it) => it ? lc(clean(it.food).replace(STORAGE, "").replace(/\s+/g, " ").trim()) : "";
const fmt = (q) => (Math.round(q * 10) / 10).toLocaleString("it-IT");
const qtyTxt = (it) => it.qty == null ? "q.b." : `${fmt(it.qty)} ${it.unit}`.trim();

// ---------------------------------------------------------------- sostituzioni
// preferenze/allergie: si escludono gli alimenti nominati (es. "niente tonno" esclude ogni tipo di tonno)
const excludedByPrefs = (food, prefs) => {
  const words = new Set(String(prefs ?? "").toLowerCase().split(/[^a-zà-ü']+/).filter((w) => w.length >= 4));
  return words.size > 0 && food.aliases.some((a) => words.has(a.split(" ")[0]) || a.split(" ").length > 1 && String(prefs).toLowerCase().includes(a));
};
const planFoodKeys = (plan) => new Set((plan?.days ?? []).flatMap((d) => d.meals.flatMap((m) => m.items.map((i) => findFood(i.food)?.key))).filter(Boolean));

// Alternative di un alimento: dal piano (alternative ed equivalenze), poi calcolate dalla banca dati
export function swapOptions(item, { plan, prefs, month = new Date().getMonth() + 1, limit = 4 } = {}) {
  const food = findFood(item.food);
  const out = [], seen = new Set([food?.key, clean(item.food).toLowerCase()]);
  const push = (o) => { const k = findFood(o.food)?.key ?? clean(o.food).toLowerCase(); if (seen.has(k) || seen.has(clean(o.food).toLowerCase())) return; seen.add(k); out.push(o); };
  // 1. alternative scritte accanto all'alimento ("oppure …")
  for (const a of item.alternatives ?? []) push({ food: a.food, qty: a.qty, unit: a.unit, source: "piano", why: "alternativa indicata nel piano" });
  // 2. tabelle di equivalenza del piano
  for (const eq of plan?.equivalences ?? []) {
    const ref = eq.options.find((o) => (food && findFood(o.food)?.key === food.key) || clean(o.food).toLowerCase() === clean(item.food).toLowerCase());
    if (!ref || !ref.qty || item.qty == null) continue;
    for (const o of eq.options) if (o !== ref && o.qty) push({ food: o.food, qty: Math.round(item.qty * o.qty / ref.qty), unit: o.unit || item.unit, source: "equivalenza", why: `equivalenza del piano (${eq.group})` });
  }
  if (!food) return out.slice(0, limit);
  const [, basis, step] = GROUPS[food.group] ?? [];
  if (!basis) return out.slice(0, limit);
  const g = grams(item, food);
  const used = planFoodKeys(plan);
  const raw = /crud|insalat/i.test(item.food);
  const cands = FOODS.filter((f) => f.group === food.group && !f.generic && f.key !== food.key && !excludedByPrefs(f, prefs) && (!raw || f.raw))
    .map((f) => {
      let qty = null;
      if (g != null) {
        if (basis === "g") qty = g;
        else { const fld = basis === "k" ? "kcal" : basis; const a = food[fld], b = f[fld]; if (!a || !b) return null; qty = g * a / b; }
        if (g && (qty / g > 3 || qty / g < 0.33)) return null;
        qty = Math.max(step || 5, Math.round(qty / (step || 5)) * (step || 5));
      }
      const fresh = f.season && f.season.length < 12;
      const score = (used.has(f.key) ? 3 : 0) + (fresh && inSeason(f, month) ? 2 : 0) - (f.season && !inSeason(f, month) ? 4 : 0);
      return { f, qty, score };
    }).filter(Boolean).sort((a, b) => b.score - a.score || FOODS.indexOf(a.f) - FOODS.indexOf(b.f));
  // varietà: prima un alimento per tipo (pasta, riso, chicchi…), poi gli altri
  const seenRole = new Set([food.role]);
  const firstPass = [], rest = [];
  for (const c of cands) { if (!seenRole.has(c.f.role) || c.score > 0) { seenRole.add(c.f.role); firstPass.push(c); } else rest.push(c); }
  cands.splice(0, cands.length, ...firstPass, ...rest);
  const crit = { c: "stessi carboidrati", p: "stesse proteine", k: "stesse calorie", g: "stessa quantità" }[basis];
  for (const { f, qty } of cands) push({
    food: cap(f.key), qty, unit: qty == null ? "" : (item.unit === "ml" ? "ml" : "g"), source: "calcolata",
    why: `${GROUPS[food.group][0].toLowerCase()}, ${crit}${f.season && f.season.length < 12 && inSeason(f, month) ? ", di stagione" : ""}`,
  });
  return out.slice(0, limit);
}

// ---------------------------------------------------------------- ricettario
// ruoli: carb (pasta, riso, chicchi, couscous, gnocchi), patate, polenta, pane, pesce, pesce_scatola, carne, affettato,
// uova, legumi, tofu, formaggio, verdura, sugo, olio, latte, yogurt, cereale colazione, crema, purea, frutta, guscio
function roles(items) {
  const r = { all: items };
  for (const it of items) {
    const f = findFood(it.food);
    const role = f?.role ?? "altro";
    const key = ["pasta", "riso", "chicchi", "couscous", "gnocchi"].includes(role) ? "carb"
      : ["fiocchi", "avena", "gallette", "fette"].includes(role) ? "cer" : role;
    const k2 = key === "verdura" && /crud|prima d/i.test(`${it.food} ${it.note ?? ""}`) ? "crudo" : key;
    (r[k2] ??= []).push(Object.assign({}, it, { _role: role, _food: f }));
  }
  return r;
}
const first = (r, k) => r[k]?.[0] ?? null;
const prot = (r) => first(r, "pesce") ?? first(r, "pesce_scatola") ?? first(r, "carne") ?? first(r, "uova") ?? first(r, "legumi") ?? first(r, "tofu") ?? first(r, "formaggio") ?? first(r, "affettato");
const vegName = (r) => {
  const v = r.verdura?.map(nm).filter((n) => !/^verdur|^ortagg|^contorno/.test(n)) ?? [];
  return v.length ? v.join(" e ") : r.verdura ? "verdure di stagione" : "";
};
const side = (r) => [first(r, "patate") && `${nm(first(r, "patate"))} al forno`, first(r, "polenta") && "polenta", first(r, "pane") && nm(first(r, "pane")), first(r, "cer") && nm(first(r, "cer"))].filter(Boolean);
const oilStep = (r) => first(r, "olio") ? `Condisci a crudo con ${nm(first(r, "olio"))} (${qtyTxt(first(r, "olio"))}).` : null;
const carbCook = (c) => c._role === "riso" ? `Cuoci ${nm(c)} in acqua salata per il tempo indicato sulla confezione e scolalo al dente.`
  : c._role === "couscous" ? `Reidrata ${nm(c)} con pari peso di acqua bollente salata, copri 5 minuti e sgrana con una forchetta.`
  : c._role === "chicchi" ? `Sciacqua ${nm(c)} e cuocilo in acqua salata (20–30 minuti, controlla la confezione).`
  : c._role === "gnocchi" ? `Cuoci ${nm(c)} in acqua salata e scolali appena salgono a galla.`
  : `Cuoci ${nm(c)} in abbondante acqua salata e scolala al dente.`;
const vegStep = (r, how = "in padella") => r.verdura ? `Lava e taglia ${vegName(r)}; cuoci ${how} con un mestolo d'acqua, aglio o erbe aromatiche, senza grassi aggiunti.` : null;
const sugoStep = (r) => first(r, "sugo") ? `Scalda ${nm(first(r, "sugo"))} (${qtyTxt(first(r, "sugo"))}) in padella.` : null;
const withSide = (t, r, exclude = []) => { const s = side(r).filter((x) => !exclude.includes(x)); return s.length ? `${t}${/ con /.test(t) ? " e" : " con"} ${s.join(" e ")}` : t; };
const isWarmSeason = (m) => m >= 5 && m <= 9;

const T = [
  // primi piatti
  { id: "carb-legumi", need: (r) => r.carb && r.legumi, slots: ["pranzo", "cena"], min: 25,
    title: (r) => `${cap(nm(first(r, "carb")))} con ${nm(first(r, "legumi"))}${r.verdura ? ` e ${vegName(r)}` : ""}`,
    steps: (r) => [carbCook(first(r, "carb")), sugoStep(r), vegStep(r), `Aggiungi ${nm(first(r, "legumi"))} sciacquati e scalda 5 minuti.`, "Unisci tutto in padella per un minuto.", oilStep(r)] },
  { id: "minestra-legumi", need: (r) => r.carb && r.legumi && !isWarmSeason(r.month), slots: ["pranzo", "cena"], min: 30,
    title: (r) => `Minestra di ${nm(first(r, "legumi"))} e ${nm(first(r, "carb"))}`,
    steps: (r) => [`Fai insaporire ${vegName(r) || "un trito di sedano, carota e cipolla"} con un mestolo d'acqua.`, `Aggiungi ${nm(first(r, "legumi"))}${first(r, "sugo") ? ` e ${nm(first(r, "sugo"))}` : ""}, copri d'acqua e porta a bollore.`, `Cuoci ${nm(first(r, "carb"))} direttamente nella minestra, aggiungendo acqua se serve.`, oilStep(r)] },
  { id: "insalata-carb-legumi", need: (r) => r.carb && r.legumi && first(r, "carb")._role !== "pasta", slots: ["pranzo"], min: 25,
    title: (r) => `Insalata fredda di ${nm(first(r, "carb"))} con ${nm(first(r, "legumi"))}`,
    steps: (r) => [carbCook(first(r, "carb")), "Raffredda sotto l'acqua corrente.", vegStep(r, "a cubetti, crude o grigliate"), `Unisci ${nm(first(r, "legumi"))} sciacquati.`, oilStep(r)] },
  { id: "carb-pesce", need: (r) => r.carb && (r.pesce || r.pesce_scatola), slots: ["pranzo", "cena"], min: 25,
    title: (r) => `${cap(nm(first(r, "carb")))} con ${nm(first(r, "pesce") ?? first(r, "pesce_scatola"))}${r.sugo ? " al sugo di verdure" : r.verdura ? ` e ${vegName(r)}` : ""}`,
    steps: (r) => [carbCook(first(r, "carb")), sugoStep(r), vegStep(r), r.pesce ? `Cuoci ${nm(first(r, "pesce"))} a pezzetti in padella 5–6 minuti.` : `Sgocciola ${nm(first(r, "pesce_scatola"))} e aggiungilo a fuoco spento.`, "Salta tutto insieme per un minuto.", oilStep(r)] },
  { id: "insalata-carb-pesce", need: (r) => r.carb && r.pesce_scatola, slots: ["pranzo"], min: 20,
    title: (r) => `Insalata di ${nm(first(r, "carb"))} con ${nm(first(r, "pesce_scatola"))}`,
    steps: (r) => [carbCook(first(r, "carb")), "Raffredda sotto l'acqua corrente.", `Unisci ${nm(first(r, "pesce_scatola"))} sgocciolato${r.verdura ? ` e ${vegName(r)} a cubetti` : ""}.`, oilStep(r)] },
  { id: "carb-carne", need: (r) => r.carb && r.carne, slots: ["pranzo", "cena"], min: 30,
    title: (r) => `${cap(nm(first(r, "carb")))} al ragù bianco di ${nm(first(r, "carne"))}`,
    steps: (r) => [`Trita finemente ${nm(first(r, "carne"))} e rosolalo in padella antiaderente con erbe aromatiche.`, sugoStep(r), vegStep(r), carbCook(first(r, "carb")), "Manteca il condimento con la pasta o il cereale.", oilStep(r)] },
  { id: "carb-formaggio", need: (r) => r.carb && r.formaggio, slots: ["pranzo", "cena"], min: 20,
    title: (r) => `${cap(nm(first(r, "carb")))} con ${nm(first(r, "formaggio"))}${r.verdura ? ` e ${vegName(r)}` : ""}`,
    steps: (r) => [carbCook(first(r, "carb")), vegStep(r), `Manteca a fuoco spento con ${nm(first(r, "formaggio"))}.`, oilStep(r)] },
  { id: "risotto", need: (r) => r.carb && first(r, "carb")._role === "riso" && !prot(r), slots: ["pranzo", "cena"], min: 30,
    title: (r) => `Risotto ${r.verdura ? `con ${vegName(r)}` : "al pomodoro"}`,
    steps: (r) => [vegStep(r, "a pezzetti in casseruola"), `Tosta ${nm(first(r, "carb"))} a secco, poi aggiungi brodo vegetale caldo poco alla volta.`, sugoStep(r) ? `A metà cottura unisci ${nm(first(r, "sugo"))}.` : null, "Porta a cottura mescolando.", oilStep(r)] },
  { id: "carb-sugo", need: (r) => r.carb && !prot(r), slots: ["pranzo", "cena"], min: 20,
    title: (r) => `${cap(nm(first(r, "carb")))} ${r.sugo ? "al sugo di verdure" : r.verdura ? `con ${vegName(r)}` : "al pomodoro fresco e basilico"}`,
    steps: (r) => [carbCook(first(r, "carb")), sugoStep(r), vegStep(r), "Salta in padella per un minuto.", oilStep(r)] },
  { id: "carb-crema", need: (r) => r.carb && !prot(r) && r.verdura, slots: ["pranzo", "cena"], min: 25,
    title: (r) => `${cap(nm(first(r, "carb")))} con crema di ${vegName(r)}`,
    steps: (r) => [vegStep(r), `Frulla ${vegName(r)} cotte con un mestolo di acqua di cottura fino a ottenere una crema.`, carbCook(first(r, "carb")), "Manteca con la crema di verdure.", oilStep(r)] },
  { id: "carb-fredda", need: (r) => r.carb && !prot(r) && (r.verdura || r.sugo) && isWarmSeason(r.month), slots: ["pranzo"], min: 20,
    title: (r) => `${cap(nm(first(r, "carb")))} fredda con ${vegName(r) || "pomodoro fresco"}`,
    steps: (r) => [carbCook(first(r, "carb")), "Raffredda sotto l'acqua corrente.", `Unisci ${vegName(r) || "pomodoro fresco"} a cubetti, basilico e un pizzico di sale.`, oilStep(r)] },
  { id: "carb-saltato", need: (r) => r.carb && !prot(r) && first(r, "carb")._role !== "pasta", slots: ["pranzo", "cena"], min: 25,
    title: (r) => `${cap(nm(first(r, "carb")))} saltato con ${vegName(r) || "verdure di stagione"}`,
    steps: (r) => [carbCook(first(r, "carb")), vegStep(r, "in padella a fuoco vivace"), "Salta il cereale con le verdure 2 minuti.", oilStep(r)] },
  // secondi
  { id: "pesce-forno", need: (r) => r.pesce, slots: ["pranzo", "cena"], min: 25,
    title: (r) => withSide(`${cap(nm(first(r, "pesce")))} al forno${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [`Disponi ${nm(first(r, "pesce"))} su carta forno con limone, erbe e un pizzico di sale.`, vegStep(r, "in forno nella stessa teglia"), first(r, "patate") ? `Taglia ${nm(first(r, "patate"))} a spicchi e infornali 15 minuti prima del pesce.` : null, "Cuoci a 180 °C per 15–20 minuti.", oilStep(r)] },
  { id: "pesce-cartoccio", need: (r) => r.pesce, slots: ["pranzo", "cena"], min: 25,
    title: (r) => withSide(`${cap(nm(first(r, "pesce")))} al cartoccio${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [`Metti ${nm(first(r, "pesce"))} in un foglio di carta forno con ${vegName(r) || "pomodorini"}, limone e prezzemolo.`, "Chiudi bene il cartoccio e cuoci a 200 °C per 15–18 minuti.", oilStep(r)] },
  { id: "pesce-padella", need: (r) => r.pesce, slots: ["pranzo", "cena"], min: 20,
    title: (r) => withSide(`${cap(nm(first(r, "pesce")))} in padella con pomodorini${r.verdura ? ` e ${vegName(r)}` : ""}`, r),
    steps: (r) => [vegStep(r), `Adagia ${nm(first(r, "pesce"))} sulle verdure, copri e cuoci 8–10 minuti.`, oilStep(r)] },
  { id: "insalata-tonno", need: (r) => r.pesce_scatola && !r.carb, slots: ["pranzo", "cena"], min: 10,
    title: (r) => withSide(`Insalata di ${vegName(r) || "verdure"} con ${nm(first(r, "pesce_scatola"))}`, r),
    steps: (r) => [`Prepara ${vegName(r) || "le verdure"}${r.verdura ? "" : " di stagione"} lavate e tagliate.`, `Aggiungi ${nm(first(r, "pesce_scatola"))} sgocciolato.`, oilStep(r)] },
  { id: "carne-piastra", need: (r) => r.carne, slots: ["pranzo", "cena"], min: 20,
    title: (r) => withSide(`${cap(nm(first(r, "carne")))} alla piastra${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [`Cuoci ${nm(first(r, "carne"))} sulla piastra ben calda, 3–4 minuti per lato.`, vegStep(r, "alla piastra o al vapore"), oilStep(r)] },
  { id: "straccetti", need: (r) => r.carne, slots: ["pranzo", "cena"], min: 20,
    title: (r) => withSide(`Straccetti di ${nm(first(r, "carne"))}${r.verdura ? ` con ${vegName(r)}` : " al limone"}`, r),
    steps: (r) => [`Taglia ${nm(first(r, "carne"))} a listarelle.`, vegStep(r), "Aggiungi la carne e cuoci 5 minuti a fuoco vivace con limone ed erbe.", oilStep(r)] },
  { id: "frittata", need: (r) => r.uova, slots: ["pranzo", "cena"], min: 25,
    title: (r) => withSide(`Frittata al forno${r.verdura ? ` con ${vegName(r)}` : " alle erbe"}`, r),
    steps: (r) => [vegStep(r), `Sbatti ${nm(first(r, "uova"))} (${qtyTxt(first(r, "uova"))}) con erbe aromatiche e un pizzico di sale.`, "Unisci le verdure, versa in una teglia con carta forno e cuoci a 180 °C per 15–20 minuti.", oilStep(r)] },
  { id: "uova-strapazzate", need: (r) => r.uova, slots: ["colazione", "pranzo", "cena"], min: 10,
    title: (r) => withSide(`Uova strapazzate${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [vegStep(r), `Aggiungi ${nm(first(r, "uova"))} sbattute e mescola a fuoco basso finché rapprendono.`, oilStep(r)] },
  { id: "zuppa-legumi", need: (r) => r.legumi && !r.carb, slots: ["pranzo", "cena"], min: 30,
    title: (r) => withSide(`Zuppa di ${nm(first(r, "legumi"))}${r.verdura ? ` e ${vegName(r)}` : ""}`, r),
    steps: (r) => [vegStep(r, "a pezzetti in casseruola"), `Aggiungi ${nm(first(r, "legumi"))}${first(r, "sugo") ? ` e ${nm(first(r, "sugo"))}` : ""}, copri d'acqua e cuoci 15 minuti.`, "Frulla metà zuppa per renderla cremosa.", oilStep(r)] },
  { id: "legumi-umido", need: (r) => r.legumi && !r.carb, slots: ["pranzo", "cena"], min: 25,
    title: (r) => withSide(`${cap(nm(first(r, "legumi")))} in umido${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [vegStep(r), `Aggiungi ${nm(first(r, "legumi"))} ${first(r, "sugo") ? `e ${nm(first(r, "sugo"))}` : "e un po' di passata"}, cuoci 10 minuti.`, first(r, "polenta") ? `Servi sopra ${nm(first(r, "polenta"))} calda.` : null, oilStep(r)] },
  { id: "polpette-legumi", need: (r) => r.legumi && !r.carb, slots: ["pranzo", "cena"], min: 35,
    title: (r) => withSide(`Polpette di ${nm(first(r, "legumi"))} al forno${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [`Schiaccia ${nm(first(r, "legumi"))} con una forchetta, aggiungi erbe e spezie.`, "Forma le polpette e cuocile a 200 °C per 20 minuti.", vegStep(r), oilStep(r)] },
  { id: "formaggio-insalata", need: (r) => r.formaggio && !r.carb, slots: ["pranzo", "cena"], min: 10,
    title: (r) => withSide(`Insalata di ${vegName(r) || "verdure"} con ${nm(first(r, "formaggio"))}`, r),
    steps: (r) => [`Prepara ${vegName(r) || "le verdure"} lavate e tagliate.`, `Aggiungi ${nm(first(r, "formaggio"))}.`, oilStep(r)] },
  { id: "affettato", need: (r) => r.affettato, slots: ["pranzo", "cena"], min: 10,
    title: (r) => withSide(`Rotolini di ${nm(first(r, "affettato"))}${r.verdura ? ` con ${vegName(r)}` : ""}`, r),
    steps: (r) => [`Arrotola ${nm(first(r, "affettato"))} attorno a ${vegName(r) || "verdure crude a bastoncini"}.`, oilStep(r)] },
  // colazione e spuntini
  { id: "porridge", need: (r) => r.cer && first(r, "cer")._role === "avena" && (r.latte || r.yogurt), slots: ["colazione", "spuntino_mattina", "merenda"], min: 10,
    title: (r) => `Porridge di ${nm(first(r, "cer"))} con ${nm(first(r, "latte") ?? first(r, "yogurt"))}${r.guscio || r.crema ? ` e ${nm(first(r, "guscio") ?? first(r, "crema"))}` : ""}`,
    steps: (r) => [`Cuoci ${nm(first(r, "cer"))} in ${nm(first(r, "latte") ?? first(r, "yogurt"))} a fuoco basso per 5 minuti, mescolando.`, r.guscio || r.crema || r.purea || r.frutta ? `Completa con ${[first(r, "guscio"), first(r, "crema"), first(r, "purea"), first(r, "frutta")].filter(Boolean).map(nm).join(", ")}.` : null] },
  { id: "tazza", need: (r) => (r.latte || r.yogurt) && r.cer && ["fiocchi", "avena"].includes(first(r, "cer")._role), slots: ["colazione", "spuntino_mattina", "merenda"], min: 3,
    title: (r) => `Tazza di ${nm(first(r, "latte") ?? first(r, "yogurt"))} con ${nm(first(r, "cer"))}${r.guscio ? ` e ${nm(first(r, "guscio"))}` : ""}`,
    steps: (r) => [`Versa ${nm(first(r, "latte") ?? first(r, "yogurt"))} in una tazza e aggiungi ${nm(first(r, "cer"))}.`, [first(r, "guscio"), first(r, "purea"), first(r, "frutta")].some(Boolean) ? `Completa con ${[first(r, "guscio"), first(r, "purea"), first(r, "frutta")].filter(Boolean).map(nm).join(" e ")}.` : null] },
  { id: "tartine", need: (r) => r.cer && ["gallette", "fette"].includes(first(r, "cer")._role), slots: ["colazione", "spuntino_mattina", "merenda", "cena"], min: 3,
    title: (r) => `${cap(nm(first(r, "cer")))} con ${[first(r, "crema"), first(r, "purea")].filter(Boolean).map(nm).join(" e ") || nm(first(r, "guscio")) || "frutta"}${r.latte || r.yogurt ? ` e ${nm(first(r, "latte") ?? first(r, "yogurt"))}` : ""}`,
    steps: (r) => [r.crema || r.purea ? `Spalma ${[first(r, "crema"), first(r, "purea")].filter(Boolean).map(nm).join(" e poi ")} su ${nm(first(r, "cer"))}.` : `Servi ${nm(first(r, "cer"))}.`, r.guscio ? `Aggiungi ${nm(first(r, "guscio"))} tritata o a parte.` : null, r.latte || r.yogurt ? `Accompagna con ${nm(first(r, "latte") ?? first(r, "yogurt"))}.` : null] },
  { id: "bowl-yogurt", need: (r) => r.yogurt && (r.frutta || r.guscio || r.purea), slots: ["colazione", "spuntino_mattina", "merenda"], min: 3,
    title: (r) => `Bowl di ${nm(first(r, "yogurt"))} con ${[first(r, "frutta"), first(r, "guscio"), first(r, "purea")].filter(Boolean).map(nm).join(" e ")}`,
    steps: (r) => [`Versa ${nm(first(r, "yogurt"))} in una ciotola e aggiungi ${[first(r, "frutta"), first(r, "guscio"), first(r, "purea")].filter(Boolean).map(nm).join(", ")}.`] },
  { id: "frutta", need: (r) => r.frutta && !r.cer && !r.yogurt, slots: ["colazione", "spuntino_mattina", "merenda", "pranzo", "cena"], min: 2,
    title: (r) => `${cap(first(r, "frutta")._food?.generic ? `frutta di stagione${r.seasonFruit ? ` (${r.seasonFruit})` : ""}` : nm(first(r, "frutta")))}${r.guscio ? ` e ${nm(first(r, "guscio"))}` : ""}`,
    steps: () => [] },
  { id: "pinzimonio", need: (r) => r.crudo && !r.carb && !prot(r), slots: ["pre_colazione", "pre_pranzo", "pre_cena"], min: 5,
    title: (r) => `${cap(nm(first(r, "crudo")) === "verdura" ? "verdura cruda" : nm(first(r, "crudo")))} in pinzimonio`,
    steps: (r) => [`Lava e taglia ${nm(first(r, "crudo")) === "verdura" ? "la verdura cruda di stagione" : nm(first(r, "crudo"))} (${qtyTxt(first(r, "crudo"))}) a bastoncini o a foglie.`, "Condisci con limone o aceto, sale ed erbe; olio solo se previsto dal piano.", "Mangiala prima del pasto per aumentare il senso di sazietà."] },
  { id: "guscio", need: (r) => r.guscio && !r.frutta && !r.cer && !r.yogurt && !r.latte, slots: ["colazione", "spuntino_mattina", "merenda"], min: 1,
    title: (r) => cap(nm(first(r, "guscio"))), steps: () => [] },
];

function render(t, r) {
  const steps = t.steps(r).filter(Boolean);
  const cr = r.crudo?.[0];
  if (cr && !String(r.slot).startsWith("pre_")) steps.unshift(`Prima del pasto: ${nm(cr) === "verdura" ? "verdura cruda di stagione" : nm(cr)} (${qtyTxt(cr)}) in pinzimonio o in insalata, senza condimenti grassi.`);
  return { title: cap(t.title(r).replace(/\s+/g, " ").trim()), recipe: steps, prep_min: t.min, tpl: t.id };
}
export function dishesFor(meal, { slot = meal.slot, month = new Date().getMonth() + 1 } = {}) {
  const items = (meal.items ?? []).filter((i) => findFood(i.food)?.group !== "acqua");
  const r = roles(items);
  r.month = month; r.slot = slot;
  // prima del pasto la verdura si mangia cruda
  if (String(slot).startsWith("pre_") && r.verdura) { r.crudo = [...(r.crudo ?? []), ...r.verdura]; delete r.verdura; }
  r.seasonFruit = seasonal("frutta", month, 3).map((f) => f.key).join(", ");
  const ok = T.filter((t) => (t.slots.includes(slot) || (slot === "spuntino" && t.slots.includes("merenda"))) && t.need(r));
  return ok.map((t) => render(t, r));
}
export function fallbackDish(meal) {
  let names = (meal.items ?? []).filter((i) => findFood(i.food)?.group !== "acqua").map((i) => clean(i.food));
  if (!names.length) names = (meal.items ?? []).map((i) => `${clean(i.food)}${i.qty != null ? ` ${qtyTxt(i)}` : ""}`);
  return { title: names.slice(0, 3).join(", ") + (names.length > 3 ? "…" : ""), recipe: [], prep_min: 0, tpl: "elenco" };
}

// Consigli sugli alimenti generici ("frutto fresco", "verdura cotta", "frutta a guscio")
export function tipsFor(meal, month = new Date().getMonth() + 1) {
  const tips = [];
  for (const it of meal.items ?? []) {
    const f = findFood(it.food);
    if (!f?.generic) continue;
    const raw = /crud|prima d/i.test(`${it.food} ${it.note ?? ""}`);
    const s = f.group === "guscio" ? ["noci", "mandorle", "nocciole"] : raw ? FOODS.filter((x) => x.group === "verdura" && x.raw && !x.generic && inSeason(x, month)).slice(0, 4).map((x) => x.key) : seasonal(f.group, month, 4).map((x) => x.key);
    if (s.length) tips.push(`${clean(it.food)}: ${f.group === "guscio" ? "alterna" : "di stagione ora"} ${s.join(", ")}`);
    if (/acqua/i.test(it.food)) continue;
  }
  const w = (meal.items ?? []).find((i) => findFood(i.food)?.group === "acqua");
  if (w && !String(meal.slot).startsWith("pre_")) tips.push(`Ricorda: ${clean(w.food).toLowerCase()} ${qtyTxt(w)}${w.note ? ` (${w.note})` : ""}`);
  return tips;
}

// ---------------------------------------------------------------- piatti simili (senza AI)
export function similarDishes(meal, { plan, prefs, weekday, month = new Date().getMonth() + 1, max = 8 } = {}) {
  const out = [], titles = new Set([String(meal.title ?? "").toLowerCase()]);
  const add = (v) => { const k = v.title.toLowerCase(); if (titles.has(k) || out.length >= max) return; titles.add(k); out.push(v); };
  const base = (meal.items ?? []).map((i) => ({ food: i.food, qty: i.qty, unit: i.unit }));
  // 1. stessi alimenti e dosi, preparazioni diverse
  for (const d of dishesFor({ ...meal, items: base }, { month }).slice(0, 3))
    add({ ...d, items: base, why: "Stessi alimenti e grammature del piano, preparazione diversa.", kind: "preparazione" });
  // 2. sostituzione di un alimento principale con un equivalente
  const mainOrder = ["carb", "pesce", "pesce_scatola", "carne", "legumi", "uova", "formaggio", "patate", "polenta", "cer", "latte", "yogurt", "frutta", "guscio", "crema", "purea", "verdura", "crudo"];
  const r = roles(base);
  const mains = mainOrder.flatMap((k) => r[k] ?? []).slice(0, 4);
  for (const it of mains) {
    for (const o of swapOptions(it, { plan, prefs, month, limit: 2 })) {
      const items = base.map((b) => b.food === it.food ? { food: o.food, qty: o.qty, unit: o.unit || b.unit } : b);
      const d = dishesFor({ ...meal, items }, { month })[0] ?? fallbackDish({ items });
      add({ ...d, items, why: `${clean(it.food)} ${qtyTxt(it)} → ${clean(o.food).toLowerCase()} ${o.qty == null ? "q.b." : `${fmt(o.qty)} ${o.unit || it.unit}`} (${o.why}).`, kind: o.source });
    }
  }
  // 3. lo stesso pasto in altri giorni del piano
  const names = ["", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
  const sig = (items) => items.map((i) => findFood(i.food)?.key ?? i.food).sort().join("|");
  const mine = sig(base);
  for (const d of plan?.days ?? []) {
    if (d.weekday === weekday) continue;
    const m = d.meals.find((x) => x.slot === meal.slot);
    if (!m?.items.length || sig(m.items) === mine) continue;
    const items = m.items.map((i) => ({ food: i.food, qty: i.qty, unit: i.unit }));
    const dish = dishesFor({ ...m, items }, { month })[0] ?? fallbackDish({ items });
    add({ ...dish, items, why: `Dal tuo piano: lo stesso pasto di ${names[d.weekday]}.`, kind: "piano" });
  }
  return out.map((v) => ({ ...v, source_title: "", source_url: "" }));
}

// ---------------------------------------------------------------- menu della settimana senza AI
export function localWeek(plan, dates, { month } = {}) {
  const wdOf = (iso) => { const [y, m, d] = iso.split("-").map(Number); return ((new Date(y, m - 1, d).getDay() + 6) % 7) + 1; };
  const counter = {};
  return {
    source: "local",
    days: dates.map((date) => {
      const mo = month ?? Number(date.slice(5, 7));
      const day = plan.days?.find((x) => x.weekday === wdOf(date));
      return {
        date,
        meals: (day?.meals ?? []).map((m) => {
          const items = m.items.map((i) => ({ food: i.food, qty: i.qty, unit: i.unit }));
          const opts = dishesFor({ ...m, items }, { month: mo });
          // varietà: per lo stesso tipo di pasto si alternano le preparazioni nei giorni
          const k = `${m.slot}|${opts.map((o) => o.tpl).join(",")}`;
          const i = counter[k] = (counter[k] ?? -1) + 1;
          const dish = opts.length ? opts[i % opts.length] : fallbackDish({ items });
          const alts = m.items.filter((x) => x.alternatives?.length).map((x) => `${clean(x.food)} sostituibile con ${x.alternatives.map((a) => `${a.food}${a.qty != null ? ` ${fmt(a.qty)} ${a.unit}` : ""}`).join(" o ")}`);
          return { slot: m.slot, title: dish.title, items, recipe: dish.recipe, prep_min: dish.prep_min,
            tips: [m.note, ...tipsFor(m, mo), ...alts].filter(Boolean).join(". ") };
        }),
      };
    }),
  };
}

// ---------------------------------------------------------------- spesa per reparto senza AI
const SECTION_ORDER = ["Frutta e verdura", "Pane e prodotti da forno", "Pasta, riso e cereali", "Colazione", "Carne", "Pesce", "Latticini e uova",
  "Bevande vegetali e latte", "Legumi e scatolame", "Frutta secca e semi", "Olio e condimenti", "Altro"];
export function organizeLocal(items0, { month = new Date().getMonth() + 1 } = {}) {
  const merged = new Map();
  for (const it of items0) {
    const f = findFood(it.food);
    const k = f ? `${f.key}|${it.unit}` : `${it.food}|${it.unit}`;
    const cur = merged.get(k);
    if (!cur) { merged.set(k, { ...it, food: f?.generic ? cap(f.key) : it.food }); continue; }
    cur.qty = cur.qty == null || it.qty == null ? (cur.qty ?? it.qty) : cur.qty + it.qty;
    cur.uses = (cur.uses ?? 1) + (it.uses ?? 1);
  }
  const items = [...merged.values()];
  const sections = new Map();
  const tips = [];
  for (const it of items) {
    const f = findFood(it.food);
    if (f?.group === "acqua") continue;
    const sec = f?.section ?? "Altro";
    const need = it.qty == null ? "q.b." : it.unit === "g" && it.qty >= 1000 ? `${fmt(it.qty / 1000)} kg` : it.unit === "ml" && it.qty >= 1000 ? `${fmt(it.qty / 1000)} l` : `${fmt(it.qty)} ${it.unit}`;
    let buy = "", note = "";
    const g = it.qty != null && (it.unit === "g" || it.unit === "ml") ? it.qty : it.qty != null && it.unit === "pz" && f?.piece ? it.qty * f.piece : null;
    if (f?.key === "uova" && g != null) buy = `${Math.ceil(g / 60)} uova (circa 60 g l'una)`;
    else if (f?.key === "polenta" && g != null) buy = `circa ${Math.round(g / 4.5 / 5) * 5} g di farina di mais (polenta cotta)`;
    else if (f?.pack && g != null) { const n = Math.max(1, Math.ceil(g / f.pack[0] - 0.05)); buy = / da /.test(f.pack[1]) ? `${n} × ${f.pack[1]}` : `${n} × ${f.pack[1]} da ${fmt(f.pack[0])} g`; }
    else if (f?.piece && g != null) buy = `circa ${Math.max(1, Math.round(g / f.piece))} ${f.key}`;
    if (f?.generic) {
      const s = f.group === "guscio" ? ["noci", "mandorle", "nocciole"] : seasonal(f.group, month, 4).map((x) => x.key);
      if (s.length) note = `${f.group === "guscio" ? "a scelta tra" : "di stagione:"} ${s.join(", ")}`;
    } else if (f?.season && f.season.length < 12 && !inSeason(f, month)) note = "fuori stagione: valuta il surgelato o un'alternativa";
    if (f && ["pesce_bianco", "pesce_azzurro", "molluschi", "carne_bianca", "carne_rossa"].includes(f.group)) note = note || "fresco: acquista per i primi giorni, oppure surgelato";
    if (!sections.has(sec)) sections.set(sec, []);
    sections.get(sec).push({ name: it.food, need, buy, price_eur: null, qty: it.qty, unit: it.unit, note: [note, it.note, it.uses > 1 ? `in ${it.uses} pasti` : ""].filter(Boolean).join(" · ") });
  }
  if (items.some((i) => findFood(i.food)?.group === "verdura")) tips.push("Verdure: compra quelle più delicate (insalata, zucchine) per i primi giorni e quelle che si conservano (carote, cavoli, zucca) per fine settimana.");
  if (items.some((i) => ["pesce_bianco", "pesce_azzurro"].includes(findFood(i.food)?.group))) tips.push("Pesce fresco: da consumare entro 1–2 giorni; per il resto della settimana usa il surgelato.");
  tips.push("Controlla in dispensa sale, spezie, erbe aromatiche, limone e aceto (non sono nella lista).");
  return {
    sections: [...sections].sort((a, b) => SECTION_ORDER.indexOf(a[0]) - SECTION_ORDER.indexOf(b[0])).map(([name, its]) => ({ name, items: its.sort((a, b) => a.name.localeCompare(b.name, "it")) })),
    total: null, tips, sources: [],
  };
}

// ---------------------------------------------------------------- dispensa
// pantry: { chiave: { food, qty, unit } }; qty null = "sempre in casa" (copre qualsiasi quantità)
export const displayName = (food) => { const f = findFood(food); return f?.generic ? cap(f.key) : food; };
export const pantryKey = (food) => findFood(food)?.key ?? clean(food).toLowerCase();
export function applyPantry(items, pantry = {}) {
  const left = [], covered = [];
  const avail = Object.fromEntries(Object.entries(pantry).map(([k, v]) => [k, { ...v }]));
  for (const it of items) {
    const p = avail[pantryKey(it.food)];
    if (!p) { left.push(it); continue; }
    if (p.qty == null || it.qty == null) { covered.push({ ...it, from: "dispensa" }); continue; }
    const same = (p.unit || "g") === (it.unit || "g");
    if (!same) { left.push(it); continue; }
    const use = Math.min(p.qty, it.qty);
    p.qty -= use;
    if (use > 0) covered.push({ ...it, qty: use });
    if (it.qty - use > 0.01) left.push({ ...it, qty: Math.round((it.qty - use) * 10) / 10, note: `${it.note ? `${it.note} · ` : ""}${fmt(use)} ${it.unit} già in dispensa` });
  }
  return { items: left, covered };
}

// ---------------------------------------------------------------- cucina anticipata
// Due sessioni: domenica per lunedì–mercoledì, mercoledì sera per giovedì–domenica.
const DAYN = ["lun", "mar", "mer", "gio", "ven", "sab", "dom"];
export function prepPlan(week, { people = 1 } = {}) {
  if (!week?.days?.length) return [];
  const sessions = [
    { when: "Domenica", span: [0, 1, 2], label: "per lunedì, martedì e mercoledì" },
    { when: "Mercoledì sera", span: [3, 4, 5, 6], label: "per giovedì, venerdì, sabato e domenica" },
  ];
  const out = [];
  for (const s of sessions) {
    const grains = new Map(), veg = new Map(), nuts = new Map(), fresh = [], dry = new Map();
    for (const di of s.span) {
      const day = week.days[di];
      if (!day) continue;
      for (const m of day.meals) for (const it of m.items ?? []) {
        const f = findFood(it.food), g = grams(it, f);
        if (!f || g == null) continue;
        const q = g * people;
        const add = (map, key) => { const cur = map.get(key) ?? { name: lc(clean(it.food)), tot: 0, by: [] }; cur.tot += q; cur.by.push(`${DAYN[di]} ${fmt(q)} g`); map.set(key, cur); };
        if (f.group === "cereale" && ["riso", "chicchi", "couscous"].includes(f.role)) add(grains, f.key);
        else if (f.key === "legumi secchi") add(dry, f.key);
        else if (f.group === "verdura" && !/crud|prima d|insalat/i.test(`${it.food} ${it.note ?? ""}`) && !/^pre_/.test(m.slot)) add(veg, "verdura");
        else if (f.group === "guscio" && f.role === "guscio") { const k = `${fmt(q)}`; nuts.set(k, (nuts.get(k) ?? 0) + 1); }
        else if (["pesce_bianco", "pesce_azzurro", "molluschi", "carne_bianca", "carne_rossa"].includes(f.group) && di >= s.span[0] + 1) fresh.push(`${DAYN[di]}: ${lc(clean(it.food))} ${fmt(q)} g`);
      }
    }
    const tasks = [];
    for (const g of grains.values()) tasks.push(`Cuoci ${fmt(g.tot)} g (a crudo) di ${g.name} in una volta sola (${g.by.join(", ")}); dividi in porzioni e conserva in frigo in contenitori chiusi, massimo 3 giorni.`);
    for (const g of dry.values()) tasks.push(`La sera prima metti in ammollo ${fmt(g.tot)} g di ${g.name}, poi cuocili e porzionali (${g.by.join(", ")}).`);
    for (const g of veg.values()) tasks.push(`Cuoci ${fmt(g.tot)} g di verdure (al forno, al vapore o grigliate) per i pasti ${g.by.map((b) => b.split(" ")[0]).filter((x, i, a) => a.indexOf(x) === i).join(", ")}; in frigo si conservano 3–4 giorni.`);
    if (nuts.size) tasks.push(`Prepara i sacchetti di frutta a guscio già pesati: ${[...nuts].map(([g, n]) => `${n} × ${g} g`).join(", ")}.`);
    if (fresh.length) tasks.push(`Pesce e carne freschi dei giorni successivi: porziona e congela (${fresh.join("; ")}); scongela in frigo la sera prima.`);
    if (tasks.length) out.push({ when: s.when, label: s.label, tasks });
  }
  const hasPasta = week.days.some((d) => d.meals.some((m) => m.items?.some((i) => findFood(i.food)?.role === "pasta")));
  if (hasPasta && out.length) out.at(-1).tasks.push("La pasta è migliore appena cotta: non serve prepararla in anticipo.");
  return out;
}
