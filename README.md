# Eolietech

**Free tools for images, PDFs and audio that run in your browser. Your files never leave your
device, and you can check that yourself.**

[eolietech.com](https://eolietech.com) · [all tools](https://eolietech.com/tools/) ·
[how to verify](https://eolietech.com/security/) · in English and [Italian](https://eolietech.com/it/)

[![CI](https://github.com/candygoogy/eolietech/actions/workflows/ci.yml/badge.svg)](https://github.com/candygoogy/eolietech/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/license-AGPL--3.0-blue)](LICENSE)

[![The Eolietech home page: "Your files never leave your device." A postcard of Stromboli stamped "not sent" and a PDF clipped beside it.](.github/readme/home.png)](https://eolietech.com)

No account, ads, daily limits or added watermarks. Search in either language by task,
format or size. Try `1080 × 1350`, `firma` or `WebP to PNG`.

- **Images** · Compress a batch to a KB limit, convert HEIC to JPG or PNG, resize, crop,
  remove backgrounds and metadata, or cover sensitive details.
- **PDFs** · Merge, split, reorder, compress, redact, fill and sign forms, add page numbers,
  watermarks or passwords, convert between images and PDF, or make scans searchable.
- **Documents** · Open signed `.p7m` files and read Italian e-invoices (FatturaPA).
- **Audio** · Transcribe a recording with Whisper on your device.

### Try it without a personal file

Open [Fill and sign a PDF](https://eolietech.com/sign-pdf/) and choose **Try an example**.
Fill in the museum form, add a date and save a copy. Use **Continue in…** on a compatible
result to open it in another tool. Keep the first tab open until the transfer finishes.
If the browser blocks the new tab, download the result and open it manually.

Six [step-by-step guides](https://eolietech.com/tools/#guides-title) cover application photos,
email attachments, searchable PDFs, photo carousels, hiding personal details and reading signed
invoices. For example, [prepare a photo](https://eolietech.com/guides/photo-for-application/)
([in Italian](https://eolietech.com/it/guide/foto-per-domanda/)) by cropping it, resizing it and
setting a KB limit. Check the final dimensions because a tight limit can reduce them.

If Eolietech saved you a trip to an upload site, a star on this repo helps other people find it.

Copyright (C) 2026 Francesco Basile.

## How the privacy claim works

The tools process files in your browser, often using WebAssembly. To
[continue in another tool](src/lib/result-actions.ts), the page checks the new window, origin
and destination path, then passes the result and its filename through a browser message channel.
The URL contains neither. Downloads and copies opened in other tabs remain separate.

On the image compression, KB limit, resizing and framing pages, **Share settings** copies a link.
It includes [only approved settings](src/lib/settings-link.ts) such as width or quality in the
[URL fragment](https://developer.mozilla.org/en-US/docs/Web/URI/Reference/Fragment) after `#`.
Anyone with the link can see those values. The browser omits the fragment from the page request.
Files, filenames, free text and passwords stay out of the link.

Check the [security headers](public/_headers) with
`curl -sI https://eolietech.com/ | grep -i content-security-policy`.
[`connect-src 'self'`](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Content-Security-Policy/connect-src)
restricts requests such as fetch and XHR to the same origin. It still permits requests to
eolietech.com. The [Worker](src/worker/index.ts) serves a health check and the Pro waitlist.
Only the waitlist pages (`/pricing/` and `/it/prezzi/`) load Cloudflare Turnstile.

[Watch the Network panel](https://eolietech.com/security/) while processing a test file.
You may see code, language data or models download. Check that no request carries your file.
Then disconnect and repeat the same operation in that tab with the same format and settings.
Switching formats or tools can require another download.

### Open the tools offline

In a supported browser, open [Install & offline](https://eolietech.com/offline/), choose
**Download tools** and wait for **Ready offline**. You can then close the tab and reopen the
site offline in the same browser. Installing a shortcut is optional. The download includes
guides and English and Italian OCR data. Background removal and transcription also need their
models, available separately on that page. The waitlist needs a connection.

The [build](scripts/offline-assets.mjs) lists static assets and their hashes. The
[downloader](src/lib/offline.ts) verifies them and registers a [service worker](public/sw.js)
on request. The offline copy excludes your files, results and edit history. Browsers can
evict cached data. Return to the offline page to update or remove the tools and manage models
separately. Removing models also clears copies saved during normal use.

## Tools

The [registry](src/tools/registry.ts) has 24 live tools and 37 additional variants in each language.

- **Images** · Compare the original with the compressed result and zoom in before downloading.
  [Crop](https://eolietech.com/crop-image-for-instagram/) to 1080 × 1350 px or
  [fit the whole photo](https://eolietech.com/fit-image-to-4-5/) in that frame. The
  [profile preset](https://eolietech.com/resize-profile-picture/) adds room for a circular
  crop. Its round preview leaves the downloaded square unchanged.
- **Forms** · Supported AcroForm text fields, checkboxes, radio buttons and single-choice lists stay
  editable. On a scan, place multiline text, marks, dates or a drawn or photographed signature as
  images. This creates no digital signature. Use another editor for XFA forms or digitally signed PDFs.
- **OCR** · Select part of an image or review scanned pages alongside the extracted text. Corrections
  apply to copied text and `.txt` downloads, including those in a ZIP. The
  [searchable PDF](https://eolietech.com/ocr-pdf/) retains its original OCR layer.
- **Undo and redo** · Step back through crops, redaction boxes, PDF page edits, form changes and OCR
  corrections in the current editor. Save your result before leaving the page.

| Tool | URL | Main libraries |
|---|---|---|
| Compress images | `/compress-image/` | jSquash codecs (`@jsquash/jpeg` MozJPEG, `@jsquash/png`, `@jsquash/oxipng`, `@jsquash/webp`, `@jsquash/avif`, `@jsquash/resize`) |
| Compress to a size in KB | `/compress-image-to-kb/` | jSquash MozJPEG and WebP encoders, searching quality (then scale) until the file fits under the target |
| HEIC to JPG | `/heic-to-jpg/` | `heic-to` (libheif, its CSP build), then jSquash MozJPEG or OxiPNG to encode |
| Resize images | `/resize-image/` | jSquash codecs and `@jsquash/resize` (Lanczos3), shared with Compress images |
| Crop image | `/crop-image/` | jSquash codecs and optional resizing in a Web Worker |
| Fit an image | `/make-image-square/` | jSquash codecs and `@jsquash/resize` for solid, transparent or blurred frames |
| Redact an image | `/redact-image/` | jSquash codecs; black boxes, blur and pixelation are applied to the full-resolution pixels in a Web Worker |
| Remove EXIF data | `/remove-exif/` | None: JPEG, PNG and WebP metadata is removed by rewriting the file's own segments, so the image data is never re-encoded |
| Merge PDF | `/merge-pdf/` | `pdf-lib` |
| Split PDF | `/split-pdf/` | `pdf-lib` |
| Organize PDF | `/organize-pdf/` | `pdf-lib`, plus `pdfjs-dist` for page thumbnails |
| Compress PDF | `/compress-pdf/` | Ghostscript compiled to WebAssembly (`@okathira/ghostpdl-wasm`, AGPL-3.0) |
| JPG to PDF | `/jpg-to-pdf/` | `pdf-lib` (JPG and PNG embedded as they are); jSquash and `heic-to` to decode other formats |
| PDF to JPG | `/pdf-to-jpg/` | `pdfjs-dist` to render pages, jSquash MozJPEG or OxiPNG to encode, `client-zip` |
| Redact PDF | `/redact-pdf/` | `pdfjs-dist` to render and search pages; redacted pages are rebuilt as images with `pdf-lib`, so the text under the boxes is gone, not covered |
| PDF password | `/protect-pdf/`, `/unlock-pdf/` | qpdf 12 compiled to WebAssembly (`@neslinesli93/qpdf-wasm`, ISC; qpdf is Apache-2.0): AES-256 encryption and decryption without rewriting the pages |
| Add page numbers | `/add-page-numbers-to-pdf/` | `pdf-lib` (standard Helvetica font) on the original file; `pdfjs-dist` for the preview |
| Add a watermark | `/add-watermark-to-pdf/` | `pdf-lib` (text in standard fonts, or an embedded PNG/JPG logo, with opacity) on the original file; `pdfjs-dist` for the preview |
| Fill and sign a PDF | `/sign-pdf/` | `pdf-lib` for form fields and image placements, `pdfjs-dist` for page previews |
| Image to text (OCR) | `/image-to-text/` | Tesseract compiled to WebAssembly (`tesseract.js`, `tesseract.js-core`, Apache-2.0) with English and Italian `tessdata_fast` models, served from this site |
| Open P7M files | `/open-p7m-file/` | None: the CMS (PKCS#7) container is read with a small DER parser and the signature is checked with the browser's Web Crypto API |
| Italian e-invoice viewer | `/fatturapa-viewer/` | The browser's `DOMParser` to read FatturaPA XML; `pdf-lib` for the PDF copy; `client-zip` |
| Remove background | `/remove-background/` | BiRefNet lite (512x512, fp16 ONNX) on ONNX Runtime Web (`onnxruntime-web`, installed as a dependency of `@huggingface/transformers`) |
| Transcribe audio | `/transcribe-audio/` | Whisper base (multilingual ONNX) through `@huggingface/transformers` on ONNX Runtime Web |

The image compressor also has ten conversion pages, which are presets of the same tool:
`/webp-to-png/`, `/webp-to-jpg/`, `/png-to-webp/`, `/jpg-to-webp/`, `/png-to-jpg/`,
`/jpg-to-png/`, `/png-to-avif/`, `/jpg-to-avif/`, `/avif-to-jpg/` and `/avif-to-png/`.

When a tool produces several files, `client-zip` builds the zip in the browser. The two AI tools use
WebGPU when the browser has WebGPU, JSPI and a hardware adapter with fp16 shaders; everywhere
else they run on WebAssembly (`src/tools/ai-shared/backend.ts`).

## AI models

The model files are not in this repository. `scripts/fetch-models.mjs` runs before `astro dev` and
`astro build` (see the `dev` and `build` scripts in `package.json`) and:

1. reads `src/tools/ai-shared/models.json`, which pins each file by Hugging Face repo, commit
   revision, path, size and sha256 (`studioludens/birefnet-lite-512` and
   `onnx-community/whisper-base`, both MIT);
2. downloads each file from huggingface.co at that exact revision and fails if the size or sha256
   doesn't match;
3. splits each file into chunks smaller than the 25 MiB per-file limit of Cloudflare static assets
   (20 MiB chunks today) and writes them to `public/models/<id>/` with a `manifest.json`.

`public/models/` is gitignored. A model that is already on disk with matching chunks is left alone
and needs no network, so only the first run downloads (about 210 MiB for both models). In the
browser, `src/tools/ai-shared/model-files.ts` fetches the chunks from eolietech.com, checks each
chunk's sha256 again and reuses cached chunks when storage is available. Model
credits and licences are in [NOTICE](NOTICE).

## Stack

- [Astro](https://astro.build) static site with plain-TypeScript tool islands (`src/tools/<id>/client.ts`)
- One [Hono](https://hono.dev) Worker for `/api/*` (`src/worker/`), deployed with static assets on Cloudflare Workers
- Tool registry: `src/tools/registry.ts`. Page copy: `src/tools/<id>/content[.<variant>].<locale>.md`
- English at the root, Italian under `/it/`: site strings in `src/i18n/<locale>.json`, page slugs in
  `src/i18n/routes.ts`, page layouts in `src/views/` (each rendered by a thin file per locale in `src/pages/`).
  A new tool needs its slug and content file in both languages and `npm run og`; the unit tests fail until
  they exist. `public/_headers` needs no per-page entry (cross-origin isolation is site-wide; Cloudflare allows
  only 100 rules).
- A tool's own stylesheet is not imported as CSS: its `client.ts` exports the URL
  (`export { default as styles } from "./x.css?url"`) and `src/lib/tool-mount.ts` links it before mounting,
  so each tool page loads only its own CSS.

## Development

Use Node 24.16.0 from [`.node-version`](.node-version) to match CI. The first dev server or build
downloads the models above and about 6.5 MiB of [OCR language data](src/tools/ocr/tessdata.json)
from GitHub.
For offline testing, use `npm run preview`. Only the build generates `offline-assets.json`.

```sh
npm ci
cp .dev.vars.example .dev.vars   # Turnstile test secret for local dev

npm run dev          # Astro dev server (proxies /api to :8787)
npm run dev:api      # wrangler dev (Worker + local D1); run `npm run build` first for assets
npm run preview      # production-shaped: astro build + wrangler dev on :8787
npm run typecheck    # astro check + Worker tsc
npm test             # Vitest unit and Worker tests
npx playwright install chromium firefox webkit  # once before the browser tests
npm run test:e2e     # Playwright tests (chromium, firefox, webkit) against `npm run preview`
npm run build:ci     # typecheck + unit and Worker tests + build
npm run og           # render the Open Graph images in public/og/*.png (scripts/og.mjs, Playwright Chromium)
```

Tools marked `status: "planned"` in the registry get no page. To build every tool page locally
(for development only), set `EOLIETECH_ALL_TOOLS=1`.

## Testing

- `npm test` runs vitest in two projects: `unit` (the registry contract and the tools' pure logic,
  in happy-dom) and `worker` (the waitlist API inside workerd, with the D1 migrations applied and
  Turnstile's always-pass test secret).
- `npm run typecheck` runs `astro check` and `tsc` on the Worker.
- `npm run test:e2e` runs Playwright in Chromium, Firefox and WebKit against `npm run preview` on
  port 8787. Playwright starts the preview itself, or reuses one that is already running (outside
  CI). Playwright's WebKit on Windows lacks `OffscreenCanvas` in workers and `SharedArrayBuffer`, so
  the few specs that need them skip in WebKit; it is a stand-in for Safari, not a replacement for a
  real iPhone or Mac.
- GitHub Actions (`.github/workflows/ci.yml`) runs typecheck, unit and Worker tests and a build on every push
  and pull request to `main`.

Check tools on the production build (`npm run preview`), not only in `astro dev`. The dev server
sends none of the headers in `public/_headers`, and the tool pages depend on them: COOP and COEP
make the pages cross-origin isolated (needed for multi-threaded WebAssembly), and the workers in
`/_astro/` must carry COEP too or Chromium refuses to start them. Problems with either only show up
in the production build.

## Contributing

Issues are welcome: bug reports, files a tool handles badly, ideas for new tools. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the rules a change has to keep, and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Code contributions from outside need a signed [Contributor License Agreement](CLA.md) before they
can be merged. You keep the copyright in your work, and your code stays available under the AGPL;
the CLA lets the project also offer it under other licences. On your first pull request a bot posts
a link: sign once and it covers your later pull requests too. For a large change, please open an
issue first.

For security reports, see [SECURITY.md](SECURITY.md). For anything else, write to info@eolietech.com.

## License

The code is licensed under the [GNU AGPL v3.0](LICENSE). The Eolietech name, logo, site copy and
design are all rights reserved; see [TRADEMARK.md](TRADEMARK.md).
