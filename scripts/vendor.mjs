// Prepara le dipendenze servite dal sito stesso (niente CDN di terze parti):
// - SDK Anthropic in un unico modulo ES (site/vendor/anthropic-sdk.js)
// - carattere Inter variabile (site/fonts/)
// - pdf.js per leggere i PDF nel browser (site/vendor/pdf.min.mjs e pdf.worker.min.mjs)
// - Tesseract.js (OCR locale di foto e PDF scansionati) con il motore WebAssembly e la lingua italiana (site/vendor/tesseract/)
// Uso: npm run vendor  (da rieseguire quando si aggiornano le versioni in package.json)
import { build } from "esbuild";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const sdk = JSON.parse(await readFile("node_modules/@anthropic-ai/sdk/package.json", "utf8")).version;
await build({
  stdin: { contents: 'export { default, Anthropic } from "@anthropic-ai/sdk";', resolveDir: process.cwd(), loader: "js" },
  bundle: true, format: "esm", platform: "browser", target: "es2022", minify: true, legalComments: "inline",
  outfile: "site/vendor/anthropic-sdk.js",
  banner: { js: `/* @anthropic-ai/sdk ${sdk} — MIT License — generato da scripts/vendor.mjs */` },
});
for (const f of ["inter-latin-wght-normal.woff2", "inter-latin-ext-wght-normal.woff2"]) {
  await copyFile(`node_modules/@fontsource-variable/inter/files/${f}`, `site/fonts/${f}`);
}
for (const f of ["pdf.min.mjs", "pdf.worker.min.mjs"]) await copyFile(`node_modules/pdfjs-dist/build/${f}`, `site/vendor/${f}`);
await mkdir("site/vendor/tesseract/tessdata", { recursive: true });
for (const f of ["tesseract.esm.min.js", "worker.min.js"]) await copyFile(`node_modules/tesseract.js/dist/${f}`, `site/vendor/tesseract/${f}`);
// solo le varianti LSTM del motore (l'app usa OEM 1), con e senza SIMD
for (const f of ["tesseract-core-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"]) await copyFile(`node_modules/tesseract.js-core/${f}`, `site/vendor/tesseract/${f}`);
await copyFile("node_modules/@tesseract.js-data/ita/4.0.0_best_int/ita.traineddata.gz", "site/vendor/tesseract/tessdata/ita.traineddata.gz");
await copyFile("node_modules/tesseract.js-core/LICENSE", "site/vendor/tesseract/LICENSE-tesseract.js-core.txt");
const ver = async (p) => JSON.parse(await readFile(`node_modules/${p}/package.json`, "utf8")).version;
await writeFile("site/vendor/VERSIONS.txt", `@anthropic-ai/sdk ${sdk}\n@fontsource-variable/inter ${await ver("@fontsource-variable/inter")}\npdfjs-dist ${await ver("pdfjs-dist")}\ntesseract.js ${await ver("tesseract.js")}\ntesseract.js-core ${await ver("tesseract.js-core")}\n@tesseract.js-data/ita ${await ver("@tesseract.js-data/ita")} (4.0.0_best_int)\n`);
console.log(`SDK Anthropic ${sdk}, carattere Inter, pdf.js e Tesseract.js copiati in site/`);
