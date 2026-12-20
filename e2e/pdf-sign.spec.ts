import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef } from "pdf-lib";

/**
 * Sign PDF: draw or upload a signature, place it (and the date) on a page, save, and check the result
 * with pdf-lib: same pages, images only where they were placed. Nothing may leave the origin.
 * Fixtures: e2e/fixtures/pdf/two-pages.pdf, e2e/fixtures/pdf/sign/signature-photo.png (blue ink on off-white paper).
 */
const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/pdf/${name}`, import.meta.url));

function watchNetwork(page: Page, baseURL: string) {
  const origin = new URL(baseURL).origin;
  const offending: string[] = [];
  page.on("request", (req) => {
    const url = new URL(req.url());
    if (url.protocol === "data:") return;
    const reqOrigin = url.protocol === "blob:" ? new URL(url.pathname).origin : url.origin;
    if (reqOrigin !== origin) offending.push(`cross-origin ${req.method()} ${req.url()}`);
    if (req.method() !== "GET" && req.method() !== "HEAD") offending.push(`${req.method()} ${req.url()}`);
  });
  return offending;
}

async function download(page: Page, trigger: Locator) {
  const [dl] = await Promise.all([page.waitForEvent("download"), trigger.click()]);
  return { name: dl.suggestedFilename(), bytes: await readFile(await dl.path()) };
}

async function openTool(page: Page, path: string) {
  await page.goto(path);
  const root = page.locator("[data-tool-root][data-mounted='true']");
  await expect(root).toBeVisible();
  await root.locator(".tool-drop input[type=file]").setInputFiles(fixture("two-pages.pdf"));
  await expect(root.locator(".sign-sheet canvas")).toBeVisible();
  return root;
}

/** A signature-like zigzag drawn with the mouse across the pad. */
async function drawSignature(page: Page, root: Locator) {
  const pad = root.locator(".sign-pad__canvas");
  await pad.scrollIntoViewIfNeeded();
  const box = (await pad.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.6);
  await page.mouse.down();
  for (let i = 1; i <= 24; i++) {
    await page.mouse.move(box.x + box.width * (0.15 + i * 0.028), box.y + box.height * (i % 2 ? 0.35 : 0.65), { steps: 3 });
  }
  await page.mouse.up();
}

/** Click the displayed page at a fraction of its width and height. */
async function clickPage(root: Locator, fx: number, fy: number) {
  const layer = root.locator(".sign-layer");
  const box = (await layer.boundingBox())!;
  await layer.click({ position: { x: box.width * fx, y: box.height * fy } });
}

/** Distinct image XObjects on a page (0-based). */
async function pageImages(bytes: Buffer, index: number) {
  const doc = await PDFDocument.load(bytes);
  const xobjects = doc.getPage(index).node.Resources()?.lookupMaybe(PDFName.of("XObject"), PDFDict);
  const refs = new Map((xobjects?.values() ?? []).map((v) => [v.toString(), v as PDFRef]));
  const images = [...refs.values()]
    .map((ref) => doc.context.lookup(ref))
    .filter((s): s is PDFRawStream => s instanceof PDFRawStream && s.dict.get(PDFName.of("Subtype")) === PDFName.of("Image"));
  return { pages: doc.getPageCount(), images };
}

test("/sign-pdf/ draws a signature, places it and the date on page 2, and saves", async ({ page, baseURL }) => {
  const offending = watchNetwork(page, baseURL!);
  const root = await openTool(page, "/sign-pdf/");
  await expect(root.getByText(/two-pages\.pdf: 2 pages/)).toBeVisible();
  const text = root.getByRole("radio", { name: "Text" });
  const signature = root.getByRole("radio", { name: "Signature" });
  const pad = root.locator(".sign-pad__canvas");
  await expect(root.locator(".sign-arm .sign-seg__option")).toHaveText(["Text", "Signature", "Date", "Checkmark", "Cross"]);
  await expect(text).toBeChecked();
  await expect(pad).toBeHidden();
  await expect(root.getByLabel("Date format")).toBeHidden();
  await text.press("ArrowRight");
  await expect(signature).toBeChecked();
  await expect(pad).toBeVisible();
  await drawSignature(page, root);
  await signature.press("ArrowLeft");
  await expect(pad).toBeHidden();
  await text.press("ArrowRight");
  await expect(root.getByRole("button", { name: "Undo stroke" })).toBeEnabled();

  await root.locator(".sign-nav__select").selectOption({ index: 1 });
  await expect(root.locator(".sign-nav__select")).toHaveValue("1");
  await clickPage(root, 0.5, 0.8);
  const sig = root.locator(".sign-box[data-kind=sig]");
  await expect(sig).toHaveCount(1);
  await expect(sig).toBeFocused();

  // Keyboard: Shift+Right moves it 10 points, Alt+Right makes it 1 point wider.
  const before = await sig.evaluate((el) => [el.style.left, el.style.width]);
  await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.press("Alt+ArrowRight");
  const after = await sig.evaluate((el) => [el.style.left, el.style.width]);
  expect(parseFloat(after[0]!)).toBeGreaterThan(parseFloat(before[0]!));
  expect(parseFloat(after[1]!)).toBeGreaterThan(parseFloat(before[1]!));

  await root.locator(".sign-seg__option", { hasText: "Date" }).click();
  await expect(pad).toBeHidden();
  await expect(root.getByLabel("Date format")).toBeVisible();
  await expect(sig).toHaveAccessibleDescription(/where your signature goes/);
  await clickPage(root, 0.5, 0.6);
  await expect(root.locator(".sign-box[data-kind=date]")).toHaveCount(1);
  await expect(root.locator(".sign-nav__select option").nth(1)).toHaveText("Page 2 of 2, 2 items placed");

  await root.getByRole("button", { name: "Save signed PDF" }).click();
  await expect(root.getByRole("status")).toHaveText(/Done: signed on 1 page/);
  const pdf = await download(page, root.getByRole("button", { name: "Download two-pages-signed.pdf" }));
  expect(pdf.name).toBe("two-pages-signed.pdf");
  expect((await pageImages(pdf.bytes, 0)).images).toHaveLength(0);
  const second = await pageImages(pdf.bytes, 1);
  expect(second.pages).toBe(2);
  // The signature and the date: two images, each with a transparency mask.
  expect(second.images).toHaveLength(2);
  for (const img of second.images) expect(img.dict.get(PDFName.of("SMask"))).toBeTruthy();

  expect(offending).toEqual([]);
});

test("/sign-pdf/ uses a photo of a signature, placed and removed with the keyboard", async ({ page }) => {
  const root = await openTool(page, "/sign-pdf/");
  await root.locator(".sign-seg__option", { hasText: "Signature" }).click();
  await root.locator(".sign-seg__option", { hasText: "Use a photo" }).click();
  await root.locator(".sign-mode input[type=file]").setInputFiles(fixture("sign/signature-photo.png"));
  await expect(root.getByRole("img", { name: "Your signature with the paper removed" })).toBeVisible();
  await root.locator(".sign-seg__option", { hasText: "Text" }).click();
  await expect(root.locator(".sign-photo__preview")).toBeHidden();
  await root.locator(".sign-seg__option", { hasText: "Signature" }).click();
  await expect(root.getByLabel("Remove the paper")).toBeVisible();

  // The paper is gone: the preview's corner pixel is transparent and the ink kept its blue.
  const pixels = await root.locator(".sign-photo__preview").evaluate((c: HTMLCanvasElement) => {
    const g = c.getContext("2d")!;
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let blue = 0;
    for (let i = 0; i < d.length; i += 4) if (d[i + 3]! > 200 && d[i + 2]! > d[i]! + 40) blue++;
    return { corner: d[3], blue, width: c.width, height: c.height };
  });
  expect(pixels.corner).toBe(0);
  expect(pixels.blue).toBeGreaterThan(100);
  // Cropped to the ink, not the whole 360 x 140 photo.
  expect(pixels.width).toBeLessThan(300);

  const add = root.getByRole("button", { name: "Add signature to this page" });
  await add.click();
  const sig = root.locator(".sign-box[data-kind=sig]");
  await expect(sig).toBeFocused();
  await page.keyboard.press("Delete");
  await expect(sig).toHaveCount(0);
  await expect(add).toBeFocused();
  await add.click();
  await expect(sig).toHaveCount(1);

  await root.getByRole("button", { name: "Save signed PDF" }).click();
  const pdf = await download(page, root.getByRole("button", { name: "Download two-pages-signed.pdf" }));
  const first = await pageImages(pdf.bytes, 0);
  expect(first.pages).toBe(2);
  expect(first.images).toHaveLength(1);
  expect((await pageImages(pdf.bytes, 1)).images).toHaveLength(0);
});

test("/sign-pdf/ discards a pending signature photo when starting over", async ({ page }) => {
  const root = await openTool(page, "/sign-pdf/");
  await root.locator(".sign-seg__option", { hasText: "Signature" }).click();
  await root.locator(".sign-seg__option", { hasText: "Use a photo" }).click();
  await page.evaluate(() => {
    const decode = window.createImageBitmap;
    window.createImageBitmap = async (source: ImageBitmapSource) => {
      window.createImageBitmap = decode;
      const bitmap = await window.createImageBitmap(source);
      document.body.dataset.photoDecoded = "true";
      await new Promise<void>((resolve) => window.addEventListener("resume-photo", () => resolve(), { once: true }));
      return bitmap;
    };
  });
  await root.locator(".sign-mode input[type=file]").setInputFiles(fixture("sign/signature-photo.png"));
  await expect(page.locator("body")).toHaveAttribute("data-photo-decoded", "true");
  await root.getByRole("button", { name: "Start over" }).click();
  await root.locator(".tool-drop input[type=file]").setInputFiles(fixture("two-pages.pdf"));
  await expect(root.locator(".sign-sheet canvas")).toBeVisible();
  await expect(root.getByRole("radio", { name: "Text" })).toBeChecked();
  await root.locator(".sign-seg__option", { hasText: "Signature" }).click();
  await root.locator(".sign-seg__option", { hasText: "Use a photo" }).click();
  await page.evaluate(() => {
    window.dispatchEvent(new Event("resume-photo"));
  });
  await expect(root.locator(".sign-photo__preview")).toBeHidden();
  await root.getByRole("button", { name: "Add signature to this page" }).click();
  await expect(root.getByRole("alert")).toHaveText(/Draw your signature/);
});

test("/sign-pdf/ warns about interactive fields and keeps them intact", async ({ page }) => {
  const root = await openTool(page, "/sign-pdf/");
  await expect(root.locator(".sign-form-warning")).toBeHidden();
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([600, 800]);
  const name = doc.getForm().createTextField("name");
  name.setText("Ada");
  name.addToPage(sheet, { x: 200, y: 380, width: 200, height: 40 });
  await root.locator(".tool-drop input[type=file]").setInputFiles({
    name: "form.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()),
  });
  await expect(root.locator(".sign-form-warning")).toContainText("This PDF has interactive fields");
  await expect(root.locator(".sign-sheet canvas")).toBeVisible();
  await root.locator(".sign-field-pin").click();
  await expect(root.getByRole("textbox", { name: "name" })).toBeFocused();
  await clickPage(root, 0.5, 0.55);
  const field = root.getByRole("textbox", { name: "Text to add" });
  await field.fill("A");
  await field.press("Enter");
  const line = root.locator(".sign-box[data-kind=text]");
  const save = root.getByRole("button", { name: "Save filled PDF" });
  await expect(line).toBeFocused();
  for (let i = 0; i < 4; i++) await line.press("Shift+ArrowUp");
  await save.click();
  await expect(root.getByRole("alert")).toContainText("An interactive field on page 1");
  await expect(line).toBeFocused();
  await expect(root.locator(".result-continue")).toHaveCount(0);
  for (let i = 0; i < 4; i++) await line.press("Shift+ArrowDown");
  await expect(root.getByRole("alert")).toHaveCount(0);
  await save.click();
  const pdf = await download(page, root.getByRole("button", { name: "Download form-filled.pdf" }));
  const saved = await PDFDocument.load(pdf.bytes);
  expect(saved.getForm().getTextField("name").getText()).toBe("Ada");
  await root.getByRole("button", { name: "Start over" }).click();
  await expect(root.locator(".sign-form-warning")).toBeHidden();
});

test("/sign-pdf/ edits independent lines across pages and saves without a signature", async ({ page, baseURL }) => {
  const offending = watchNetwork(page, baseURL!);
  const root = await openTool(page, "/sign-pdf/");
  const field = root.getByRole("textbox", { name: "Text to add" });
  const lines = root.locator(".sign-box[data-kind=text]");
  const add = root.getByRole("button", { name: "Add text to this page" });
  const save = root.getByRole("button", { name: "Save filled PDF" });
  await save.click();
  await expect(root.getByRole("alert")).toHaveText(/Place some text/);
  await add.click();
  await field.fill("I");
  await field.press("Enter");
  await expect(lines).toBeFocused();
  await expect(root.getByRole("alert")).toHaveCount(0);
  const initialWidth = await lines.evaluate((el) => parseFloat(el.style.width));
  await lines.press("Alt+ArrowRight");
  expect(await lines.evaluate((el) => parseFloat(el.style.width))).toBeGreaterThan(initialWidth);
  await lines.press("Alt+ArrowLeft");
  expect(await lines.evaluate((el) => parseFloat(el.style.width))).toBeCloseTo(initialWidth);
  await root.locator(".sign-seg__option", { hasText: "Signature" }).click();
  await expect(lines).toHaveAccessibleDescription(/press Enter on the line/);
  await lines.press("Delete");
  await root.locator(".sign-seg__option", { hasText: "Text" }).click();
  await add.click();
  await field.fill("   ");
  await field.press("Enter");
  await expect(root.getByRole("alert")).toHaveText(/visible line/);
  await field.fill("Nicolò");
  await field.press("Enter");
  await expect(lines).toBeFocused();
  await lines.press("Shift+ArrowRight");
  await lines.press("Alt+ArrowRight");
  const before = await lines.evaluate((el) => [el.style.left, el.style.height]);

  await clickPage(root, 0.4, 0.6);
  await field.fill("Via Roma 12");
  await root.getByRole("button", { name: "Apply" }).click();
  await expect(lines).toHaveCount(2);
  const other = await lines.last().locator("img").getAttribute("src");
  await root.getByRole("button", { name: /Edit .*Nicolò/ }).click();
  await expect(field).toHaveValue("Nicolò");
  await field.fill("Nicolò d'Èlia");
  await field.press("Enter");
  await expect(lines.first()).toHaveAccessibleName("Text Nicolò d'Èlia");
  expect(await lines.first().evaluate((el) => [el.style.left, el.style.height])).toEqual(before);
  expect(await lines.last().locator("img").getAttribute("src")).toBe(other);
  await lines.last().press("Enter");
  await field.fill("Discard me");
  await field.press("Escape");
  await expect(lines.last()).toHaveAccessibleName("Text Via Roma 12");

  await root.getByRole("button", { name: "Next page" }).click();
  await expect(lines).toHaveCount(0);
  await expect(root.locator(".sign-edits")).toBeHidden();
  await add.click();
  await field.fill("Città");
  await field.press("Enter");
  await expect(lines).toBeFocused();
  await save.click();
  const downloadFilled = root.getByRole("button", { name: "Download two-pages-filled.pdf" });
  const nextActions = root.locator(".result-continue");
  await expect(nextActions).toBeVisible();
  const pdf = await download(page, downloadFilled);
  expect((await pageImages(pdf.bytes, 0)).images).toHaveLength(2);
  expect((await pageImages(pdf.bytes, 1)).images).toHaveLength(1);

  await lines.press("Delete");
  await expect(downloadFilled).toBeHidden();
  await expect(nextActions).toHaveCount(0);
  await save.click();
  await expect(nextActions).toBeVisible();
  const edited = await download(page, downloadFilled);
  expect((await pageImages(edited.bytes, 0)).images).toHaveLength(2);
  expect((await pageImages(edited.bytes, 1)).images).toHaveLength(0);
  await root.getByRole("button", { name: "Start over" }).click();
  await expect(nextActions).toHaveCount(0);
  await expect(root.locator(".sign-edits")).toBeEmpty();
  expect(offending).toEqual([]);
});

test("fill a second PDF offline on a phone", async ({ page, context, baseURL }) => {
  const offending = watchNetwork(page, baseURL!);
  await page.setViewportSize({ width: 375, height: 812 });
  const root = await openTool(page, "/sign-pdf/");
  for (const name of ["First", "Second"]) {
    if (name === "Second") {
      await root.getByRole("button", { name: "Start over" }).click();
      await context.setOffline(true);
      const doc = await PDFDocument.create();
      doc.addPage();
      await root.locator(".tool-drop input[type=file]").setInputFiles({
        name: "one-page.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()),
      });
      await expect(root.locator(".sign-sheet canvas")).toBeVisible();
      await expect(root.locator(".sign-nav__select")).toBeHidden();
      await expect(root.getByRole("button", { name: "Next page" })).toBeHidden();
    }
    await expect(root.getByRole("radio", { name: "Text" })).toBeChecked();
    await expect(root.locator(".sign-pad__canvas")).toBeHidden();
    await root.getByRole("button", { name: "Add text to this page" }).click();
    const field = root.getByRole("textbox", { name: "Text to add" });
    await field.fill(name);
    await field.press("Enter");
    await root.getByRole("button", { name: "Save filled PDF" }).click();
    const filename = name === "First" ? "two-pages-filled.pdf" : "one-page-filled.pdf";
    const out = await download(page, root.getByRole("button", { name: `Download ${filename}` }));
    expect((await pageImages(out.bytes, 0)).images).toHaveLength(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  }
  await context.setOffline(false);
  expect(offending).toEqual([]);
});

test("/it/firmare-pdf/ works in Italian", async ({ page }) => {
  const root = await openTool(page, "/it/firmare-pdf/");
  await expect(root.getByText(/two-pages\.pdf: 2 pagine/)).toBeVisible();
  await expect(root.getByRole("radio", { name: "Testo" })).toBeChecked();
  await root.locator(".sign-seg__option", { hasText: "Firma" }).click();
  await expect(root.getByRole("heading", { name: "La tua firma" })).toBeVisible();

  // No signature yet: clicking the page explains what to do first.
  await clickPage(root, 0.5, 0.5);
  await expect(root.getByRole("alert")).toHaveText(/Prima disegna la tua firma/);

  await drawSignature(page, root);
  await clickPage(root, 0.5, 0.5);
  await expect(root.locator(".sign-box")).toHaveCount(1);
  await root.locator(".sign-seg__option", { hasText: "Testo" }).click();
  await clickPage(root, 0.4, 0.3);
  const field = root.getByRole("textbox", { name: "Testo da aggiungere" });
  await field.fill("Forlì");
  await field.press("Enter");
  await expect(root.locator(".sign-box")).toHaveCount(2);
  await root.getByRole("button", { name: "Salva il PDF firmato" }).click();
  const pdf = await download(page, root.getByRole("button", { name: "Scarica two-pages-firmato.pdf" }));
  expect(pdf.name).toBe("two-pages-firmato.pdf");
  expect((await pageImages(pdf.bytes, 0)).images).toHaveLength(2);
});

test("fills native AcroForm fields on a phone, including repeated values and edit history", async ({ page, baseURL }) => {
  const offending = watchNetwork(page, baseURL!);
  await page.setViewportSize({ width: 375, height: 812 });
  const root = await openTool(page, "/sign-pdf/");
  const doc = await PDFDocument.create();
  const a = doc.addPage();
  const b = doc.addPage();
  const form = doc.getForm();
  const name = form.createTextField("Name");
  name.setText("Ada");
  name.addToPage(a, { x: 30, y: 680, width: 250 });
  name.addToPage(b, { x: 30, y: 680, width: 250 });
  const fixed = form.createTextField("Reference");
  fixed.setText("123");
  fixed.enableReadOnly();
  fixed.addToPage(a, { x: 30, y: 610 });
  const check = form.createCheckBox("Accept");
  check.addToPage(a, { x: 30, y: 520 });
  const radio = form.createRadioGroup("Contact");
  radio.addOptionToPage("Email", a, { x: 30, y: 460 });
  radio.addOptionToPage("Post", a, { x: 100, y: 460 });
  radio.select("Post");
  const choice = form.createDropdown("City");
  choice.setOptions(["Roma", "Firenze"]);
  choice.select("Roma");
  choice.addToPage(a, { x: 30, y: 380 });
  await root.locator(".tool-drop input[type=file]").setInputFiles({
    name: "form.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save()),
  });
  const field = root.getByRole("textbox", { name: "Name" });
  await expect(field).toHaveValue("Ada");
  await expect(root.getByRole("textbox", { name: "Reference" })).toHaveCount(0);
  await field.fill("Nicolò");
  await root.getByRole("checkbox", { name: "Accept" }).check();
  await expect(root.getByRole("radio", { name: "Post" })).toBeChecked();
  await root.getByRole("radio", { name: "Email" }).check();
  const city = root.getByRole("combobox", { name: "City" });
  await city.selectOption("Firenze");
  await root.getByRole("button", { name: "Next page" }).click();
  await expect(field).toHaveValue("Nicolò");
  await root.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(city).toHaveValue("Roma");
  await root.getByRole("button", { name: "Redo" }).click();
  await expect(city).toHaveValue("Firenze");
  await root.getByRole("button", { name: "Save filled PDF" }).click();
  const getPdf = root.getByRole("button", { name: "Download form-filled.pdf" });
  const pdf = await download(page, getPdf);
  const saved = (await PDFDocument.load(pdf.bytes)).getForm();
  expect(saved.getTextField("Name").getText()).toBe("Nicolò");
  expect(saved.getTextField("Reference").getText()).toBe("123");
  expect(saved.getCheckBox("Accept").isChecked()).toBe(true);
  expect(saved.getRadioGroup("Contact").getSelected()).toBe("Email");
  expect(saved.getDropdown("City").getSelected()).toEqual(["Firenze"]);
  await field.fill("Ada");
  await expect(getPdf).toBeHidden();
  await expect(root.locator(".result-continue")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
  await root.getByRole("button", { name: "Start over" }).click();
  await expect(root.locator(".sign-fields")).toBeEmpty();
  expect(offending).toEqual([]);
});

test("copies multiline text, adds both marks and restores deleted placements", async ({ page }) => {
  const root = await openTool(page, "/sign-pdf/");
  await root.getByRole("button", { name: "Add text to this page" }).click();
  const text = root.getByRole("textbox", { name: "Text to add" });
  await text.fill("Ada");
  await text.press("End");
  await text.press("Shift+Enter");
  await text.press("B");
  await root.getByLabel("Font size (pt)").fill("18");
  await root.getByLabel("Text colour").selectOption("blue");
  await root.getByRole("button", { name: "Apply" }).click();
  const lines = root.locator(".sign-box[data-kind=text]");
  await expect(lines).toHaveAccessibleName(/Text Ada B/i);
  await root.getByRole("button", { name: /Duplicate .*Ada/ }).click();
  await expect(lines).toHaveCount(2);
  await lines.last().press("Enter");
  await expect(text).toHaveValue(/Ada\nB/i);
  await expect(root.getByLabel("Font size (pt)")).toHaveValue("18");
  await expect(root.getByLabel("Text colour")).toHaveValue("blue");
  await text.fill("Copy");
  await text.press("Enter");
  await expect(lines.last()).toHaveAccessibleName("Text Copy");
  await expect(lines.first()).toHaveAccessibleName(/Text Ada B/i);
  await lines.last().press("Delete");
  await expect(lines).toHaveCount(1);
  await lines.first().press("Control+z");
  await expect(lines.last()).toHaveAccessibleName("Text Copy");
  await root.getByRole("button", { name: "Redo" }).click();
  await expect(lines).toHaveCount(1);
  for (const kind of ["Checkmark", "Cross"]) {
    await root.locator(".sign-arm .sign-seg__option", { hasText: kind }).click();
    await root.getByRole("button", { name: new RegExp(`Add ${kind} to this page`, "i") }).click();
    await expect(root.getByRole("application", { name: kind })).toBeFocused();
  }
  await root.getByRole("button", { name: "Save filled PDF" }).click();
  const pdf = await download(page, root.getByRole("button", { name: "Download two-pages-filled.pdf" }));
  expect((await pageImages(pdf.bytes, 0)).images).toHaveLength(3);
});

test("refuses XFA and digitally signed files in Italian", async ({ page }) => {
  const root = await openTool(page, "/it/firmare-pdf/");
  for (const problem of ["XFA", "firma digitale"]) {
    const doc = await PDFDocument.create();
    doc.addPage();
    if (problem === "XFA") doc.getForm().acroForm.dict.set(PDFName.of("XFA"), doc.context.obj([]));
    else doc.context.register(doc.context.obj({ Type: "Sig", ByteRange: [0, 100, 200, 300] }));
    await root.locator(".tool-drop input[type=file]").setInputFiles({
      name: "form.pdf", mimeType: "application/pdf", buffer: Buffer.from(await doc.save({ updateFieldAppearances: false })),
    });
    await expect(root.getByRole("alert")).toContainText(problem);
    await expect(root.locator(".sign-editor")).toBeHidden();
  }
});
