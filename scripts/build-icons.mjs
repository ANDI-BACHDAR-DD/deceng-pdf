// Draws every size of the app icon from one mark. Run it after a change to the logo: npm run icons
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const mark = `<path d="M12 3h4.5a13 13 0 0 1 0 26H7a3 3 0 0 1-3-3V11Z" fill="#F43F5E"/><path d="M12 3v5a3 3 0 0 1-3 3H4Z" fill="#FDA4AF"/><path d="M12.5 16h4a3.5 3.5 0 0 1 0 7h-4Z" fill="#22030A"/>`;
/** @param {number} radius @param {number} scale share of the icon that the mark takes */
const icon = (radius, scale) => {
  const size = 32 * scale;
  const x = (32 - size) / 2 + 0.75 * scale;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="${radius}" fill="#12141D"/><g transform="translate(${x} ${(32 - size) / 2}) scale(${scale})">${mark}</g></svg>`;
};
const out = new URL("../public/icons/", import.meta.url);
mkdirSync(out, { recursive: true });
writeFileSync(new URL("icon.svg", out), icon(7.5, 0.68));
const png = (svg, size, name) => sharp(Buffer.from(svg), { density: 1200 }).resize(size, size).png().toFile(new URL(name, out).pathname);
await png(icon(7.5, 0.68), 192, "icon-192.png");
await png(icon(7.5, 0.68), 512, "icon-512.png");
// Android and iOS cut these to their own shape, so they fill the square and keep the mark clear of the edge.
await png(icon(0, 0.56), 512, "maskable-512.png");
await png(icon(0, 0.62), 180, "apple-touch-icon.png");
