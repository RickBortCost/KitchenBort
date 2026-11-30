// Prepara le dipendenze servite dal sito stesso (niente CDN di terze parti):
// - SDK Anthropic in un unico modulo ES (site/vendor/anthropic-sdk.js)
// - carattere Inter variabile (site/fonts/)
// - pdf.js per leggere i PDF nel browser (site/vendor/pdf.min.mjs e pdf.worker.min.mjs)
// Uso: npm run vendor  (da rieseguire quando si aggiornano le versioni in package.json)
import { build } from "esbuild";
import { copyFile, readFile, writeFile } from "node:fs/promises";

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
const ver = async (p) => JSON.parse(await readFile(`node_modules/${p}/package.json`, "utf8")).version;
await writeFile("site/vendor/VERSIONS.txt", `@anthropic-ai/sdk ${sdk}\n@fontsource-variable/inter ${await ver("@fontsource-variable/inter")}\npdfjs-dist ${await ver("pdfjs-dist")}\n`);
console.log(`SDK Anthropic ${sdk}, carattere Inter e pdf.js copiati in site/`);
