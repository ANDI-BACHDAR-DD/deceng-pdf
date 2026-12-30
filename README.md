# Deceng PDF

A private document studio that runs in the browser: scan paper with a phone, turn spreadsheets and photos into PDFs, shrink a PDF under an upload limit, reorder pages, sign, and watermark. **No file is ever uploaded.**

> **Status: phase 2 of 4.** Scan to PDF, Images to PDF and PDF to images are done. The other tools arrive in phases 3 and 4, and each tool page says when.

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

- **Scan to PDF.** Live camera with an outline of the paper it sees, page after page, or photos you already have. Four corner handles with a loupe, and four filters. Black and white pages are stored with one bit per pixel: a page of text takes about 60 to 100 KB.
- **Images to PDF.** The grid shows the pages as they will be. JPG and PNG go into the PDF without being compressed again, and without the place, time and device that a camera writes into a photo.
- **PDF to images.** Pages or ranges such as `1-3, 5, 8-10`, as PNG or JPG at 150 or 300 DPI, one by one or as a ZIP. Opens PDFs with a password.

- Drop or choose PDF, JPG, PNG, WebP, XLSX, XLS and CSV files. They are recognized by content, so a photo named `ijazah.pdf` is treated as a photo.
- A tray that keeps the files while you move between tools, until the tab closes.
- Search with `Ctrl K` in English or Indonesian (`kompres`, `tanda tangan`).
- Dark and light themes, a layout for one-handed use on a phone.
- Installable, and every page opens without a connection.
- Guest mode by default. Sign-in with email, and with Google where the Supabase project has it switched on. A guest never contacts the account server, except to load the sign-in form.

## How a scan is made

| Step | Where | Method |
|---|---|---|
| Find the page | [`detect.ts`](src/lib/scan/detect.ts) | Otsu threshold, largest bright region, its outermost points along the diagonals |
| Straighten it | [`geometry.ts`](src/lib/scan/geometry.ts), [`pixels.ts`](src/lib/scan/pixels.ts) | Homography from four point pairs, inverse mapping with bilinear interpolation |
| Get the proportions right | [`geometry.ts`](src/lib/scan/geometry.ts) | Focal length and aspect ratio from the vanishing points (Zhang and He, 2007) |
| Remove shadows | [`pixels.ts`](src/lib/scan/pixels.ts) | Paper brightness from local 90th percentiles. Every pixel is divided by it |
| Black and white | [`pixels.ts`](src/lib/scan/pixels.ts) | Adaptive threshold on running sums (Bradley and Roth, 2007). For writing only: portraits lose their shades |

All of it runs in a Web Worker. Page detection needs a light page on a darker surface. Where it finds none, the corners are set by hand.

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
