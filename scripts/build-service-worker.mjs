// Runs after `next build`: lists everything the app needs without a connection and writes public/sw.js.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("..", import.meta.url);
/** @param {string} folder @returns {string[]} */
const walk = (folder) =>
  readdirSync(new URL(folder, root), { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? walk(`${folder}${entry.name}/`) : [`${folder}${entry.name}`]));

/** Character tables for East Asian PDFs, 169 small files. They are stored when a PDF first needs them. */
const ON_DEMAND = /\/pdfjs\/.*(\/cmaps\/|LICENSE)/;

const files = [
  ...walk(".next/static/").filter((file) => !file.endsWith(".map")).map((file) => `/_next/${file.slice(".next/".length)}`),
  ...walk("public/").filter((file) => file !== "public/sw.js" && !ON_DEMAND.test(file)).map((file) => file.slice("public".length)),
].map((file) => encodeURI(file)).sort();

/** @type {{ routes: Record<string, unknown> }} */
const { routes } = JSON.parse(readFileSync(new URL(".next/prerender-manifest.json", root), "utf8"));
const pages = Object.keys(routes).filter((path) => !path.startsWith("/_") && !path.startsWith("/auth/") && !path.includes(".")).sort();
if (!pages.includes("/")) throw new Error("The start page is not in the build, so the app could not open offline.");

const template = readFileSync(new URL("scripts/service-worker.js", root), "utf8");
const build = readFileSync(new URL(".next/BUILD_ID", root), "utf8");
const version = createHash("sha256").update(template).update(build).update(JSON.stringify([files, pages])).digest("hex").slice(0, 12);
writeFileSync(
  new URL("public/sw.js", root),
  template.replace("__VERSION__", version).replace("/*__FILES__*/ []", JSON.stringify(files)).replace("/*__PAGES__*/ []", JSON.stringify(pages)),
);
console.log(`Service worker ${version}: ${files.length} files and ${pages.length} pages work offline`);
