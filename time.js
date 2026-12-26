// Tempo di preparazione e tempo totale di una ricetta, come sul display del Bimby. Solo regole, niente AI.
// Somma i tempi scritti nei passaggi e nelle cotture; dove mancano usa durate tipiche, segnate come stima (est).
import { stepInfo } from "./cook.js";

const low = (s) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const H = 60, DAY = 24 * H;
// parti che non fanno parte del lavoro: conservazione, servizio, rimandi, alternative
const SKIP = /^(\d\s*[.)]\s*)?(conserv|si conserva|si mantiene|servi|accompagn|guarni|abbinament|idea|idee|trovi|e consigliat|consigli|nota|not[ae]:|alternativ|in alternativa|oppure|variant|opzional|da utilizzare|si puo|potete|se preferi|ingredienti per|nelle prime|se vuoi|se ne vuoi|quando l[aeio] vorrai|una volta )/;
const SERVE = /[,.]?\s*(?:\b(?:e|poi)\s+)?\bservi(?:re|te)?\b.*$/; // nel tempo non entrano i contorni
const CUT = /[.;]\s+|\s+(?:poi|quindi)\s+|,\s+(?=(?:versare|abbattere|congelare|mantecare|far|lasciar))|\s+e\s+(?=(?:mantecare|abbattere|congelare|infornare|far (?:maturare|congelare|raffreddare|riposare)|lasciar[e]? (?:maturare|riposare|raffreddare)))/;
const ALT = /\s*(?:[(,;.]\s*)?\b(?:oppure|in alternativa|altrimenti|alternativa|ma potete|si conserva|conservare)\b.*$/;
// attese: [riconoscimento, voce, durata tipica se non è scritta, minuti]
const WAITS = [
  [/pacojet/, "Congelamento", DAY], [/forno|infornar/, "Cottura", 20],
  [/congel|freezer|surgel|[-−–] ?(18|20) ?°/, "Congelamento", 4 * H],
  [/matur/, "Maturazione", 6 * H], [/lievitar|lievitazion|raddoppi/, "Lievitazione", 2 * H], [/ferment/, "Fermentazione", 3 * DAY],
  [/infusion|infonder|macer|marin|ammollo|idrat/, "Infusione", 30], [/essicc/, "Essiccazione", 6 * H],
  [/abbatt|raffredd|intiepid/, "Raffreddamento", 30], [/frigo|ripos/, "Riposo", 60],
];
// lavoro: durata tipica in minuti di un passaggio senza tempi scritti
const WORK = [[/pastorizz/, 7], [/frigger|friggere/, 10], [/caramell|rosol|soffrig|tostar/, 8], [/bollore|bollire|cuocer|sobboll/, 10], [/scald|sciogl|\b(6\d|7\d|8\d|9\d) ?°/, 5], [/tagli|sbucci|spell|lavar|pulir|snocciol|pelar|tritar/, 5], [/stender|formar|farcir|arrotol|sac a poche|ricopr|intinger|impast/, 10], [/frull|mixar|montar|emulsion|filtrar|setacci/, 3]];
const round = (m) => m < 30 ? Math.max(1, Math.round(m)) : m < 180 ? Math.round(m / 5) * 5 : m < DAY ? Math.round(m / 15) * 15 : Math.round(m / 60) * 60;

export function durationText(min) {
  const m = round(min);
  if (m >= 3 * DAY) return `${Math.round(m / DAY)} giorni`;
  const h = Math.floor(m / 60), r = m % 60;
  return [h && `${h} h`, (r || !h) && `${r} min`].filter(Boolean).join(" ");
}
// "90", "1 h 30", "1:30", "2 ore" → minuti
export function parseDuration(s) {
  const t = low(s).trim().replace(",", "."); if (!t) return null;
  let m;
  if ((m = t.match(/^(\d+):([0-5]\d)$/))) return Number(m[1]) * 60 + Number(m[2]) || null;
  if ((m = t.match(/^(\d+(?:\.\d+)?)\s*(?:h|or[ae])\s*(?:e\s*)?(?:(\d+)\s*(?:m|min|minuti)?)?$/))) return Math.round(Number(m[1]) * 60 + Number(m[2] ?? 0)) || null;
  if ((m = t.match(/^(\d+)\s*(?:m|min|minut[oi])?$/))) return Number(m[1]) || null;
  return NaN;
}

// tempi scritti nel testo, in minuti: [minimo, massimo]
function written(t) {
  let lo = 0, hi = 0;
  for (const x of stepInfo(t, 9).times) { lo += x.sec / 60; hi += (x.max ?? x.sec) / 60; }
  const d = t.match(/(\d+)(?:\s?[-–/a]\s?(\d+))?\s?giorn/), w = t.match(/(\d+)(?:\s?[-–/a]\s?(\d+))?\s?settiman/), k = d ?? w;
  if (k) { const u = d ? DAY : 7 * DAY; lo += Number(k[1]) * u; hi += Number(k[2] ?? k[1]) * u; }
  if (/\b(una|per la|tutta la) notte\b/.test(t)) { lo += 8 * H; hi += 12 * H; }
  return [lo, hi];
}

export function recipeTime({ steps = [], baking = [], ingredients = [], time = null }) {
  const list = steps.filter((s) => String(s).trim()), bakes = baking.map((b) => String(b.time ?? "").match(/(\d+)(?:\D+(\d+))?/)).filter(Boolean);
  let prep = Math.min(ingredients.length, 20) * 0.5, est = true, churned = false;
  const waits = new Map(), add = (k, lo, hi = lo) => { const w = waits.get(k) ?? [0, 0]; waits.set(k, [w[0] + lo, w[1] + hi]); };
  if (!list.length && !bakes.length) { if (!time?.total) return null; prep = 0; }
  if (!list.length && bakes.length) prep += 20; // impasto e formatura
  let baked = false;
  const guess = new Map(); // durate tipiche: valgono solo se quella fase non ha un tempo scritto
  for (const s of list) for (const part of low(s).replace(/\d\.\s*oppure.*$/, "").split(CUT)) {
    const full = part.replace(/^[^:]{2,45}:\s*/, ""); if (/congelamento \(se/.test(part) || SKIP.test(part.trim()) || SKIP.test(full.trim())) continue;
    const text = full.replace(ALT, "").replace(SERVE, ""), out = text.replace(/\([^)]*\)/g, " ");
    // "mescolare qualche minuto ogni 30-45 minuti": è un ritmo, non una durata
    const once = (x) => written(x.replace(/\bogni\s+\d+(\s?[-–]\s?\d+)?\s*(minut[oi]|min|or[ae]|h)\b/g, " "));
    let [lo, hi] = once(out); if (!lo) [lo, hi] = once(text);
    const oven = /forno|infornar/.test(out) && !/carta (da )?forno/.test(out.replace(/in forno|infornar/g, "") && !/in forno|infornar/.test(out) ? out : ""), wait = WAITS.find(([re, k]) => re.test(out) && (k !== "Cottura" || oven));
    if (oven && lo) baked = true;
    if (/\bmantec(are|arla|arlo|ate|a)\b/.test(out) && !/prima di mantecare|a fine mantec/.test(out)) {
      if (!churned) { add("Mantecazione", 35); churned = true; }
      if (!lo) continue;
    }
    if (wait) {
      if (lo) add(wait[1], lo, hi); else if (!/raffreddat|congelat[aoie]\b|maturat[aoie]\b/.test(out) && !(wait[1] === "Cottura" && bakes.length)) guess.set(wait[1], wait[2]);
      if (wait[1] !== "Cottura") prep += 1;
    } else if (lo > 10) { add("Cottura", lo, hi); prep += 1; } else prep += Math.max(lo, 0) + (lo ? (/scald|pastorizz|portar/.test(out) ? 5 : 0) : WORK.find(([re]) => re.test(out))?.[1] ?? 1);
  }
  for (const [k, m] of guess) if (!waits.has(k)) add(k, m);
  if (!baked) for (const m of bakes) add("Cottura", Number(m[1]), Number(m[2] ?? m[1]));
  let lo = prep, hi = prep; for (const [a, b] of waits.values()) { lo += a; hi += b; }
  const parts = [["Preparazione", prep, prep], ...[...waits].map(([k, [a, b]]) => [k, a, b])];
  if (time?.prep || time?.total) {
    est = false; const p = time.prep ?? null, t = Math.max(time.total ?? 0, p ?? 0) || null;
    return { prep: p ?? Math.min(prep, t ?? prep), total: t ?? lo, max: t ?? hi, est, parts: [] };
  }
  // "preparare il gelato come nel capitolo…": il tempo di quella ricetta non è compreso
  const sub = list.some((s) => /\b(ricett[ae]|capitolo)\b/i.test(s) && /prepar|trov|assembl|seguen/i.test(s));
  return { prep, total: lo, max: hi, est, parts, ...(sub ? { sub } : {}) };
}
// "7 h 15 min" oppure "da 7 h" quando la ricetta lascia un intervallo ampio (maturazione 6-12 ore)
export const totalText = (t) => `${t.max - t.total >= 30 ? "da " : ""}${durationText(t.total)}`;

// riquadro "Preparazione | Tempo totale": si apre per vedere da cosa è composto
export function timeHtml(t, esc) {
  if (!t) return "";
  const big = `<span><small>Preparazione</small><b>${t.est ? "≈ " : ""}${esc(durationText(t.prep))}</b></span><span><small>Tempo totale</small><b>${t.est && t.max - t.total < 30 ? "≈ " : ""}${esc(totalText(t))}</b></span>`;
  if (!t.parts.length) return `<div class="rc-time"><div class="rc-tv">${big}</div></div>`;
  const range = (a, b) => b - a >= 1 && durationText(a) !== durationText(b) ? `${durationText(a)} – ${durationText(b)}` : durationText(a);
  return `<details class="rc-time"><summary class="rc-tv" aria-label="Tempi: mostra il dettaglio">${big}</summary><ul>${t.parts.map(([k, a, b]) => `<li><span>${esc(k)}</span><b>${esc(range(a, b))}</b></li>`).join("")}</ul>
    <p class="hint">Somma dei tempi scritti nella ricetta; dove mancano è una stima.${t.sub ? " Non comprende le altre ricette richiamate nei passaggi." : ""}</p></details>`;
}
