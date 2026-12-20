# Contributing to Eolietech

Thanks for helping. Issues are the easiest way in: bug reports, files a tool handles badly, ideas
for new tools. Code is welcome too, with the conditions below.

## Reporting a bug

Open an issue with the bug form. Include the tool’s page address, browser, device, what you did
and what happened. For a transfer, include both tool names. For an offline issue, say whether
you kept the tab open or reopened a saved copy. Check any settings after `#` before posting a link.

**Never attach a personal file.** If a file triggers the bug, try to make a harmless one that does
the same (a blank PDF, a photo of a wall), or describe the file: format, size, pixel or page count,
where it came from (an iPhone, a scanner, an e-invoicing portal).

Security problems go to [SECURITY.md](SECURITY.md), not to a public issue.

## Before you write code

- For anything larger than a small fix, open an issue first so we can agree on the approach.
- Outside contributions need a signed [Contributor License Agreement](CLA.md). You keep the
  copyright and your code stays under the AGPL; a bot posts the link on your first pull request.
- The Eolietech name, logo, copy and design are not covered by the code licence: see
  [TRADEMARK.md](TRADEMARK.md).

## The rules a change has to keep

1. **Files never leave the device.** No tool may send a file, or anything read from a file, to any
   server, including eolietech.com. The CSP in `public/_headers` (`connect-src 'self'`) still
   permits same-origin requests. No analytics, trackers or third-party scripts on tool pages.
2. **No inline scripts or styles.** The CSP forbids them; Astro is configured not to emit them.
3. **Both languages.** Every user-facing string exists in English and Italian (`src/i18n/*.json`
   and each tool's `content[.<variant>].<locale>.md`). Italian addresses the reader with "tu".
4. **Copy style.** Plain and specific. No em dashes or en dashes in site copy, in either language.
5. **No new dependency** without discussing it in an issue first.

## Setting up

Follow [Development](README.md#development) to install dependencies and Playwright browsers.
Use `npm run preview` for a production build on port 8787.

## Changing a tool

- Keep tool slugs, limits, variants and the `updated` date in [the registry](src/tools/registry.ts)
  in sync with the tool. Add content in both languages and run `npm run og` for new pages or
  changed headings. Include the affected cards from `public/og/`.
- Check [search aliases](src/lib/tool-search-index.ts) and [guide steps](src/lib/guides.ts)
  when changing a task or preset. Use generated data or a public fixture for [examples](src/lib/examples.ts).
- Keep transfers in memory. [Result actions](src/lib/result-actions.ts) filter destinations by
  type and size and check the receiving window, origin and path. Test a blocked pop-up as well
  as a successful transfer. The original download should remain available.
- Register only non-sensitive controls for [settings links](src/lib/settings-link.ts). Validate
  incoming fragments. Keep filenames, file data, passwords and free text out of URLs.
- Keep edit history in the editor. Only public assets from the [build index](scripts/offline-assets.mjs)
  belong in offline downloads. If storage or network behaviour changes, update the privacy and
  security pages in both languages.

## Checks before a pull request

```sh
npm run typecheck
npm test
npm run test:e2e   # Chromium, Firefox and WebKit against npm run preview
```

Add or update a test for the behaviour you changed: usually one or two targeted unit tests next to
the code (`*.test.ts`), and an e2e assertion if the change is visible in a tool. Check tool changes
in the production build with the headers from `public/_headers`. For offline changes, test a new
tab after downloading the tools and disconnecting. Check that removing the offline copy works too.
See [the offline test](e2e/offline.spec.ts).

Keep pull requests focused on one change, and describe what you tested.
