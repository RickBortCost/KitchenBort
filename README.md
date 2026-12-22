# KitchenBort

Web app (anche mobile, installabile come PWA) con la stessa interfaccia di [BortEconomy](https://github.com/RickBortCost/BortEconomy), che trasforma il tuo piano dieta in un menu settimanale.

- **Piano**: carica il piano dieta come **PDF, foto o immagini** (anche più pagine). Il file viene letto **solo sul dispositivo, senza AI**: pdf.js per i PDF con testo, OCR Tesseract.js (WebAssembly, italiano) per foto e PDF scansionati, poi regole che riconoscono giorni della settimana, pasti e orari (anche «Prima di colazione», «Prima di pranzo», «Prima di cena»), attività fisica del giorno, alimenti e grammature, alternative («oppure»), opzioni, tabelle settimanali (giorni in colonna con i pasti a sinistra oppure dentro ogni colonna, come negli «schemi riassuntivi», con nomi che vanno a capo nella cella), equivalenze e indicazioni generali. Per le foto l'OCR fa due passaggi (scala di grigi per alimenti e quantità, bianco e nero per le intestazioni su sfondo colorato) e corregge gli errori tipici; le quantità non lette restano vuote e vengono segnalate in arancione con il valore degli altri giorni come promemoria. Il risultato si controlla e si corregge nell'editor (modifica dosi, aggiungi alimenti o pasti, copia un pasto o un giorno sugli altri); le righe non riconosciute restano visibili. Con foto e scansioni conviene controllare bene le grammature; in alternativa il piano si crea a mano. L'OCR scarica circa 13 MB solo al primo uso, poi funziona anche offline.
- **Settimana**: calendario da lunedì a domenica con il menu del piano. **Prepara la settimana** (senza AI) trasforma gli alimenti e le dosi del piano in piatti con ricetta, dal ricettario dell'app, variando le preparazioni nei giorni e tenendo conto della stagione. **Con AI** chiede a Claude piatti e ricette.
- **Piatti simili (senza AI)**: per ogni pasto propone stessi alimenti preparati in altro modo, sostituzioni equivalenti e pasti di altri giorni del piano. Le sostituzioni restano nello stesso gruppo (pesce con pesce, legumi con legumi, cereali con cereali…) con grammi ricalcolati a parità di carboidrati, proteine o calorie; le equivalenze e alternative scritte nel piano hanno la precedenza e gli alimenti indicati in «Preferenze o allergie» sono esclusi. Il piatto scelto si applica al calendario e si può annullare.
- **Dal web con AI** (facoltativo): Claude cerca ricette reali e di stagione e le adatta al piano.
- **Calorie coerenti con le sostituzioni**: ogni piatto simile o variante (anche con AI) mostra le calorie e la differenza rispetto al pasto del piano, in verde entro ±10% e in arancione oltre; i pasti sostituiti mostrano la differenza nel calendario, il totale del giorno è confrontato con il piano del giorno.
- **Valori indicativi**: calorie, proteine, carboidrati e grassi stimati per pasto e per giorno dalla banca dati locale (circa 140 alimenti, valori da tabelle di composizione italiane arrotondati).
- **Calendario Google**: ogni pasto ha il pulsante "Aggiungi a Google Calendar". **Esporta .ics** scarica tutta la settimana, da importare in Google Calendar (Impostazioni → Importa ed esporta), Apple Calendar o Outlook.
- **Promemoria**: gli eventi esportati (.ics) hanno un avviso prima di ogni pasto (5–60 minuti, in Impostazioni): il calendario del telefono avvisa anche ad app chiusa. In più, notifiche dall'app mentre è aperta o in background (su iPhone: app aggiunta alla schermata Home, iOS 16.4+).
- **Lista della spesa**: somma le quantità della settimana per il numero di persone e la ordina per reparto con le confezioni da comprare, i prodotti di stagione per «frutta» e «verdura» generiche e consigli di conservazione (senza AI). **Con AI e prezzi** aggiunge formati e prezzi indicativi dal web. Gli articoli si spuntano e la lista si può condividere.
- **Lista condivisa**: «Lista condivisa» crea un link da mandare a chi fa la spesa con te: lo apre su qualsiasi telefono (anche senza KitchenBort configurato), spunta gli articoli e ne aggiunge altri; le spunte di tutti si uniscono e tu le vedi nella tua lista. La chiave è nella parte del link dopo «#», che non viene mai inviata al server; il contenuto è cifrato. «Smetti di condividere» elimina la lista dal server.
- **Dispensa**: quello che hai già in casa viene tolto dalla lista della spesa (tutto o in parte; «sempre in casa» per olio, sale…). Si aggiunge a mano o dalla lista con 🏠.
- **Preparazioni anticipate**: dal menu della settimana, cosa cucinare la domenica (per lunedì–mercoledì) e il mercoledì sera (per giovedì–domenica): cereali da cuocere in una volta, verdure da cuocere, sacchetti di frutta a guscio già pesati, pesce e carne da porzionare e congelare.
- **Diario**: ogni pasto si segna come fatto, saltato o sostituito (con nota) da Oggi o dal dettaglio del pasto. La scheda Diario mostra l'aderenza al piano della settimana, il peso con il grafico dell'andamento, il riepilogo da condividere con il dietista e l'esportazione CSV delle ultime 4 settimane.
- **Cucina passo passo** (ricette e pasti della settimana): ingredienti a riquadri con immagine e dose, da spuntare mentre si pesano; un passaggio per schermata con testo grande, timer e temperatura ricavati dal testo e gli ingredienti che servono in quel momento, con le dosi scelte. Lo schermo resta acceso e i timer continuano cambiando passaggio.
- **Cucina con il Bimby TM7** (ogni ricetta e ogni pasto, con le dosi scelte): guida con un passaggio per schermata, cosa aggiungere e cosa impostare. Traduce i passaggi in ingredienti da aggiungere, tempo, temperatura, velocità, senso delle lame e accessori, distinguendo i lavori da fare fuori dal robot. Regole senza AI, limiti dal manuale Vorwerk TM7; i valori non scritti nella ricetta sono segnati come stime, si correggono e restano salvati. Si condivide, si stampa in PDF o si copia in Cookidoo, anche un passaggio alla volta. Oltre 2,2 litri divide le dosi in più volte. KitchenBort non è collegato a Vorwerk.
- **Ricette** (dolci, salati, gelati, menù): tempo di preparazione e tempo totale (calcolati dai passaggi o scritti a mano), dosi regolabili. Si sceglie per quante persone farle, quanti pezzi, oppure si moltiplicano o dividono per un numero a scelta; gli ingredienti si aggiornano subito (uova non intere anche in grammi, «q.b.» invariato). Un menù raccoglie i piatti, ognuno collegabile alla sua ricetta, e gli ingredienti di tutto il pasto (scritti a mano o sommati dalle ricette). Tutto si crea nell'app, si duplica, si personalizza e si importa da Excel (`.xlsx`: nome nella prima riga, sotto due colonne ingrediente e dose, poi righe «180° | 12 min»; un foglio con un piatto per riga diventa un menù e la lista «SALATO» ne è la spesa). La ricerca trova le ricette per nome o ingrediente. Il ricettario «Gelato Project» si importa dal proprio PDF o file Markdown, letto sul dispositivo: le ricette compaiono in un indice per categoria e restano tra i dati personali (il libro non è incluso nell'app né in questo repository).
- **Oggi**: i pasti del giorno, con i pulsanti del diario.
- **Lo sapevi?**: una nozione al giorno su alimentazione e salute, presa da raccomandazioni ufficiali (OMS, CREA, EFSA, Harvard T.H. Chan, WCRF) con il link alla fonte.
- **Notizie su cibo e salute**: aggiornate ogni giorno dal workflow di pubblicazione (`scripts/fetch-news.mjs`), solo da enti e riviste scientifiche (ISS, Ministero della Salute, CREA, EFSA, OMS, AIRC, Fondazione Veronesi, SINU, Humanitas, Harvard, NIH, BMJ, Lancet, Nature, FAO) e solo su temi di nutrizione e salute; ultimi 6 mesi, in italiano e in inglese.
- **Colori**: cinque palette (Indaco come BortEconomy, Salvia, Pomodoro, Mare, Melanzana) in Impostazioni, in chiaro e in scuro; un pallino colorato per gruppo di alimenti (cereali, proteine, legumi, verdure, frutta, latte e yogurt, grassi).
- Tema chiaro/scuro, uso offline dei dati salvati, backup e ripristino in JSON.

## Chiave API

In **Impostazioni** (ingranaggio in alto) inserisci una chiave API Anthropic (console.anthropic.com), meglio se in un workspace con limite di spesa. La chiave resta nel browser e viene inviata solo a `api.anthropic.com`. Modelli: Claude Opus 5.5 (predefinito), Sonnet 5.5, Haiku 5.5. Senza chiave puoi comunque leggere il PDF, usare il menu dal piano e la lista semplice.

Nelle impostazioni indichi anche le persone a tavola (le dosi della lista della spesa vengono moltiplicate), la città e il supermercato preferito (per prezzi e formati) e preferenze o allergie.

## Sincronizzazione tra dispositivi

In **Impostazioni → Sincronizza tra dispositivi** tocca «Attiva su questo dispositivo»: compare una chiave (es. `ABCDE-FGHJK-…`) da inserire sugli altri dispositivi con «Ho già una chiave». Piano, menu, spesa, dispensa, diario, ricette e preferenze restano allineati (all'apertura, dopo ogni modifica e ogni 2 minuti); la chiave API Anthropic solo se lo scegli. I dati vengono compressi e cifrati sul dispositivo (AES-256-GCM con chiave derivata dalla chiave di sincronizzazione): il server, lo stesso contenitore cifrato di BortEconomy su Cloudflare, non può leggerli. Le modifiche fatte su due dispositivi si uniscono dato per dato (diario per giorno, menu per settimana).

## Privacy

Piano, menu, liste e impostazioni restano nel `localStorage` del browser. PDF e immagini non lasciano mai il dispositivo e non vengono salvati; a Claude arriva solo il piano già estratto (pasti, dosi, equivalenze, regole) quando chiedi menu, varianti o spesa. Il sito ha una Content Security Policy che permette connessioni solo verso l'API di Claude e il server di sincronizzazione (dati cifrati).

Le indicazioni del tuo dietista prevalgono sempre sui suggerimenti dell'app.

## Pubblicazione

Il workflow `.github/workflows/pages.yml` a ogni push su `main` esegue i test e pubblica `site/` sul branch `gh-pages`. Per attivare il sito una sola volta: **Settings → Pages → Source "Deploy from a branch" → `gh-pages` / root**. Indirizzo: https://rickbortcost.github.io/KitchenBort/

## Sviluppo locale

```bash
npm ci
npm run serve      # http://localhost:8000
npm test           # test della logica + test dell'interfaccia con Playwright (Claude simulato)
npm run vendor     # rigenera site/vendor/anthropic-sdk.js e i caratteri da node_modules
```
