# Deceng PDF

A private document studio that runs in the browser: scan paper with a phone, turn spreadsheets and photos into PDFs, shrink a PDF under an upload limit, reorder pages, sign, and watermark. **No file is ever uploaded.**

> **Status: phase 1 of 4.** The studio, the file tray, offline use, the database and sign-in are done. The tools themselves arrive in phases 2 to 4, and each tool page says when.

## How the privacy promise is kept

```mermaid
flowchart LR
  A[Camera, PDF, Excel, CSV, photos] --> B[Memory of the browser tab]
  B --> C[Tools: pdf-lib, pdf.js, SheetJS, Canvas]
  C --> D[Download to the device]
  B -. refused .-x E[Any server]
  F[Optional account] -->|signatures, watermark texts, counts| G[(Supabase, row-level security)]
```

The promise does not rest on good intentions:

1. **The browser enforces it.** The `connect-src` rule of the Content-Security-Policy ([`next.config.ts`](next.config.ts)) allows connections to this site and to the account database, and nowhere else. The site has no endpoint that takes a file.
2. **The page refuses to send files.** Every request passes through [`src/lib/upload-guard.ts`](src/lib/upload-guard.ts), which stops binary data, forms with files, and files written out as text. The privacy panel in the header shows its counters.
3. **The database has no place for them.** No table has a column for a document or a file name. Constraints limit signatures to small PNG drawings.

## What works today

- Drop or choose PDF, JPG, PNG, WebP, XLSX, XLS and CSV files. They are recognized by content, so a photo named `ijazah.pdf` is treated as a photo.
- A tray that keeps the files while you move between tools, until the tab closes.
- Search with `Ctrl K` in English or Indonesian (`kompres`, `tanda tangan`).
- Dark and light themes, a layout for one-handed use on a phone.
- Installable, and every page opens without a connection.
- Guest mode by default. Sign-in with email, and with Google where the Supabase project has it switched on. A guest never contacts the account server, except to load the sign-in form.

## Run it

You need Node.js 22 or later.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests, and the migrations with their policies on an embedded Postgres
npm run typecheck
npm run build && npm start   # the service worker exists only in this build
```

### Connect accounts (optional)

1. Run the files in [`supabase/migrations`](supabase/migrations) in order. They create a schema of their own, `deceng`, so the project can be shared with other apps.
2. Set the two variables below and rebuild.
3. In Supabase, under Authentication, URL Configuration, add `https://your-site/auth/callback` to the redirect URLs.

| Variable | Needed | What for |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | for accounts | Address of the project. Public by design |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | for accounts | Publishable key. Public by design, row-level security does the work |
| `SUPABASE_SERVICE_ROLE_KEY` | no | It bypasses row-level security, and nothing here needs that. Do not set it |

## Install it on a phone

- **Android:** open the site in Chrome, then menu, Install app.
- **iPhone and iPad:** open the site in Safari, then Share, Add to Home Screen.

## Stack

Next.js 15 (App Router, all pages static), React 19, TypeScript in strict mode, Tailwind CSS 4, Radix UI in the shadcn/ui style, Framer Motion, Zustand, Supabase, Vitest with PGlite.

## Author

[Andi Bachdar Dachlan Daimina](https://andi-bachdar-dd.vercel.app). Built with the assistance of Claude (Anthropic).
