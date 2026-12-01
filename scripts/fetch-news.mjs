// Notizie su alimentazione e salute da fonti istituzionali e scientifiche selezionate → site/data/news.json.
// Eseguito dal workflow di pubblicazione (una volta al giorno). Fonte: Google News RSS con filtro per sito;
// si tengono solo gli articoli dei domini ammessi e con parole chiave su cibo e nutrizione.
import { mkdir, writeFile } from "node:fs/promises";

// domini ammessi → nome mostrato
export const SOURCES = {
  "iss.it": "Istituto Superiore di Sanità", "epicentro.iss.it": "ISS – EpiCentro", "salute.gov.it": "Ministero della Salute",
  "crea.gov.it": "CREA Alimenti e Nutrizione", "efsa.europa.eu": "EFSA", "airc.it": "Fondazione AIRC", "fondazioneveronesi.it": "Fondazione Veronesi",
  "sinu.it": "SINU", "humanitas.it": "Humanitas", "who.int": "OMS", "hsph.harvard.edu": "Harvard T.H. Chan", "nutritionsource.hsph.harvard.edu": "Harvard Nutrition Source",
  "nih.gov": "NIH", "bmj.com": "The BMJ", "nature.com": "Nature", "thelancet.com": "The Lancet", "fao.org": "FAO",
};
const EXCLUDE_HOSTS = /(^|\.)(grants\.nih\.gov|go\.nature\.com)$/;
// pertinenza: temi di nutrizione e salute; esclusi agricoltura, clima, nomine e politiche
const KEYWORDS = /nutrizion|\bdiet[ae]\b|alimentazione|mangiare|obesit|sovrappeso|zuccher|\bsale\b|fibr[ae]|vitamin|mediterrane|ultra.?process|ultraprocess|calori|protein|colesterol|microbiot|integrator|frutta|verdur|legumi|cereali integrali|bevande zuccherate|caff[eè]|alcol|nutrition|\bdiets?\b|eating|obesity|sugar|salt intake|sodium|fiber|fibre|vitamin|calorie|dietary protein|cholesterol|microbiome|supplement|fruit|vegetable|whole grain|sugary|coffee|alcohol|red meat|processed meat|food additive/i;
const OFFTOPIC = /agricol|agricultur|governance|deforest|cropland|solar|suolo|\bsoil\b|mercury|mercurio|livestock|allevament|pesticid|clima|climate|direttric|direttore|nomina|distretti|farm|crop|fisheries|pesca sostenibile|mice\b|topi\b|rats?\b|in vitro|drosophila|zebrafish|planthopper|effector|cell line|plants?\b|wheat|rice resistance|veterinar|animal feed/i;
const QUERIES = [
  { lang: "it", q: "(alimentazione OR nutrizione OR dieta OR cibo OR alimenti) (site:iss.it OR site:salute.gov.it OR site:crea.gov.it OR site:efsa.europa.eu OR site:airc.it OR site:fondazioneveronesi.it OR site:sinu.it OR site:humanitas.it)", hl: "it&gl=IT&ceid=IT:it" },
  { lang: "en", q: "(nutrition OR diet OR food) (site:who.int OR site:efsa.europa.eu OR site:hsph.harvard.edu OR site:nih.gov OR site:bmj.com OR site:nature.com OR site:thelancet.com OR site:fao.org)", hl: "en-US&gl=US&ceid=US:en" },
];
const decode = (s) => String(s ?? "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/<[^>]+>/g, "").trim();

export function parseFeed(xml, lang) {
  const out = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const it = m[1];
    const src = it.match(/<source url="([^"]+)">([\s\S]*?)<\/source>/);
    if (!src) continue;
    let host; try { host = new URL(src[1]).hostname.replace(/^www\./, ""); } catch { continue; }
    if (EXCLUDE_HOSTS.test(host)) continue;
    const dom = Object.keys(SOURCES).sort((a, b) => b.length - a.length).find((d) => host === d || host.endsWith(`.${d}`));
    if (!dom) continue;
    let title = decode(it.match(/<title>([\s\S]*?)<\/title>/)?.[1]);
    title = title.replace(new RegExp(`\\s+-\\s+${decode(src[2]).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`), "").trim();
    if (!title || title.length < 25 || /^home\b|^ministero della salute$/i.test(title) || !KEYWORDS.test(title) || OFFTOPIC.test(title)) continue;
    const date = new Date(decode(it.match(/<pubDate>([\s\S]*?)<\/pubDate>/)?.[1]));
    const url = decode(it.match(/<link>([\s\S]*?)<\/link>/)?.[1]);
    if (!/^https:\/\//.test(url) || isNaN(date)) continue;
    out.push({ title, url, source: SOURCES[dom], host, date: date.toISOString(), lang });
  }
  return out;
}

// al massimo 18 notizie in italiano e 12 in inglese, più recenti prima, senza doppioni
export function pick(items, max = { it: 18, en: 12 }) {
  const seen = new Set(), count = {}, minDate = new Date(Date.now() - 183 * 86400000).toISOString();
  return items.filter((i) => i.date >= minDate).sort((a, b) => b.date.localeCompare(a.date)).filter((i) => {
    const k = i.title.toLowerCase().slice(0, 60);
    if (seen.has(k) || (count[i.lang] ?? 0) >= (max[i.lang] ?? 0)) return false;
    seen.add(k); count[i.lang] = (count[i.lang] ?? 0) + 1; return true;
  });
}

async function main() {
  const all = [];
  for (const { lang, q, hl } of QUERIES) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:45d`)}&hl=${hl}`;
    try {
      const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; KitchenBort)" }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const items = parseFeed(await res.text(), lang);
      console.log(`${lang}: ${items.length} notizie pertinenti`);
      all.push(...items);
    } catch (e) { console.log(`${lang}: non disponibile (${e.message})`); }
  }
  const items = pick(all);
  await mkdir("site/data", { recursive: true });
  await writeFile("site/data/news.json", JSON.stringify({ updated: new Date().toISOString(), items }, null, 1));
  console.log(`Salvate ${items.length} notizie in site/data/news.json`);
}
if (import.meta.url === `file://${process.argv[1]}`) await main();
