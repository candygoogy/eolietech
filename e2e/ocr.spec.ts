import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { isConsoleError } from "./console.ts";

/**
 * Image to text (OCR): the page starts as the drop well only, shows the first-run download size,
 * reads real text with Tesseract (English and Italian), turns a scanned PDF into a searchable one
 * (keeping a page that already has text), stops on request, and never talks to another origin.
 * Fixtures: e2e/fixtures/document/ocr/ (made by make-fixtures.mjs there).
 *
 * Under `astro dev` there are no _headers, so every HTML and JS response gets the production CSP
 * and COEP here when it has none: the Tesseract worker, its core and the language data must load
 * under exactly those rules. Against `npm run preview` the real headers are already present.
 */
const FIXTURES = path.join(path.dirname(fileURLToPath(import.meta.url)), "fixtures");
const fixture = (name: string) => path.join(FIXTURES, name);

const CSP =
  "default-src 'self'; connect-src 'self'; script-src 'self' 'wasm-unsafe-eval'; frame-src 'none'; worker-src 'self' blob:; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";

/** Model OCR runs; the first one also downloads and compiles the engine. */
test.setTimeout(240_000);

/** Fills in the production headers where missing; returns the URLs that went through the route. */
async function enforceHeaders(context: BrowserContext, origin: string): Promise<string[]> {
  const routed: string[] = [];
  await context.route(
    (url) => url.origin === origin,
    async (route) => {
      routed.push(route.request().url());
      const response = await route.fetch();
      const headers = response.headers();
      const type = headers["content-type"] ?? "";
      if (!headers["content-security-policy"] && /html|javascript/.test(type)) {
        headers["content-security-policy"] = CSP;
        headers["cross-origin-embedder-policy"] = "require-corp";
        headers["cross-origin-opener-policy"] = "same-origin";
      }
      await route.fulfill({ response, headers });
    },
  );
  return routed;
}

async function watch(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  // Only locally: a deployed site sends its own headers, and routing remote pages through route.fetch
  // stops Firefox from mounting the tool.
  const local = new URL(baseURL).hostname === "localhost";
  const routed = local ? await enforceHeaders(page.context(), origin) : [];
  const requests: { url: string; method: string }[] = [];
  const errors: string[] = [];
  page.context().on("request", (r) => requests.push({ url: r.url(), method: r.method() }));
  page.on("console", (m) => {
    if (isConsoleError(m)) errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  return {
    requests,
    routed,
    assertPrivate() {
      const offOrigin = requests.filter((r) => !/^(data|blob):/.test(r.url) && new URL(r.url).origin !== origin);
      expect(offOrigin, "requests to other origins").toEqual([]);
      expect(requests.filter((r) => r.method !== "GET"), "non-GET requests").toEqual([]);
      // Under astro dev, the enforced CSP also blocks Vite's own inline styles and HMR socket.
      const dev = requests.some((r) => r.url.includes("/@vite/client"));
      const devNoise = /Applying inline style violates|blocked an inline style|WebSocket connection to 'ws:|\[vite\]|Failed to send error to Vite server/;
      const real = errors.filter((e) => !/favicon/i.test(e) && !(dev && devNoise.test(e)));
      expect(real, "console errors / CSP violations").toEqual([]);
    },
  };
}

async function download(page: Page, button: Locator) {
  const [dl] = await Promise.all([page.waitForEvent("download"), button.click()]);
  const file = await dl.path();
  expect(file).toBeTruthy();
  return { name: dl.suggestedFilename(), bytes: await readFile(file!) };
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(page.locator("[data-tool-root][data-mounted]")).toBeAttached();
}

const upload = (page: Page, names: string[]) => page.locator('.tool-drop input[type="file"]').setInputFiles(names.map(fixture));

/** Text of every page of a PDF, extracted with PDF.js in the test runner. */
async function pdfText(bytes: Buffer): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false, verbosity: 0 }).promise;
  const pages: string[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const content = await (await doc.getPage(n)).getTextContent();
    pages.push(content.items.map((i) => ("str" in i ? i.str + (i.hasEOL ? "\n" : " ") : "")).join(""));
  }
  await doc.loadingTask.destroy();
  return pages;
}

test("/image-to-text/ reads English text from a screenshot, same-origin only", async ({ page, baseURL }) => {
  const w = await watch(page, baseURL!);
  await open(page, "/image-to-text/");
  // Only the drop well until files are added.
  await expect(page.locator(".tool--ocr > :not([hidden]):not(:empty)")).toHaveCount(1);
  await expect(page.getByLabel("Language of the text")).toBeHidden();

  await upload(page, ["document/ocr/english.png"]);
  await expect(page.getByLabel("Language of the text")).toHaveValue("eng");
  await expect(page.locator(".tool--ocr").getByText(/The first time, your browser downloads .* \(\d+(\.\d)? MB\)/)).toBeVisible();
  await expect(page.getByLabel("Also read pages that already have text")).toBeHidden();
  // Nothing of the engine is fetched before the click.
  expect(w.requests.filter((r) => /tesseract|\.traineddata/.test(r.url))).toEqual([]);

  await page.getByRole("button", { name: "Read text from 1 file" }).click();
  const row = page.locator(".tool-item").first();
  await expect(row).toHaveAttribute("data-state", "done", { timeout: 200_000 });
  const text = row.getByRole("region", { name: "Text from english.png" });
  await expect(text).toContainText("Invoice number 4821");
  await expect(text).toContainText("quick brown fox jumps over the lazy dog");
  await expect(page.locator(".tool-note[role=status]")).toHaveText("Text from 1 file ready.");
  await expect(page.locator(".tool--ocr").getByText(/The first time/)).toBeHidden();

  const txt = await download(page, row.getByRole("button", { name: "Download .txt: english.png" }));
  expect(txt.name).toBe("english.txt");
  expect(txt.bytes.toString("utf8")).toContain("Payment due within thirty days.");

  const loaded = w.requests.map((r) => new URL(r.url).pathname);
  expect(loaded.some((p) => /\/tessdata\/[0-9a-f]{12}\/eng\.traineddata$/.test(p))).toBe(true);
  expect(loaded.some((p) => /ita\.traineddata/.test(p))).toBe(false);
  expect(loaded.some((p) => /tesseract-core-(relaxedsimd-|simd-)?lstm(\.[\w-]+)?\.wasm$/.test(p))).toBe(true);
  // The worker entry and the scripts it imports were served with the production headers too.
  if (new URL(baseURL!).hostname === "localhost") {
    expect(w.routed.some((u) => /tess-worker[^/]*\.js/.test(u))).toBe(true);
    expect(w.routed.some((u) => /worker\.min[^/]*\.js/.test(u))).toBe(true);
  }
  w.assertPrivate();
});

test("/it/estrarre-testo-da-immagine/ reads Italian accents and points HEIC to the converter", async ({ page, baseURL }) => {
  const w = await watch(page, baseURL!);
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, "/it/estrarre-testo-da-immagine/");
  await upload(page, ["document/ocr/italian.png", "image/sample.heic"]);
  await expect(page.getByLabel("Lingua del testo")).toHaveValue("ita");
  const rows = page.locator(".tool-item");
  await expect(rows.nth(1)).toHaveAttribute("data-state", "error");
  await expect(rows.nth(1).getByRole("link", { name: "da HEIC a JPG" })).toHaveAttribute("href", "/it/heic-in-jpg/");

  await page.getByRole("button", { name: "Leggi il testo di 1 file" }).click();
  await expect(rows.nth(0)).toHaveAttribute("data-state", "done", { timeout: 200_000 });
  const text = rows.nth(0).getByRole("region", { name: "Testo di italian.png" });
  await expect(text).toContainText("Fattura numero 4821");
  await expect(text).toContainText("Perché la città è più bella di sera?");
  await expect(page.locator(".tool-note[role=status]")).toContainText("Testo di 1 file pronto.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  w.assertPrivate();
});

test("/ocr-pdf/ makes a scanned PDF searchable and keeps a page that already has text", async ({ page, baseURL }) => {
  const w = await watch(page, baseURL!);
  await open(page, "/ocr-pdf/");
  await expect(page.getByText("Drop a scanned PDF here, or choose one")).toBeVisible();
  await upload(page, ["document/ocr/scan.pdf"]);
  await expect(page.getByLabel("Also read pages that already have text")).not.toBeChecked();
  await page.getByRole("button", { name: "Read text from 1 file" }).click();

  const row = page.locator(".tool-item").first();
  await expect(row).toHaveAttribute("data-state", "done", { timeout: 200_000 });
  await expect(row).toContainText("Page 2 already had text, so it was kept as it is");
  const text = row.getByRole("region", { name: "Text from scan.pdf" });
  await expect(text).toContainText("[Page 1]");
  await expect(text).toContainText("quick brown fox");
  await expect(text).toContainText("Already searchable page");
  await expect(row.getByRole("img", { name: "Original from scan.pdf" })).toBeVisible();
  await row.getByRole("button", { name: "Next page" }).click();
  await expect(row.getByRole("button", { name: "Previous page" })).toBeEnabled();
  await expect(row.getByRole("img", { name: "Original from scan.pdf" })).toBeVisible();
  await row.getByRole("textbox").fill("Corrected text");
  const corrected = await download(page, row.getByRole("button", { name: "Download .txt: scan.pdf" }));
  expect(corrected.bytes.toString("utf8")).toBe("Corrected text\n");

  const pdf = await download(page, row.getByRole("button", { name: "Download searchable PDF: scan.pdf" }));
  expect(pdf.name).toBe("scan-ocr.pdf");
  const pages = await pdfText(pdf.bytes);
  expect(pages).toHaveLength(2);
  expect(pages[0]).toContain("Invoice number 4821");
  expect(pages[0]).toContain("quick brown fox jumps over the lazy dog");
  expect(pages[1]).toContain("Already searchable page");
  w.assertPrivate();
});

test("/screenshot-to-text/ reads only the selected lines and exports corrections per file", async ({ page, baseURL }) => {
  const w = await watch(page, baseURL!);
  await open(page, "/screenshot-to-text/");
  await expect(page.locator(".tool-drop__hint")).toContainText("Ctrl+V (Cmd+V on Mac)");
  const bytes = await readFile(fixture("document/ocr/english.png"));
  await page.evaluate((data) => {
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([Uint8Array.from(data)], "pasted.png", { type: "image/png" }));
    // Firefox clears files on synthetic ClipboardEvents. Give the event its own data.
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: clipboardData });
    document.body.dispatchEvent(paste);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (value: string) => { document.body.dataset.copied = value; } },
    });
  }, [...bytes]);
  const rows = page.locator(".tool-item");
  const first = rows.first();
  await expect(first).toContainText("pasted.png");
  await upload(page, ["document/ocr/english.png"]);
  const stage = first.locator(".ocr-stage canvas");
  await expect(stage).toBeVisible();
  const bottom = first.getByRole("spinbutton", { name: "Bottom" });
  await bottom.fill("120");
  await bottom.press("ArrowUp");
  await expect(bottom).toHaveValue("121");
  await first.getByRole("button", { name: "Whole image" }).click();
  await expect(first.locator(".ocr-selection")).toBeHidden();
  await stage.scrollIntoViewIfNeeded();
  const box = (await stage.boundingBox())!;
  await page.mouse.move(box.x + 3, box.y + 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 3, box.y + box.height * 0.6, { steps: 6 });
  await page.mouse.up();
  await expect(first.locator(".ocr-selection")).toBeVisible();
  await page.getByRole("button", { name: "Read text from 2 files" }).click();
  await expect(page.locator('.tool-item[data-state="done"]')).toHaveCount(2, { timeout: 200_000 });
  const text = first.getByRole("textbox");
  await expect(first.getByRole("img", { name: "Original from pasted.png" })).toBeVisible();
  await expect(text).toHaveValue(/Invoice number 4821/);
  await expect(text).not.toHaveValue(/Payment due/);
  await expect(rows.nth(1).getByRole("textbox")).toHaveValue(/Payment due/);
  const original = await text.inputValue();
  await text.fill("Invoice corrected: è");
  await text.press("Control+z");
  await expect(text).toHaveValue(original);
  await first.getByRole("button", { name: "Redo" }).click();
  await expect(text).toHaveValue("Invoice corrected: è");
  await first.getByRole("button", { name: "Copy text: pasted.png" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-copied", "Invoice corrected: è");
  const txt = await download(page, first.getByRole("button", { name: "Download .txt: pasted.png" }));
  expect(txt.bytes.toString("utf8")).toBe("Invoice corrected: è\n");
  const zip = await download(page, page.getByRole("button", { name: "Download all (.zip)" }));
  expect(zip.bytes.includes(txt.bytes)).toBe(true);
  expect(zip.bytes.includes(Buffer.from("Payment due"))).toBe(true);
  await page.getByRole("button", { name: "Start over" }).click();
  await expect(rows).toHaveCount(0);
  await upload(page, ["document/ocr/english.png"]);
  await expect(first.getByRole("button", { name: "Whole image" })).toBeDisabled();
  await expect(first.getByRole("textbox")).toHaveCount(0);
  w.assertPrivate();
});

test("/image-to-text/ stops on request and can start again", async ({ page, baseURL }) => {
  const w = await watch(page, baseURL!);
  await open(page, "/image-to-text/");
  await upload(page, ["document/ocr/english.png"]);
  await page.getByRole("button", { name: "Read text from 1 file" }).click();
  await page.getByRole("button", { name: "Stop" }).click();
  await expect(page.locator(".tool-note[role=status]")).toContainText("Stopped.");
  const row = page.locator(".tool-item").first();
  await expect(row).toHaveAttribute("data-state", "pending");
  await page.getByRole("button", { name: "Read text from 1 file" }).click();
  await expect(row).toHaveAttribute("data-state", "done", { timeout: 200_000 });
  await expect(row.getByRole("region", { name: "Text from english.png" })).toContainText("4821");
  w.assertPrivate();
});
