// Eseguito prima del rendering (script sincrono in <head>): niente script inline, compatibile con la CSP.
(function () {
  // Protezione dal clickjacking: il sito rifiuta di essere mostrato dentro un riquadro di un altro sito.
  if (window.top !== window.self) {
    document.documentElement.style.display = "none";
    try { window.top.location = window.self.location.href; } catch (e) {}
  }
  // Tema salvato applicato subito (evita il lampo di colore)
  var t = "auto";
  try { t = localStorage.getItem("kb.theme") || "auto"; } catch (e) {}
  if (t === "light" || t === "dark") document.documentElement.dataset.theme = t;
  try { if (localStorage.getItem("kb.motion") === "off") document.documentElement.dataset.motion = "off"; } catch (e) {}
  var pal = "indaco";
  try { pal = localStorage.getItem("kb.palette") || "indaco"; } catch (e) {}
  if (pal !== "indaco") document.documentElement.dataset.palette = pal;
  var dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches);
  var m = document.querySelector('meta[name="theme-color"]'); if (m) m.content = dark ? "#070b16" : "#f3f5fa";
})();
