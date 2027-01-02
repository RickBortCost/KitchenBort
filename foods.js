// Banca dati locale degli alimenti (senza AI): gruppo di sostituzione, reparto, valori indicativi per 100 g
// (kcal, proteine, carboidrati, grassi; arrotondati da tabelle di composizione italiane), stagionalità (mesi)
// e confezioni tipiche. Serve a riconoscere gli alimenti del piano, proporre sostituzioni equivalenti,
// costruire piatti dal ricettario e organizzare la spesa.

// gruppo → [nome, criterio di equivalenza, arrotondamento in g]
// criterio: "c" carboidrati, "p" proteine, "k" calorie, "g" stessi grammi, null = non sostituibile
export const GROUPS = {
  cereale: ["Cereali e pasta", "c", 5],
  amido: ["Patate e polenta", "c", 10],
  pane: ["Pane", "c", 5],
  colazione: ["Cereali da colazione e sostituti del pane", "c", 5],
  legumi: ["Legumi", "p", 10],
  pesce_bianco: ["Pesce bianco", "p", 10],
  pesce_azzurro: ["Pesce azzurro e grasso", "p", 10],
  pesce_scatola: ["Pesce in scatola", "p", 10],
  molluschi: ["Molluschi e crostacei", "p", 10],
  carne_bianca: ["Carne bianca", "p", 10],
  carne_rossa: ["Carne rossa", "p", 10],
  salumi: ["Affettati magri", "p", 10],
  uova: ["Uova", null, 0],
  formaggio: ["Formaggi", "p", 10],
  latte: ["Latte e bevande vegetali", "k", 10],
  yogurt: ["Yogurt", "k", 10],
  frutta: ["Frutta fresca", "c", 10],
  frutta_trasf: ["Purea e composte di frutta", "c", 10],
  guscio: ["Frutta a guscio e semi", "k", 5],
  verdura: ["Verdura", "g", 10],
  olio: ["Olio", null, 0],
  sugo: ["Sughi e condimenti di verdure", "g", 10],
  acqua: ["Acqua", null, 0],
};

const ALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const M = (...r) => { const out = []; for (const x of r) if (Array.isArray(x)) { for (let m = x[0]; m !== x[1] % 12 + 1; m = m % 12 + 1) out.push(m); } else out.push(x); return out; };

// [chiave, alias (il più lungo vince), gruppo, reparto, kcal, P, C, G, extra]
// extra: { season: mesi, raw: buona cruda, piece: g per pezzo, pack: [g confezione, nome confezione], role }
const R = (key, aliases, group, section, kcal, p, c, f, extra = {}) => ({ key, aliases, group, section, kcal, p, c, f, ...extra });
const PASTA = "Pasta, riso e cereali", FV = "Frutta e verdura", PANE = "Pane e prodotti da forno", SCAT = "Legumi e scatolame",
  CARNE = "Carne", PESCE = "Pesce", LATT = "Latticini e uova", BEV = "Bevande vegetali e latte", SECCA = "Frutta secca e semi",
  COND = "Olio e condimenti", COLAZ = "Colazione", ALTRO = "Altro";

export const FOODS = [
  // cereali (peso a crudo)
  R("pasta", ["pasta di semola", "pasta", "spaghetti", "penne", "fusilli", "maccheroni", "rigatoni"], "cereale", PASTA, 353, 12, 72, 1.4, { pack: [500, "pacco"], role: "pasta" }),
  R("pasta integrale", ["pasta integrale", "spaghetti integrali", "penne integrali"], "cereale", PASTA, 340, 13, 66, 2.5, { pack: [500, "pacco"], role: "pasta" }),
  R("pasta di riso", ["pasta di riso"], "cereale", PASTA, 355, 7, 80, 1, { pack: [500, "pacco"], role: "pasta" }),
  R("pasta di farro", ["pasta di farro"], "cereale", PASTA, 340, 14, 68, 2.5, { pack: [500, "pacco"], role: "pasta" }),
  R("pasta di legumi", ["pasta di legumi", "pasta di lenticchie", "pasta di ceci"], "cereale", PASTA, 340, 24, 50, 2.5, { pack: [250, "pacco"], role: "pasta" }),
  R("riso", ["riso", "riso parboiled", "riso carnaroli", "riso arborio"], "cereale", PASTA, 332, 6.7, 80, 0.4, { pack: [1000, "pacco"], role: "riso" }),
  R("riso integrale", ["riso integrale"], "cereale", PASTA, 337, 7.5, 77, 1.9, { pack: [1000, "pacco"], role: "riso" }),
  R("riso basmati", ["riso basmati", "basmati", "riso venere", "riso nero"], "cereale", PASTA, 345, 7.5, 78, 0.6, { pack: [1000, "pacco"], role: "riso" }),
  R("farro", ["farro"], "cereale", PASTA, 335, 15, 67, 2.5, { pack: [500, "pacco"], role: "chicchi" }),
  R("orzo", ["orzo perlato", "orzo"], "cereale", PASTA, 319, 10, 70, 1.4, { pack: [500, "pacco"], role: "chicchi" }),
  R("cous cous", ["cous cous", "couscous", "cuscus"], "cereale", PASTA, 360, 12.8, 72, 0.6, { pack: [500, "pacco"], role: "couscous" }),
  R("quinoa", ["quinoa"], "cereale", PASTA, 368, 14, 64, 6, { pack: [400, "pacco"], role: "chicchi" }),
  R("grano saraceno", ["grano saraceno"], "cereale", PASTA, 343, 13, 71, 3.4, { pack: [500, "pacco"], role: "chicchi" }),
  R("bulgur", ["bulgur"], "cereale", PASTA, 342, 12, 76, 1.3, { pack: [500, "pacco"], role: "couscous" }),
  R("gnocchi", ["gnocchi di patate", "gnocchi"], "amido", PASTA, 180, 4, 38, 0.5, { pack: [500, "confezione"], role: "gnocchi" }),
  R("patate", ["patate", "patata"], "amido", FV, 85, 2.1, 18, 0.1, { season: ALL, pack: [1000, "sacchetto"], role: "patate" }),
  R("patate dolci", ["patate dolci", "patata dolce", "patata americana"], "amido", FV, 86, 1.6, 20, 0.1, { season: M([9, 2]), role: "patate" }),
  R("polenta", ["polenta di mais", "polenta"], "amido", PASTA, 85, 2, 18, 0.5, { role: "polenta" }),
  R("pane", ["pane comune", "pane bianco", "pane di semola", "pane", "rosetta", "baguette"], "pane", PANE, 275, 8.6, 56, 0.4, { role: "pane" }),
  R("pane integrale", ["pane integrale", "pane di segale", "pane ai cereali"], "pane", PANE, 243, 7.5, 48, 1.3, { role: "pane" }),
  R("piadina", ["piadina", "tortilla", "pane arabo"], "pane", PANE, 300, 8, 50, 7, { role: "pane" }),
  // colazione e sostituti del pane
  R("gallette", ["gallette di riso", "gallette di mais", "gallette"], "colazione", COLAZ, 380, 8, 81, 2.5, { pack: [130, "confezione"], role: "gallette" }),
  R("fette biscottate", ["fette biscottate integrali", "fette biscottate"], "colazione", COLAZ, 395, 11, 70, 6, { pack: [300, "confezione"], role: "fette" }),
  R("cracker", ["cracker integrali", "crackers", "cracker"], "colazione", PANE, 428, 9.4, 70, 10, { pack: [250, "confezione"], role: "fette" }),
  R("cornflakes", ["fiocchi di mais", "corn flakes", "cornflakes"], "colazione", COLAZ, 361, 7, 87, 0.7, { pack: [375, "scatola"], role: "fiocchi" }),
  R("fiocchi d'avena", ["fiocchi d'avena", "fiocchi di avena", "avena"], "colazione", COLAZ, 372, 13, 63, 7, { pack: [500, "confezione"], role: "avena" }),
  R("muesli", ["muesli", "granola"], "colazione", COLAZ, 365, 9.7, 66, 6, { pack: [375, "confezione"], role: "fiocchi" }),
  R("biscotti secchi", ["biscotti secchi", "biscotti integrali", "biscotti"], "colazione", COLAZ, 416, 6.6, 75, 8, { pack: [350, "confezione"], role: "fette" }),
  // legumi
  R("legumi in scatola", ["legumi in scatola", "legumi lessati", "legumi"], "legumi", SCAT, 95, 6.8, 14, 1, { generic: true, pack: [240, "lattina (sgocciolato)"], role: "legumi" }),
  R("piselli", ["piselli in scatola", "piselli surgelati", "pisellini", "piselli"], "legumi", SCAT, 68, 5, 10.5, 0.4, { pack: [240, "lattina (sgocciolato)"], role: "legumi" }),
  R("fagioli", ["fagioli in scatola", "fagioli borlotti", "fagioli cannellini", "cannellini", "borlotti", "fagioli"], "legumi", SCAT, 91, 6.7, 14, 0.5, { pack: [240, "lattina (sgocciolato)"], role: "legumi" }),
  R("ceci", ["ceci in scatola", "ceci"], "legumi", SCAT, 115, 7, 16, 2.5, { pack: [240, "lattina (sgocciolato)"], role: "legumi" }),
  R("lenticchie", ["lenticchie in scatola", "lenticchie"], "legumi", SCAT, 95, 7, 15, 0.5, { pack: [240, "lattina (sgocciolato)"], role: "legumi" }),
  R("edamame", ["edamame", "fagioli di soia"], "legumi", SCAT, 121, 11.9, 8.9, 5.2, { role: "legumi" }),
  R("legumi secchi", ["legumi secchi", "fagioli secchi", "ceci secchi", "lenticchie secche", "piselli secchi"], "legumi", SCAT, 300, 21, 48, 2.5, { pack: [500, "pacco"], role: "legumi" }),
  R("tofu", ["tofu"], "legumi", LATT, 145, 15, 2, 8.5, { pack: [200, "confezione"], role: "tofu" }),
  // pesce
  R("pesce bianco", ["pesce bianco"], "pesce_bianco", PESCE, 80, 17, 0, 1, { generic: true, role: "pesce" }),
  R("merluzzo", ["merluzzo", "baccalà ammollato", "nasello", "filetti di merluzzo"], "pesce_bianco", PESCE, 71, 17, 0, 0.3, { role: "pesce" }),
  R("orata", ["orata"], "pesce_bianco", PESCE, 121, 20.7, 0, 3.8, { role: "pesce" }),
  R("branzino", ["branzino", "spigola"], "pesce_bianco", PESCE, 82, 16.5, 0, 1.5, { role: "pesce" }),
  R("sogliola", ["sogliola", "platessa", "passera"], "pesce_bianco", PESCE, 83, 16.9, 0.8, 1.4, { role: "pesce" }),
  R("pesce azzurro", ["pesce azzurro"], "pesce_azzurro", PESCE, 140, 19, 0, 7, { generic: true, role: "pesce" }),
  R("sgombro", ["sgombro fresco", "sgombro", "maccarello"], "pesce_azzurro", PESCE, 170, 17, 0.5, 11, { role: "pesce" }),
  R("alici", ["alici", "acciughe fresche", "sarde", "sardine"], "pesce_azzurro", PESCE, 110, 17, 1.5, 4, { role: "pesce" }),
  R("salmone", ["salmone fresco", "salmone"], "pesce_azzurro", PESCE, 185, 18.4, 1, 12, { role: "pesce" }),
  R("tonno fresco", ["tonno fresco"], "pesce_azzurro", PESCE, 159, 21.5, 0.1, 8.1, { role: "pesce" }),
  R("tonno sott'olio", ["tonno sott'olio", "tonno sottolio", "tonno all'olio", "tonno"], "pesce_scatola", SCAT, 192, 25, 0, 10, { pack: [52, "scatoletta (sgocciolato)"], role: "pesce_scatola" }),
  R("tonno al naturale", ["tonno al naturale"], "pesce_scatola", SCAT, 103, 25, 0, 0.3, { pack: [52, "scatoletta (sgocciolato)"], role: "pesce_scatola" }),
  R("sgombro in scatola", ["sgombro in scatola", "maccarello in scatola", "filetti di sgombro"], "pesce_scatola", SCAT, 190, 22, 0, 11, { pack: [90, "scatoletta (sgocciolato)"], role: "pesce_scatola" }),
  R("salmone in scatola", ["salmone in scatola", "salmone al naturale"], "pesce_scatola", SCAT, 150, 20, 0, 7.5, { pack: [100, "scatoletta"], role: "pesce_scatola" }),
  R("salmone affumicato", ["salmone affumicato"], "pesce_scatola", PESCE, 147, 25.4, 0, 4.5, { pack: [100, "confezione"], role: "pesce_scatola" }),
  R("gamberi", ["gamberi", "gamberetti", "mazzancolle"], "molluschi", PESCE, 71, 13.6, 2.9, 0.6, { role: "pesce" }),
  R("calamari", ["calamari", "seppie", "totani"], "molluschi", PESCE, 68, 12.6, 0.6, 1.7, { role: "pesce" }),
  R("polpo", ["polpo", "polipo"], "molluschi", PESCE, 57, 10.6, 1.4, 1, { role: "pesce" }),
  R("cozze", ["cozze", "vongole"], "molluschi", PESCE, 84, 11.7, 3.4, 2.7, { role: "pesce" }),
  // carne
  R("pollo", ["petto di pollo", "fesa di pollo", "pollo"], "carne_bianca", CARNE, 100, 23.3, 0, 0.8, { role: "carne" }),
  R("tacchino", ["petto di tacchino", "fesa di tacchino", "tacchino"], "carne_bianca", CARNE, 107, 24, 0, 1.2, { role: "carne" }),
  R("coniglio", ["coniglio"], "carne_bianca", CARNE, 118, 22, 0, 3.5, { role: "carne" }),
  R("manzo magro", ["manzo magro", "carne rossa", "fesa di manzo", "manzo", "bovino adulto", "tagliata"], "carne_rossa", CARNE, 120, 21.8, 0, 3.5, { role: "carne" }),
  R("vitello", ["vitello", "fesa di vitello"], "carne_rossa", CARNE, 92, 20.7, 0, 1, { role: "carne" }),
  R("lonza di maiale", ["lonza di maiale", "lonza", "maiale magro", "filetto di maiale"], "carne_rossa", CARNE, 146, 21.3, 0, 6.6, { role: "carne" }),
  R("macinato magro", ["macinato magro", "carne macinata", "macinato"], "carne_rossa", CARNE, 140, 20, 0, 6.5, { role: "carne" }),
  R("bresaola", ["bresaola"], "salumi", CARNE, 151, 32, 0, 2.6, { pack: [80, "confezione"], role: "affettato" }),
  R("prosciutto crudo", ["prosciutto crudo sgrassato", "prosciutto crudo", "speck"], "salumi", CARNE, 160, 27, 0, 5.5, { pack: [80, "confezione"], role: "affettato" }),
  R("prosciutto cotto", ["prosciutto cotto"], "salumi", CARNE, 132, 19.8, 1, 5.5, { pack: [100, "confezione"], role: "affettato" }),
  R("fesa di tacchino affettata", ["fesa di tacchino affettata", "affettato di tacchino"], "salumi", CARNE, 100, 21, 1, 1.5, { pack: [100, "confezione"], role: "affettato" }),
  // uova e latticini
  R("uova", ["uova", "uovo", "uova intere"], "uova", LATT, 128, 12.4, 0, 8.7, { piece: 60, pack: [6, "confezione da 6"], role: "uova" }),
  R("albumi", ["albumi", "albume"], "uova", LATT, 43, 10.7, 0, 0, { pack: [250, "brick"], role: "uova" }),
  R("fiocchi di latte", ["fiocchi di latte", "cottage cheese"], "formaggio", LATT, 98, 11, 3.4, 4.3, { pack: [150, "vasetto"], role: "formaggio" }),
  R("ricotta", ["ricotta vaccina", "ricotta light", "ricotta"], "formaggio", LATT, 146, 8.8, 3.5, 10.9, { pack: [250, "vaschetta"], role: "formaggio" }),
  R("mozzarella", ["mozzarella light", "mozzarella", "fiordilatte"], "formaggio", LATT, 253, 18.7, 0.7, 19.5, { pack: [125, "confezione"], role: "formaggio" }),
  R("feta", ["feta"], "formaggio", LATT, 250, 15.6, 1.5, 21, { pack: [200, "confezione"], role: "formaggio" }),
  R("parmigiano", ["parmigiano reggiano", "grana padano", "parmigiano", "grana"], "formaggio", LATT, 387, 33, 0, 28, { pack: [200, "pezzo"], role: "formaggio" }),
  R("yogurt greco", ["yogurt greco 0%", "yogurt greco magro", "yogurt greco", "skyr"], "yogurt", LATT, 57, 10, 4, 0.2, { pack: [150, "vasetto"], role: "yogurt" }),
  R("yogurt", ["yogurt bianco", "yogurt magro", "yogurt intero", "yogurt naturale", "yogurt"], "yogurt", LATT, 66, 3.8, 4.3, 3.9, { pack: [125, "vasetto"], role: "yogurt" }),
  R("kefir", ["kefir"], "yogurt", LATT, 60, 3.4, 4.5, 3, { pack: [500, "bottiglia"], role: "yogurt" }),
  R("latte", ["latte parzialmente scremato", "latte scremato", "latte intero", "latte"], "latte", BEV, 46, 3.5, 5, 1.5, { pack: [1000, "brick da 1 l"], role: "latte" }),
  R("bevanda vegetale", ["bevanda vegetale", "latte vegetale"], "latte", BEV, 40, 2.5, 4, 1.5, { generic: true, pack: [1000, "brick da 1 l"], role: "latte" }),
  R("bevanda di soia", ["bevanda di soia", "latte di soia"], "latte", BEV, 38, 3.3, 1.5, 2, { pack: [1000, "brick da 1 l"], role: "latte" }),
  R("bevanda di avena", ["bevanda di avena", "latte di avena"], "latte", BEV, 45, 0.7, 7.5, 1.4, { pack: [1000, "brick da 1 l"], role: "latte" }),
  R("bevanda di mandorla", ["bevanda di mandorla", "latte di mandorla"], "latte", BEV, 24, 0.5, 3, 1.1, { pack: [1000, "brick da 1 l"], role: "latte" }),
  R("bevanda di riso", ["bevanda di riso", "latte di riso"], "latte", BEV, 50, 0.3, 10, 1, { pack: [1000, "brick da 1 l"], role: "latte" }),
  // frutta
  R("frutta fresca", ["frutto fresco", "frutta fresca", "frutta di stagione", "frutto di stagione", "frutta", "frutto"], "frutta", FV, 50, 0.6, 12, 0.2, { generic: true, role: "frutta" }),
  R("mela", ["mela", "mele"], "frutta", FV, 50, 0.3, 13, 0.1, { season: [1, 2, 3, 4, 8, 9, 10, 11, 12], piece: 180, role: "frutta" }),
  R("pera", ["pera", "pere"], "frutta", FV, 45, 0.3, 11, 0.1, { season: [1, 2, 8, 9, 10, 11, 12], piece: 170, role: "frutta" }),
  R("arancia", ["arancia", "arance"], "frutta", FV, 40, 0.8, 9, 0.2, { season: [1, 2, 3, 4, 12], piece: 200, role: "frutta" }),
  R("mandarini", ["mandarini", "mandarino", "clementine", "clementina"], "frutta", FV, 53, 0.9, 13, 0.3, { season: [1, 2, 11, 12], piece: 80, role: "frutta" }),
  R("kiwi", ["kiwi"], "frutta", FV, 50, 1.1, 11, 0.5, { season: [1, 2, 3, 4, 11, 12], piece: 80, role: "frutta" }),
  R("banana", ["banana", "banane"], "frutta", FV, 70, 1.2, 16, 0.3, { season: ALL, piece: 120, role: "frutta" }),
  R("fragole", ["fragole"], "frutta", FV, 30, 0.9, 6, 0.4, { season: [4, 5, 6], role: "frutta" }),
  R("ciliegie", ["ciliegie"], "frutta", FV, 38, 0.8, 9, 0.1, { season: [5, 6], role: "frutta" }),
  R("albicocche", ["albicocche", "albicocca"], "frutta", FV, 28, 0.4, 6.8, 0.1, { season: [6, 7], piece: 40, role: "frutta" }),
  R("pesca", ["pesca", "pesche", "nettarine", "nettarina"], "frutta", FV, 30, 0.8, 6.1, 0.1, { season: [6, 7, 8, 9], piece: 150, role: "frutta" }),
  R("prugne", ["prugne", "susine"], "frutta", FV, 42, 0.5, 10.5, 0.1, { season: [7, 8, 9], piece: 50, role: "frutta" }),
  R("melone", ["melone"], "frutta", FV, 33, 0.8, 7.4, 0.2, { season: [6, 7, 8], role: "frutta" }),
  R("anguria", ["anguria", "cocomero"], "frutta", FV, 30, 0.6, 7, 0.2, { season: [6, 7, 8], role: "frutta" }),
  R("uva", ["uva"], "frutta", FV, 61, 0.5, 15.6, 0.1, { season: [8, 9, 10], role: "frutta" }),
  R("fichi", ["fichi", "fico"], "frutta", FV, 47, 0.9, 11, 0.2, { season: [8, 9], role: "frutta" }),
  R("cachi", ["cachi", "kaki"], "frutta", FV, 65, 0.6, 16, 0.3, { season: [10, 11, 12], piece: 200, role: "frutta" }),
  R("melograno", ["melograno"], "frutta", FV, 63, 0.5, 15.9, 0.2, { season: [10, 11, 12], role: "frutta" }),
  R("ananas", ["ananas"], "frutta", FV, 40, 0.5, 10, 0, { season: ALL, role: "frutta" }),
  R("frutti di bosco", ["frutti di bosco", "mirtilli", "lamponi", "more"], "frutta", FV, 40, 1, 8, 0.4, { season: [6, 7, 8, 9], role: "frutta" }),
  R("purea di frutta", ["purea di frutta", "purea", "composta di frutta", "composta", "frutta frullata", "polpa di frutta"], "frutta_trasf", COLAZ, 60, 0.4, 14, 0.2, { pack: [100, "vasetto/pouch"], role: "purea" }),
  R("marmellata", ["marmellata senza zuccheri aggiunti", "confettura", "marmellata", "miele"], "frutta_trasf", COLAZ, 160, 0.5, 38, 0.1, { pack: [330, "vasetto"], role: "purea" }),
  R("frutta essiccata", ["frutta essiccata", "datteri", "albicocche secche", "uvetta", "prugne secche"], "frutta_trasf", SECCA, 280, 2.5, 66, 0.5, { pack: [200, "confezione"], role: "purea" }),
  // frutta a guscio e semi
  R("frutta a guscio", ["frutta a guscio", "frutta secca", "frutta secca a guscio"], "guscio", SECCA, 600, 18, 8, 53, { generic: true, pack: [200, "confezione"], role: "guscio" }),
  R("noci", ["noci", "gherigli di noce"], "guscio", SECCA, 689, 14.3, 5.1, 68, { pack: [200, "confezione"], role: "guscio" }),
  R("mandorle", ["mandorle"], "guscio", SECCA, 603, 22, 4.6, 55.3, { pack: [200, "confezione"], role: "guscio" }),
  R("nocciole", ["nocciole"], "guscio", SECCA, 655, 13.8, 6.1, 64, { pack: [200, "confezione"], role: "guscio" }),
  R("pistacchi", ["pistacchi"], "guscio", SECCA, 608, 18, 8.1, 56, { pack: [200, "confezione"], role: "guscio" }),
  R("anacardi", ["anacardi"], "guscio", SECCA, 604, 15, 30, 46, { pack: [200, "confezione"], role: "guscio" }),
  R("arachidi", ["arachidi tostate", "arachidi"], "guscio", SECCA, 598, 29, 8.5, 50, { pack: [200, "confezione"], role: "guscio" }),
  R("burro di arachidi", ["burro di arachidi", "crema di arachidi"], "guscio", SECCA, 588, 25, 20, 50, { pack: [350, "vasetto"], role: "crema" }),
  R("crema di mandorle", ["crema di mandorle", "burro di mandorle", "crema di nocciole 100%"], "guscio", SECCA, 615, 21, 6, 56, { pack: [200, "vasetto"], role: "crema" }),
  R("semi", ["semi di zucca", "semi di girasole", "semi di chia", "semi di lino", "semi misti", "semi"], "guscio", SECCA, 540, 25, 10, 43, { pack: [200, "confezione"], role: "guscio" }),
  // verdura
  R("verdura", ["verdura cotta", "verdura cruda", "verdure miste", "verdura mista", "verdure", "verdura", "ortaggi", "contorno di verdure", "insalata mista"], "verdura", FV, 25, 2, 3, 0.3, { generic: true, role: "verdura" }),
  R("zucchine", ["zucchine", "zucchina"], "verdura", FV, 14, 1.3, 1.4, 0.1, { season: [5, 6, 7, 8, 9], raw: true, role: "verdura" }),
  R("melanzane", ["melanzane", "melanzana"], "verdura", FV, 18, 1.1, 2.6, 0.1, { season: [6, 7, 8, 9], role: "verdura" }),
  R("peperoni", ["peperoni", "peperone"], "verdura", FV, 22, 0.9, 4.2, 0.3, { season: [6, 7, 8, 9], raw: true, role: "verdura" }),
  R("pomodori", ["pomodorini", "pomodori", "pomodoro"], "verdura", FV, 19, 1, 3.5, 0.2, { season: [6, 7, 8, 9], raw: true, role: "verdura" }),
  R("cetrioli", ["cetrioli", "cetriolo"], "verdura", FV, 14, 0.7, 1.8, 0.5, { season: [6, 7, 8], raw: true, role: "verdura" }),
  R("insalata", ["lattuga", "insalata verde", "insalata", "rucola", "valeriana", "songino", "misticanza", "lattughino"], "verdura", FV, 15, 1.5, 2, 0.3, { season: ALL, raw: true, role: "verdura" }),
  R("spinaci", ["spinaci"], "verdura", FV, 31, 3.4, 2.9, 0.7, { season: [1, 2, 3, 4, 10, 11, 12], raw: true, role: "verdura" }),
  R("bietole", ["bietole", "bieta", "coste"], "verdura", FV, 17, 1.3, 2.8, 0.1, { season: ALL, role: "verdura" }),
  R("broccoli", ["broccoli", "broccolo", "cime di rapa"], "verdura", FV, 27, 3, 3.1, 0.4, { season: [1, 2, 3, 10, 11, 12], role: "verdura" }),
  R("cavolfiore", ["cavolfiore", "cavolo romanesco"], "verdura", FV, 25, 3.2, 2.7, 0.2, { season: [1, 2, 3, 10, 11, 12], role: "verdura" }),
  R("cavolo", ["cavolo nero", "cavolo cappuccio", "verza", "cavolini di bruxelles", "cavolo"], "verdura", FV, 25, 2.5, 3, 0.3, { season: [1, 2, 3, 10, 11, 12], role: "verdura" }),
  R("carciofi", ["carciofi", "carciofo"], "verdura", FV, 22, 2.7, 2.5, 0.2, { season: [1, 2, 3, 4, 11, 12], role: "verdura" }),
  R("finocchi", ["finocchi", "finocchio"], "verdura", FV, 9, 1.2, 1, 0, { season: [1, 2, 3, 4, 10, 11, 12], raw: true, role: "verdura" }),
  R("carote", ["carote", "carota"], "verdura", FV, 35, 1.1, 7.6, 0.2, { season: ALL, raw: true, role: "verdura" }),
  R("fagiolini", ["fagiolini", "cornetti"], "verdura", FV, 18, 2.1, 2.4, 0.1, { season: [6, 7, 8, 9], role: "verdura" }),
  R("asparagi", ["asparagi"], "verdura", FV, 29, 3.6, 3.3, 0.2, { season: [3, 4, 5], role: "verdura" }),
  R("funghi", ["funghi champignon", "champignon", "funghi"], "verdura", FV, 22, 3.1, 0.8, 0.3, { season: [9, 10, 11], role: "verdura" }),
  R("zucca", ["zucca"], "verdura", FV, 18, 1.1, 3.5, 0.1, { season: [9, 10, 11, 12], role: "verdura" }),
  R("radicchio", ["radicchio", "indivia", "scarola", "cicoria", "puntarelle"], "verdura", FV, 13, 1.4, 1.6, 0.1, { season: [1, 2, 3, 10, 11, 12], raw: true, role: "verdura" }),
  R("porri", ["porri", "porro"], "verdura", FV, 29, 2.1, 5.2, 0.1, { season: [1, 2, 3, 10, 11, 12], role: "verdura" }),
  R("sedano", ["sedano", "sedano rapa"], "verdura", FV, 20, 2.3, 2.4, 0.2, { season: ALL, raw: true, role: "verdura" }),
  R("cipolla", ["cipolle", "cipolla", "scalogno"], "verdura", FV, 28, 1, 5.7, 0.1, { season: ALL, role: "verdura" }),
  R("barbabietola", ["barbabietola", "barbabietole", "rape rosse"], "verdura", FV, 23, 1.1, 4, 0, { season: ALL, raw: true, role: "verdura" }),
  // condimenti
  R("olio extravergine", ["olio extravergine di oliva", "olio d'oliva extravergine", "olio extravergine", "olio d'oliva extrav", "olio d'oliva", "olio evo", "olio di oliva", "olio"], "olio", COND, 899, 0, 0, 99.9, { pack: [1000, "bottiglia da 1 l"], role: "olio" }),
  R("sugo di verdure", ["sugo di verdure", "condimento di verdure", "sugo/condimento di verdure", "sugo di pomodoro", "passata di pomodoro", "passata", "polpa di pomodoro", "sugo", "condimento"], "sugo", SCAT, 35, 1.3, 6, 0.3, { pack: [700, "bottiglia di passata"], role: "sugo" }),
  R("pesto", ["pesto"], "olio", COND, 450, 5, 6, 45, { pack: [190, "vasetto"], role: "olio" }),
  R("acqua", ["acqua pre-colazione", "acqua naturale", "acqua"], "acqua", ALTRO, 0, 0, 0, 0, { role: "acqua" }),
];

// ---------------------------------------------------------------- riconoscimento
const norm = (s) => s.toLowerCase().replace(/\(.*?\)/g, " ").replace(/[’`]/g, "'").replace(/[^a-zà-ü0-9%' /-]/g, " ").replace(/\s+/g, " ").trim();
const INDEX = FOODS.flatMap((f) => f.aliases.map((a) => [norm(a), f])).sort((a, b) => b[0].length - a[0].length);
const cache = new Map();
export function findFood(name) {
  const n = ` ${norm(name ?? "")} `;
  if (cache.has(n)) return cache.get(n);
  let hit = null;
  for (const [a, f] of INDEX) if (n.includes(` ${a} `) || n.includes(` ${a}/`) || n.includes(`/${a} `)) { hit = f; break; }
  // testo da OCR con spazi persi o in più ("FruttaA Guscio"): confronto senza spazi, solo per nomi lunghi
  if (!hit) { const ns = n.replace(/\s+/g, ""); for (const [a, f] of INDEX) { const as = a.replace(/\s+/g, ""); if (as.length >= 7 && ns.includes(as)) { hit = f; break; } } }
  cache.set(n, hit);
  return hit;
}
export const byKey = (k) => FOODS.find((f) => f.key === k);

// grammi di un alimento del piano (unità diverse da g/ml convertite quando possibile)
export function grams(item, food = findFood(item.food)) {
  if (item.qty == null) return null;
  const u = (item.unit || "g").toLowerCase();
  if (u === "g" || u === "ml") return item.qty;
  if (u === "pz" && food?.piece) return item.qty * food.piece;
  const spoons = { cucchiaio: 10, cucchiaino: 5, fetta: 30, vasetto: food?.pack?.[0] ?? 125, bicchiere: 200, tazza: 250, tazzina: 50 };
  return spoons[u] != null ? item.qty * spoons[u] : null;
}

// valori nutrizionali indicativi di una quantità
export function nutrients(item) {
  const f = findFood(item.food), g = grams(item, f);
  if (!f || g == null) return null;
  const k = g / 100;
  return { kcal: f.kcal * k, p: f.p * k, c: f.c * k, f: f.f * k };
}

export const inSeason = (food, month = new Date().getMonth() + 1) => !food.season || food.season.includes(month);
export function seasonal(group, month = new Date().getMonth() + 1, n = 4) {
  return FOODS.filter((f) => f.group === group && !f.generic && f.season && f.season.includes(month) && f.season.length < 12).slice(0, n);
}

// categoria di colore per gruppo (pallini nell'interfaccia)
const CAT = { cereale: "carbo", amido: "carbo", pane: "carbo", colazione: "carbo", legumi: "legumi", pesce_bianco: "prot", pesce_azzurro: "prot", pesce_scatola: "prot",
  molluschi: "prot", carne_bianca: "prot", carne_rossa: "prot", salumi: "prot", uova: "prot", formaggio: "prot", latte: "latte", yogurt: "latte",
  frutta: "frutta", frutta_trasf: "frutta", guscio: "grassi", olio: "grassi", verdura: "verdura", sugo: "verdura", acqua: "acqua" };
export const groupCat = (food) => CAT[findFood(food)?.group] ?? null;
