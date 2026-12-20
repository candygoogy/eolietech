import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    previewURLs: Map<string, Blob>;
  }
}

const fixture = (name: string) => fileURLToPath(new URL("./fixtures/" + name, import.meta.url));

async function image(page: Page, path: string) {
  await page.goto(path);
  await page.locator("[data-mounted] .tool-drop input").setInputFiles(fixture("image/sample.jpg"));
  await expect(page.locator(".tool-item")).toHaveAttribute("data-state", "done", { timeout: 30_000 });
}

test("compression compares both real images, supports keyboard zoom and releases preview URLs", async ({ page }) => {
  await image(page, "/compress-image/");
  const preview = page.locator(".result-preview");
  // Read the objects passed to the browser. The site's CSP intentionally blocks fetch(blob:…).
  await page.evaluate(() => {
    const stored = new Map<string, Blob>();
    const create = URL.createObjectURL;
    const revoke = URL.revokeObjectURL;
    window.previewURLs = stored;
    URL.createObjectURL = (obj) => {
      const url = create(obj);
      if (obj instanceof Blob) stored.set(url, obj);
      return url;
    };
    URL.revokeObjectURL = (url) => {
      stored.delete(url);
      revoke(url);
    };
  });
  await preview.focus();
  await preview.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/64 × 48 px/)).toBeVisible();
  const slider = dialog.getByRole("slider");
  await slider.press("End");
  await expect(slider).toHaveValue("100");
  await slider.press("Home");
  await expect(slider).toHaveValue("0");
  const urls = await dialog.locator("img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src")!));
  expect(urls).toHaveLength(2);
  const bytes = await page.evaluate(async (urls: string[]) => {
    const stored = window.previewURLs;
    return Promise.all(urls.map(async (url) => Array.from(new Uint8Array(await stored.get(url)!.arrayBuffer()))));
  }, urls);
  expect(Buffer.from(bytes[1]!)).toEqual(await readFile(fixture("image/sample.jpg")));
  const stage = dialog.locator(".result-stage");
  await dialog.getByRole("button", { name: "Zoom in" }).click();
  expect(await stage.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Fit to window" }).click();
  expect(await stage.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.keyboard.press("Escape");
  // The dialog leaves the accessibility tree before its asynchronous close event.
  await expect(page.locator("dialog.result-dialog")).toHaveCount(0);
  await expect(preview).toBeFocused();
  expect(await page.evaluate(() => window.previewURLs.size)).toBe(0);
  const [download] = await Promise.all([page.waitForEvent("download"),
    page.locator(".tool-item").getByRole("button", { name: /^Download (?!original)/ }).first().click()]);
  expect(Buffer.from(bytes[0]!)).toEqual(await readFile(await download.path()));
});

test("profile mask fits a narrow screen and leaves the saved file unchanged offline", async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await image(page, "/resize-profile-picture/");
  await context.setOffline(true);
  const save = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator("[data-main]").click()]);
    return readFile(await download.path());
  };
  const original = await save();
  await page.locator(".result-preview").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await expect(dialog.locator(".result-canvas")).toHaveCSS("border-radius", "50%");
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  expect(await dialog.locator("img").evaluate((el) => Math.abs(el.clientWidth - el.clientHeight))).toBeLessThan(2);
  await dialog.getByRole("button", { name: "Close" }).click();
  expect((await save()).equals(original)).toBe(true);
});

test("blocked handoff retains the image, then transfers it in Italian without sending file data", async ({ page, context }) => {
  await page.setViewportSize({ width: 375, height: 720 });
  await image(page, "/it/jpg-in-png/");
  const leaks: string[] = [];
  context.on("request", (req) => {
    if (req.method() !== "GET" || req.url().includes("sample.")) leaks.push(req.url());
  });
  await page.locator(".result-continue").click();
  const dialog = page.getByRole("dialog");
  const target = dialog.getByRole("button", { name: "Ridimensiona immagini" });
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.evaluate(() => {
    const open = window.open;
    window.open = () => { window.open = open; return null; };
  });
  await target.click();
  await expect(dialog.getByRole("status")).toContainText("Impossibile");
  await dialog.getByRole("button", { name: "Chiudi" }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.locator("[data-main]").click()]);
  await page.locator(".result-continue").click();
  const [next] = await Promise.all([context.waitForEvent("page"), target.click()]);
  try {
    await expect(next.locator(".tool-item")).toHaveAttribute("data-state", "done", { timeout: 30_000 });
    await expect(next.locator(".tool-item__name")).toContainText("sample");
    await expect(next).toHaveURL(/\/it\/ridimensionare-immagini\/$/);
    await expect(dialog).toHaveCount(0);
    await expect(page.locator("[data-main]")).toBeVisible();
    expect(download.suggestedFilename()).toMatch(/\.png$/);
    expect(leaks).toEqual([]);
  } finally {
    await next.close();
  }
});

test("merge hands the five-page result to the PDF editor and retains the original download", async ({ page, context }) => {
  await page.goto("/merge-pdf/");
  await page.locator("[data-mounted] .tool-drop input").setInputFiles([fixture("pdf/two-pages.pdf"), fixture("pdf/three-pages.pdf")]);
  await page.getByRole("button", { name: "Merge PDFs" }).click();
  await page.locator(".result-continue").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: "Crop an image" })).toHaveCount(0);
  const [next] = await Promise.all([context.waitForEvent("page"), dialog.getByRole("button", { name: "Sign PDF" }).click()]);
  try {
    await expect(next.getByText(/two-pages-merged\.pdf: 5 pages/)).toBeVisible();
    await expect(next.locator(".sign-sheet canvas")).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Download merged PDF/ })).toBeVisible();
  } finally {
    await next.close();
  }
});
