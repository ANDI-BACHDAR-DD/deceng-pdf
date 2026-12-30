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
for (const folder of ["cmaps", "standard_fonts", "iccs", "wasm"]) {
  // QuickJS runs scripts inside PDFs. This app never does that.
  cpSync(new URL(folder, source), new URL(folder, target), { recursive: true, filter: (path) => !/quickjs/i.test(path) });
}
