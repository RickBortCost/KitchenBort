// Nozioni quotidiane su alimentazione e salute: solo raccomandazioni consolidate di enti ufficiali,
// ognuna con la fonte. Una al giorno, a rotazione. Non sostituiscono le indicazioni del dietista.
const WHO_DIET = ["OMS – Healthy diet", "https://www.who.int/news-room/fact-sheets/detail/healthy-diet"];
const WHO_SALT = ["OMS – Salt reduction", "https://www.who.int/news-room/fact-sheets/detail/salt-reduction"];
const WHO_SUGAR = ["OMS – Guideline: sugars intake", "https://www.who.int/publications/i/item/9789241549028"];
const WHO_MEAT = ["OMS/IARC – Carni rosse e lavorate", "https://www.who.int/news-room/questions-and-answers/item/cancer-carcinogenicity-of-the-consumption-of-red-meat-and-processed-meat"];
const WHO_ALCOHOL = ["OMS Europa – Alcol", "https://www.who.int/europe/news/item/04-01-2023-no-level-of-alcohol-consumption-is-safe-for-our-health"];
const WHO_SAFE = ["OMS – Cinque chiavi per alimenti più sicuri", "https://www.who.int/publications/i/item/9789241594639"];
const WHO_PA = ["OMS – Attività fisica", "https://www.who.int/news-room/fact-sheets/detail/physical-activity"];
const CREA = ["CREA – Linee guida per una sana alimentazione", "https://www.crea.gov.it/web/alimenti-e-nutrizione/-/linee-guida-per-una-sana-alimentazione-2018"];
const EFSA_DRV = ["EFSA – Valori di riferimento per la dieta", "https://www.efsa.europa.eu/en/topics/topic/dietary-reference-values"];
const EFSA_WATER = ["EFSA – Acqua: valori di riferimento", "https://www.efsa.europa.eu/en/efsajournal/pub/1459"];
const HARVARD_PLATE = ["Harvard T.H. Chan – Healthy Eating Plate", "https://nutritionsource.hsph.harvard.edu/healthy-eating-plate/"];
const HARVARD_GRAINS = ["Harvard T.H. Chan – Whole grains", "https://nutritionsource.hsph.harvard.edu/what-should-you-eat/whole-grains/"];
const WCRF = ["WCRF – Raccomandazioni per la prevenzione del cancro", "https://www.wcrf.org/research-policy/cancer-prevention-recommendations/"];

export const TIPS = [
  { t: "Frutta e verdura: almeno 400 g al giorno", b: "L'OMS raccomanda almeno 400 g di frutta e verdura al giorno (circa 5 porzioni). Patate e altri tuberi amidacei non rientrano nel conteggio.", s: WHO_DIET },
  { t: "Zuccheri liberi sotto il 10%", b: "Gli zuccheri liberi (aggiunti, miele, sciroppi e succhi di frutta) dovrebbero restare sotto il 10% delle calorie; scendere sotto il 5% (circa 25 g al giorno) porta benefici ulteriori.", s: WHO_SUGAR },
  { t: "Meno di 5 g di sale al giorno", b: "Per gli adulti l'OMS indica meno di 5 g di sale al giorno (circa un cucchiaino), preferibilmente iodato. La maggior parte arriva da pane, formaggi, salumi e cibi pronti.", s: WHO_SALT },
  { t: "Erbe e spezie al posto del sale", b: "Insaporire con erbe aromatiche, spezie, limone e aceto aiuta a ridurre il sale senza rinunciare al gusto.", s: WHO_SALT },
  { t: "Grassi: qualità prima che quantità", b: "L'OMS indica di limitare i grassi totali a meno del 30% delle calorie, i saturi a meno del 10% e i trans a meno dell'1%, preferendo grassi insaturi come quelli dell'olio extravergine, del pesce e della frutta a guscio.", s: WHO_DIET },
  { t: "Il piatto sano", b: "Una guida pratica: metà piatto verdura e frutta, un quarto cereali integrali, un quarto proteine sane (pesce, legumi, carne bianca, frutta a guscio), con oli vegetali e acqua.", s: HARVARD_PLATE },
  { t: "Cereali integrali", b: "I cereali integrali conservano crusca e germe: più fibre, vitamine e minerali rispetto a quelli raffinati e un maggiore senso di sazietà.", s: HARVARD_GRAINS },
  { t: "Fibre: circa 25 g al giorno", b: "L'EFSA considera adeguati 25 g di fibra al giorno per gli adulti, utili anche per la regolarità intestinale. Fonti: cereali integrali, legumi, verdura, frutta.", s: EFSA_DRV },
  { t: "Quanta acqua bere", b: "L'EFSA indica un apporto totale di acqua (bevande e cibi) di circa 2 litri al giorno per le donne e 2,5 litri per gli uomini; con caldo e attività fisica il fabbisogno aumenta.", s: EFSA_WATER },
  { t: "Bevi anche senza sete", b: "Lo stimolo della sete può arrivare in ritardo, soprattutto negli anziani: conviene bere acqua regolarmente durante la giornata.", s: CREA },
  { t: "Pesce 2–3 volte a settimana", b: "Le linee guida italiane consigliano il pesce 2–3 volte a settimana, alternando pesce azzurro, ricco di grassi omega-3, e pesce bianco.", s: CREA },
  { t: "Legumi: proteine e fibre", b: "I legumi forniscono proteine vegetali, fibre e minerali. Insieme ai cereali (pasta e fagioli, riso e piselli) danno un profilo proteico completo.", s: CREA },
  { t: "Carne rossa con moderazione", b: "Per la prevenzione dei tumori si raccomanda di non superare circa 350–500 g di carne rossa cotta a settimana e di mangiare poca o nessuna carne lavorata.", s: WCRF },
  { t: "Carni lavorate", b: "La IARC (OMS) classifica le carni lavorate (salumi, insaccati, wurstel) come cancerogene per l'uomo (gruppo 1) e la carne rossa come probabilmente cancerogena (gruppo 2A).", s: WHO_MEAT },
  { t: "Bevande zuccherate", b: "Le bevande zuccherate apportano zuccheri liberi senza saziare: l'acqua resta la scelta migliore. Anche i succhi di frutta contano come zuccheri liberi.", s: WHO_SUGAR },
  { t: "Frutta intera meglio del succo", b: "La frutta intera mantiene le fibre e sazia di più; gli zuccheri dei succhi, anche senza zuccheri aggiunti, sono considerati zuccheri liberi.", s: WHO_SUGAR },
  { t: "Alcol: nessuna dose sicura", b: "Secondo l'OMS non esiste un livello di consumo di alcol sicuro per la salute: meno se ne beve, meglio è.", s: WHO_ALCOHOL },
  { t: "Proteine: quanto ne serve", b: "Per un adulto l'EFSA indica circa 0,83 g di proteine per kg di peso corporeo al giorno: per 70 kg, circa 58 g.", s: EFSA_DRV },
  { t: "Varietà e stagionalità", b: "Variare spesso gli alimenti, scegliendo frutta e verdura di stagione, aiuta a coprire il fabbisogno di vitamine e minerali.", s: CREA },
  { t: "Olio extravergine come condimento", b: "Tra i grassi da condimento è preferibile l'olio extravergine d'oliva, ricco di grassi insaturi; anche così va dosato, perché è molto calorico (circa 90 kcal per 10 g).", s: CREA },
  { t: "Frutta a guscio: una manciata", b: "Frutta a guscio e semi forniscono grassi insaturi, fibre e minerali; una porzione è di circa 30 g, perché sono molto calorici.", s: CREA },
  { t: "Sale iodato", b: "Quando si usa il sale, l'OMS raccomanda di scegliere quello iodato: aiuta a prevenire la carenza di iodio.", s: WHO_SALT },
  { t: "Separa crudo e cotto", b: "Una delle cinque chiavi OMS per alimenti sicuri: tenere separati cibi crudi e cotti, con taglieri e utensili diversi per carne e pesce crudi.", s: WHO_SAFE },
  { t: "Il frigorifero sotto i 5 °C", b: "Conserva i cibi deperibili sotto i 5 °C e non lasciare cibi cotti a temperatura ambiente per più di 2 ore.", s: WHO_SAFE },
  { t: "Lavati le mani prima di cucinare", b: "Lavare le mani prima di maneggiare il cibo e dopo aver toccato carne, pesce o uova crudi è la prima regola di sicurezza in cucina.", s: WHO_SAFE },
  { t: "Cuoci bene carne, pollame, uova e pesce", b: "Una cottura completa (al cuore almeno 70 °C) elimina la maggior parte dei microrganismi pericolosi; attenzione soprattutto a pollame, carne macinata e uova.", s: WHO_SAFE },
  { t: "Movimento: 150–300 minuti a settimana", b: "Per gli adulti l'OMS raccomanda 150–300 minuti a settimana di attività aerobica moderata (o 75–150 di intensa), più esercizi di forza almeno 2 giorni a settimana.", s: WHO_PA },
  { t: "Meno cibi pronti, più cucina", b: "Cibi pronti e snack confezionati sono spesso ricchi di sale, zuccheri e grassi: leggere l'etichetta e cucinare a partire da ingredienti semplici aiuta a controllarli.", s: WHO_DIET },
  { t: "Leggi l'etichetta", b: "La tabella nutrizionale riporta i valori per 100 g: confrontare prodotti simili per sale, zuccheri e grassi saturi è il modo più rapido per scegliere.", s: CREA },
  { t: "Frutta e verdura di tanti colori", b: "Colori diversi corrispondono a sostanze diverse (vitamine, minerali, polifenoli): variare i colori nel piatto aiuta a variare i nutrienti.", s: CREA },
];

export function tipOfDay(date = new Date(), offset = 0) {
  const start = new Date(date.getFullYear(), 0, 0);
  const day = Math.floor((date - start) / 86400000);
  const i = (((day + offset) % TIPS.length) + TIPS.length) % TIPS.length;
  return { ...TIPS[i], i };
}
