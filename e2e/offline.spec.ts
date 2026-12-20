import { mkdtemp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { expect, test, webkit, type BrowserContext } from "@playwright/test";

const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));

async function install(context: BrowserContext) {
  const page = await context.newPage();
  const modelRequests: string[] = [];
  context.on("request", (request) => {
    if (/\/models\/.*\.bin$/.test(request.url())) modelRequests.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("link", { name: "Install & offline" }).click();
  await expect(page.locator("#tools-state")).toContainText("MB");
  await expect(page.locator("#models-state")).toContainText("MB");
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  expect(await page.evaluate(() => caches.keys())).toEqual([]);

  await page.getByRole("button", { name: "Download tools" }).click();
  await expect(page.locator("#tools-state")).toContainText("Ready offline", { timeout: 120_000 });
  await expect(page.getByRole("button", { name: "Download AI models" })).toBeVisible();
  expect(modelRequests).toEqual([]);
  await page.close();
}

test("opt in, close the tab, cold start offline, process files and remove the saved copy", async ({ context, browserName, baseURL }, info) => {
  test.setTimeout(240_000);
  // WebKit's private context clears Cache Storage when the last tab closes. Use a disposable
  // persistent profile there so the test can close the whole browser and reopen it offline.
  if (browserName !== "webkit") {
    await install(context);
    await verifyOffline(context, browserName);
    return;
  }
  const profile = await mkdtemp(info.outputPath("offline-profile-"));
  const launch = () => webkit.launchPersistentContext(profile, { baseURL });
  try {
    const installer = await launch();
    try {
      await install(installer);
    } finally {
      await installer.close();
    }
    const restarted = await launch();
    try {
      await verifyOffline(restarted, browserName);
    } finally {
      await restarted.close();
    }
  } finally {
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
});

async function verifyOffline(context: BrowserContext, browserName: string) {
  // No tool has been visited in this browser context. The installer used cache: no-store, so
  // scripts, worker binaries and language data must come from the service worker.
  await context.setOffline(true);
  const cold = await context.newPage();
  try {
    const home = await cold.goto("/");
    if (browserName === "chromium") expect(home?.fromServiceWorker()).toBe(true);
    expect(await cold.evaluate(() => fetch("/api/health").then(() => true, () => false))).toBe(false);
    await cold.goto("/make-image-square/");
    const response = await cold.reload();
    expect(response?.headers()["content-security-policy"]).toContain("connect-src 'self'");
    expect(response?.headers()["cross-origin-embedder-policy"]).toBe("require-corp");
    const input = cold.locator('.tool-drop input[type="file"]');
    await input.setInputFiles(fixture("image/sample.png"));
    await expect(cold.getByRole("button", { name: "Download sample-fit.png" })).toBeVisible({ timeout: 30_000 });

    await cold.goto("/merge-pdf/");
    await input.setInputFiles([fixture("pdf/two-pages.pdf"), fixture("pdf/three-pages.pdf")]);
    await cold.getByRole("button", { name: "Merge PDFs" }).click();
    await expect(cold.getByRole("button", { name: /Download merged PDF/ })).toBeVisible();

    await cold.goto("/image-to-text/");
    await input.setInputFiles(fixture("document/ocr/english.png"));
    await cold.getByRole("button", { name: "Read text from 1 file" }).click();
    await expect(cold.getByRole("region", { name: "Text from english.png" })).toContainText("4821", { timeout: 60_000 });

    await cold.goto("/it/offline/");
    await expect(cold.locator("#tools-state")).toContainText("Disponibili offline");
    const keys = await cold.evaluate(async () => {
      const requests = await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).keys()));
      return requests.flat().map((request) => request.url);
    });
    expect(keys.filter((url) => /\?|\/api\/|\/pricing\/|\/prezzi\/|sample\.png|two-pages\.pdf|english\.png/.test(url))).toEqual([]);
    await cold.getByRole("button", { name: "Rimuovi gli strumenti" }).click();
    await expect(cold.getByRole("status")).toHaveText("Operazione completata.");
    expect(await cold.evaluate(() => caches.keys())).toEqual([]);
    expect(await cold.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0);
  } finally {
    await cold.close();
    await context.setOffline(false);
  }
}
