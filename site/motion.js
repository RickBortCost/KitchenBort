// Animazioni: solo decorative. Spente dall'opzione «Animazioni» o da «Riduci movimento» del telefono.
export const motionOn = () => !matchMedia("(prefers-reduced-motion: reduce)").matches && document.documentElement.dataset.motion !== "off";

export function setMotion(on) {
  try { if (on) localStorage.removeItem("kb.motion"); else localStorage.setItem("kb.motion", "off"); } catch { /* vale fino alla chiusura */ }
  if (on) delete document.documentElement.dataset.motion; else document.documentElement.dataset.motion = "off";
}

// fa ripartire l'animazione legata a una classe, che poi viene tolta
const timers = new WeakMap();
export function play(el, cls, ms = 900) {
  if (!el || !motionOn()) return;
  clearTimeout(timers.get(el)?.[cls]);
  el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
  timers.set(el, { ...timers.get(el), [cls]: setTimeout(() => el.classList.remove(cls), ms) });
}
// passaggio successivo (dir 1) o precedente (dir −1) nelle guide
export function slide(dlg, dir) {
  if (!dir) return;
  dlg.style.setProperty("--dir", dir);
  play(dlg.querySelector(".ck-main"), "slide", 500); play(dlg.querySelector(dir > 0 ? ".ck-bar .on:nth-last-child(1 of .on)" : ".ck-none"), "grow", 500);
}

// festa a fine ricetta o a spesa completata: emoji che saltano e ricadono, una volta sola
export function burst(root, emojis) {
  const list = emojis.filter(Boolean); if (!motionOn() || !list.length || !Element.prototype.animate) return;
  const box = document.createElement("div"); box.className = "burst"; box.setAttribute("aria-hidden", "true"); root.append(box);
  const all = Array.from({ length: 16 }, (_, i) => {
    const e = document.createElement("i"); e.textContent = list[i % list.length]; box.append(e);
    const x = (i - 7.5) * 24 + (Math.random() - 0.5) * 30, up = 180 + Math.random() * 170, turn = (Math.random() - 0.5) * 540;
    return e.animate([
      { transform: "translate(0,0) scale(.3)", opacity: 0, easing: "cubic-bezier(.15,.7,.4,1)" },
      { transform: `translate(${x * 0.7}px,${-up}px) scale(1) rotate(${turn / 2}deg)`, opacity: 1, offset: 0.4, easing: "cubic-bezier(.5,0,.9,.6)" },
      { transform: `translate(${x}px,55vh) scale(.9) rotate(${turn}deg)`, opacity: 0 },
    ], { duration: 1700 + Math.random() * 700, delay: i * 22, fill: "both" }).finished.catch(() => {});
  });
  Promise.all(all).then(() => box.remove());
}

// lame del Bimby: girano nel verso e con la velocità impostati
export const blades = (speed, reverse) => {
  const v = speed === "Soft" ? 0.5 : Number(speed) || 1;
  return `<svg class="blades${reverse ? " rev" : ""}" viewBox="0 0 48 48" aria-hidden="true" style="--turn:${Math.max(0.35, 2.6 / Math.sqrt(v) - 0.35).toFixed(2)}s"><g>${[0, 90, 180, 270].map((a) => `<path transform="rotate(${a} 24 24)" d="M24 24C22 15 25 7 33 4c1 8-2 15-9 20Z"/>`).join("")}<circle cx="24" cy="24" r="4.5"/></g></svg>`;
};

// comparsa a cascata degli elementi quando si apre una scheda o si cambia filtro
export function initMotion() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.(".panel .seg button"); if (b) requestAnimationFrame(() => play(b.closest(".panel"), "enter"));
  });
}
