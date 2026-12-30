import type { NextConfig } from "next";

const dev = process.env.NODE_ENV === "development";
const supabase = process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : "";

/**
 * connect-src is the privacy promise in a form the browser enforces: a page of Deceng PDF can open connections to this site,
 * which has no endpoint that takes a file, and to the account database. Everything else is refused before a byte leaves.
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  `connect-src 'self' blob: data: ${supabase}${dev ? " ws:" : ""}`.trim(),
  "worker-src 'self' blob:",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  outputFileTracingRoot: import.meta.dirname,
  webpack(settings: { resolve: { alias: Record<string, string | false>; fallback?: Record<string, string | false> } }) {
    // Parts of jsPDF that turn web pages into PDFs. Tables don't need them.
    Object.assign(settings.resolve.alias, { html2canvas: false, dompurify: false, canvg: false });
    // qpdf asks for these only when it runs in Node.js.
    settings.resolve.fallback = { ...settings.resolve.fallback, fs: false, path: false, crypto: false };
    return settings;
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=()" },
        ],
      },
      { source: "/sw.js", headers: [{ key: "Cache-Control", value: "no-cache" }, { key: "Service-Worker-Allowed", value: "/" }] },
    ];
  },
};
export default config;
