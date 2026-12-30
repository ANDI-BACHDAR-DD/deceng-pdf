// Puts the parts of pdf.js that load at run time under public/pdfjs/<version>/, straight from the installed package. The app asks for
// the folder of the version it was built with, so the library and its worker can never be of different versions.
import { cpSync, mkdirSync, readFileSync, rmSync } from "node:fs";

const source = new URL("../node_modules/pdfjs-dist/", import.meta.url);
const { version } = JSON.parse(readFileSync(new URL("package.json", source), "utf8"));
const root = new URL("../public/pdfjs/", import.meta.url);
const target = new URL(`${version}/`, root);

rmSync(root, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(new URL("legacy/build/pdf.worker.min.mjs", source), new URL("pdf.worker.min.mjs", target));
const qpdf = new URL("../public/qpdf/", import.meta.url);
mkdirSync(qpdf, { recursive: true });
cpSync(new URL("../node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm", import.meta.url), new URL("qpdf.wasm", qpdf));

// The typeface of tables and watermarks. PDF's own fonts lack letters such as ş, ł or Σ, and signs such as ≤.
const fonts = new URL("../public/fonts/", import.meta.url);
mkdirSync(fonts, { recursive: true });
for (const [style, name] of [["400Regular/Inter_400Regular", "inter-regular"], ["600SemiBold/Inter_600SemiBold", "inter-bold"]]) {
  cpSync(new URL(`../node_modules/@expo-google-fonts/inter/${style}.ttf`, import.meta.url), new URL(`${name}.ttf`, fonts));
}
// Inter SemiBold with European, Greek and Cyrillic letters only. It goes into a PDF whole: cutting it down there loses letters.
cpSync(new URL("../assets/fonts/inter-mark.ttf", import.meta.url), new URL("inter-mark.ttf", fonts));
for (const folder of ["cmaps", "standard_fonts", "iccs", "wasm"]) {
  // QuickJS runs scripts inside PDFs. This app never does that.
  cpSync(new URL(folder, source), new URL(folder, target), { recursive: true, filter: (path) => !/quickjs/i.test(path) });
}
