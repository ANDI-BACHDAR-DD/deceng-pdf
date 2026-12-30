# Deceng PDF

[![CI](https://github.com/ANDI-BACHDAR-DD/deceng-pdf/actions/workflows/ci.yml/badge.svg)](https://github.com/ANDI-BACHDAR-DD/deceng-pdf/actions/workflows/ci.yml)

A private document studio that runs in the browser: scan paper with a phone, turn spreadsheets and photos into PDFs, shrink a PDF under an upload limit, reorder pages, sign, watermark, clean hidden data, and lock with a password. **No file is ever uploaded.**

**Open it: [deceng-pdf.vercel.app](https://deceng-pdf.vercel.app)**

| Tool | What it does |
|---|---|
| [Scan to PDF](https://deceng-pdf.vercel.app/tools/scan) | Phone camera or photos, straightened and cleaned |
| [Images to PDF](https://deceng-pdf.vercel.app/tools/images-to-pdf) | JPG, PNG and WebP, in any order, on A4 or their own size |
| [Spreadsheet to PDF](https://deceng-pdf.vercel.app/tools/spreadsheet-to-pdf) | Excel and CSV as proper tables |
| [Compress & resize](https://deceng-pdf.vercel.app/tools/compress) | Under 1 MB or any other limit, with text kept as text |
| [Merge, split & reorder](https://deceng-pdf.vercel.app/tools/organize) | Every page as a card to drag, rotate, copy, delete or extract |
| [PDF to images](https://deceng-pdf.vercel.app/tools/pdf-to-images) | PNG or JPG at 150 or 300 DPI |
| [Sign & watermark](https://deceng-pdf.vercel.app/tools/sign-watermark) | Signature by finger, mouse or photo, and diagonal watermarks |
| [Clean metadata](https://deceng-pdf.vercel.app/tools/inspect) | Shows what a PDF says about you, and removes it |
| [Lock & unlock](https://deceng-pdf.vercel.app/tools/protect) | AES-256 password, or an open copy of a PDF whose password you know |

## How the privacy promise is kept

```mermaid
flowchart LR
  subgraph device[Your device]
    direction LR
    A[Camera, PDF, Excel, CSV, photos] --> B[Memory of the tab]
    B --> W[Web Workers<br/>pdf-lib, pdf.js, qpdf, SheetJS]
    W --> P[Preview]
    W --> D[Download]
    S[Service worker<br/>app files only] -.-> B
  end
  B -. blocked by CSP and upload guard .-x E[Any server]
  V[Vercel<br/>static files] --> S
  F[Optional account] -->|signature drawings, watermark texts, counts| G[(Supabase<br/>row-level security)]
```

The promise does not rest on good intentions:

1. **The browser enforces it.** The `connect-src` rule of the Content-Security-Policy ([`next.config.ts`](next.config.ts)) allows connections to this site and to the account database, and nowhere else. The site has no endpoint that takes a file.
2. **The page refuses to send files.** Every request passes through [`src/lib/upload-guard.ts`](src/lib/upload-guard.ts), which stops binary data, forms with files, and files written out as text. The privacy panel in the header shows its counters.
3. **The database has no place for them.** No table has a column for a document or a file name. Constraints limit signatures to small PNG drawings.

## Features

- **Scan to PDF.** Live camera with an outline of the paper it sees, page after page, or photos you already have. Four corner handles with a loupe, and four filters. Black and white pages are stored with one bit per pixel: a page of text takes about 60 to 100 KB.
- **Images to PDF.** The grid shows the pages as they will be. JPG and PNG go into the PDF without being compressed again, and without the place, time and device that a camera writes into a photo.
- **PDF to images.** Pages or ranges such as `1-3, 5, 8-10`, as PNG or JPG at 150 or 300 DPI, one by one or as a ZIP. Opens PDFs with a password.

- **Merge, split & reorder.** Pages of several PDFs on one table. Drag, rotate, duplicate, delete, undo. Save all, a selection, or one file for each range such as `1-3, 4-10`.
- **Sign & watermark.** Draw a signature, or take a photo of one: the paper is removed and the ink stays. Place it on any page or on all of them. Watermarks run once or all over the page, and can be burned in. With an account, both are kept for next time.
- **Clean metadata.** Author, dates, software, XMP, names in comments, and the place and camera inside photos. The copy is inspected again before it is saved.
- **Lock & unlock.** AES-256 encryption by qpdf, compiled to WebAssembly.

Around the tools:

- Drop or choose PDF, JPG, PNG, WebP, XLSX, XLS and CSV files. They are recognized by content, so a photo named `ijazah.pdf` is treated as a photo.
- A tray that keeps the files while you move between tools, until the tab closes.
- **Compress & resize.** Aim for a file size or a quality, see the result at once, and drag a divider across the page to compare. Set all pages to A4 or Letter.
- **Spreadsheet to PDF.** Excel and CSV with a choice of sheet, three table styles, title, page numbers, and a preview of the real pages.
- Search with `Ctrl K` or `⌘ K` in English or Indonesian (`kompres`, `tanda tangan`).
- Dark and light themes, a layout for one-handed use on a phone.
- Installable, and every page opens without a connection.
- Guest mode by default. Sign-in with email, and with Google where the Supabase project has it switched on. A guest never contacts the account server, except to load the sign-in form.

## How a PDF gets smaller

Many compressors turn every page into a picture, and the text is gone. This one tries the gentle ways first and stops as soon as the size is reached:

1. Drop objects that nothing points to, and pack the structure. Nothing visible changes.
2. Draw the pictures inside the pages again, each at the resolution it really has on the page, found by reading the page instructions. Text and drawings stay as they are. For a file size, a search over ten steps finds the best quality that fits.
3. Only if that is not enough, and only if allowed: turn the pages into pictures. The result says so.

Limits are counted as 1 KB = 1,000 bytes, so a file passes portals that count that way and those that count 1,024. PDFs that are encrypted can only take step 3. A digital signature does not survive, and the app says that too.

## How a table is set

Hidden sheets, rows and columns are left out. The row with the names of the columns is guessed and repeated on every page. The print shrinks from 9 to 8 points, then long text wraps, then the print shrinks to 5.5 points, and only then do columns move to further pages. Numbers and short dates can be written as `1,234.50` and `12/31/26`, or as `1.234,50` and `31/12/2026`. Paper sizes include F4 (215 by 330 mm), the everyday size in Indonesia.

SheetJS comes from the npm mirror [`@e965/xlsx`](https://www.npmjs.com/package/@e965/xlsx) (0.20.3), because the `xlsx` package on npm stopped at 0.18.5, which has known security holes.

## How a scan is made

| Step | Where | Method |
|---|---|---|
| Find the page | [`detect.ts`](src/lib/scan/detect.ts) | Otsu threshold, largest bright region, its outermost points along the diagonals |
| Straighten it | [`geometry.ts`](src/lib/scan/geometry.ts), [`pixels.ts`](src/lib/scan/pixels.ts) | Homography from four point pairs, inverse mapping with bilinear interpolation |
| Get the proportions right | [`geometry.ts`](src/lib/scan/geometry.ts) | Focal length and aspect ratio from the vanishing points (Zhang and He, 2007) |
| Remove shadows | [`pixels.ts`](src/lib/scan/pixels.ts) | Paper brightness from local 90th percentiles. Every pixel is divided by it |
| Black and white | [`pixels.ts`](src/lib/scan/pixels.ts) | Adaptive threshold on running sums (Bradley and Roth, 2007). For writing only: portraits lose their shades |

All of it runs in a Web Worker. Page detection needs a light page on a darker surface. Where it finds none, the corners are set by hand.

## Good to know

- A placed signature is a **picture** of a signature. It is not a certified electronic signature, such as those of a PSrE in Indonesia.
- A watermark in a PDF discourages misuse and does not prevent it. "Burn it in" turns pages into pictures, which makes removal much harder.
- Nobody can recover a lost password. Unlocking needs the password, and the app does not try to guess one.
- Changing a PDF ends the validity of a certified digital signature inside it. The cleaner says so when it finds one.

## Run it

You need Node.js 22 or later.

```bash
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests, and the migrations with their policies on an embedded Postgres
npm run lint && npm run typecheck
npm run build && npm start   # the service worker exists only in this build
```

Every push to `main` runs lint, types, tests and a production build in [GitHub Actions](.github/workflows/ci.yml). Vercel deploys the same commit.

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

Next.js 15 (App Router, all pages static), React 19, TypeScript in strict mode, Tailwind CSS 4, Radix UI in the shadcn/ui style, Framer Motion, dnd kit, Zustand, pdf-lib, pdf.js, qpdf (WebAssembly), jsPDF with AutoTable, SheetJS, Papa Parse, JSZip, Supabase, Vitest with PGlite.

## Author

Designed and built by **Andi Bachdar Dachlan Daimina**: [portfolio](https://andi-bachdar-dd.vercel.app), [LinkedIn](https://www.linkedin.com/in/andi-bachdar-dd-62084a380), [GitHub](https://github.com/ANDI-BACHDAR-DD). Built with the assistance of Claude (Anthropic).

The watermark font is a subset of [Inter](https://github.com/rsms/inter), under the [SIL Open Font License](assets/fonts/OFL.txt).
