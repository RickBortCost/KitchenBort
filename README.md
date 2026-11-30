# KitchenBort

Web app (anche mobile, installabile come PWA) con la stessa interfaccia di [BortEconomy](https://github.com/RickBortCost/BortEconomy), che trasforma il tuo piano dieta in un menu settimanale.

- **Piano**: carica il PDF del piano dieta. Claude lo legge ed estrae pasti, orari, alimenti, grammature, alternative, equivalenze e indicazioni generali. Il piano estratto resta salvato nel browser.
- **Settimana**: calendario da lunedì a domenica con il menu del piano. **Prepara la settimana** chiede a Claude piatti, dosi esatte e ricette che rispettano il piano. **Solo piano (senza AI)** riempie il calendario con gli alimenti del piano, senza ricette.
- **Varianti dal web**: per ogni pasto Claude cerca ricette reali e di stagione sul web e le adatta al piano, usando solo alimenti ed equivalenze previsti, con le stesse grammature. Una variante si può applicare al calendario e annullare.
- **Calendario Google**: ogni pasto ha il pulsante "Aggiungi a Google Calendar". **Esporta .ics** scarica tutta la settimana, da importare in Google Calendar (Impostazioni → Importa ed esporta), Apple Calendar o Outlook.
- **Lista della spesa**: somma le quantità della settimana per il numero di persone. **Organizza con AI** la ordina per reparto con ricerca web, con confezioni da acquistare, prezzi indicativi e consigli. Gli articoli si spuntano e la lista si può condividere.
- **Oggi**: i pasti del giorno.
- Tema chiaro/scuro, uso offline dei dati salvati, backup e ripristino in JSON.

## Chiave API

In **Impostazioni** (ingranaggio in alto) inserisci una chiave API Anthropic (console.anthropic.com), meglio se in un workspace con limite di spesa. La chiave resta nel browser e viene inviata solo a `api.anthropic.com`. Modelli: Claude Opus 5.5 (predefinito), Sonnet 5.5, Haiku 5.5. Senza chiave puoi comunque usare il menu dal piano e la lista semplice.

Nelle impostazioni indichi anche le persone a tavola (le dosi della lista della spesa vengono moltiplicate), la città e il supermercato preferito (per prezzi e formati) e preferenze o allergie.

## Privacy

Piano, menu, liste e impostazioni restano nel `localStorage` del browser. Il PDF viene inviato solo a Claude per l'estrazione e non viene salvato. Il sito ha una Content Security Policy che permette connessioni solo verso l'API di Claude.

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
