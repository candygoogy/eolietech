import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

test("the email guide transfers the edited example to its specific next step", async ({ page }) => {
  await page.goto("/guides/prepare-pdf-for-email/");
  await page.getByRole("link", { name: /Open tool Check the pages/ }).click();
  await expect(page.locator("[data-guide=email]")).toBeVisible();
  await button(page, "Try an example").click();
  const items = page.locator(".tool-item");
  await expect(items).toHaveCount(3);
  await items.first().locator("[data-act=delete]").click();
  await expect(items).toHaveCount(2);
  await button(page, "Undo").click();
  await expect(items).toHaveCount(3);
  await button(page, "Redo").click();
  await expect(items).toHaveCount(2);
  await button(page, "Save PDF").click();
  await page.locator(".result-continue").click();
  const pending = page.waitForEvent("popup");
  await button(page, "Next step · Compress the attachment").click();
  const child = await pending;
  try {
    await expect(child.locator("[data-guide=email]")).toBeVisible();
    await expect(child).toHaveURL(/compress-pdf-for-email\/#guide=email$/);
    await expect(child.locator("[data-tool-root]")).toContainText(/example.*\.pdf/);
  } finally {
    await child.close();
  }
});

test("crop example supports undo, redo and a new edit discards redo", async ({ page }) => {
  await page.goto("/crop-image/");
  await button(page, "Try an example").click();
  const box = page.getByRole("application", { name: "Crop area" });
  await expect(box).toBeVisible();
  const original = await box.getAttribute("style");
  await box.press("Alt+ArrowLeft");
  await expect(box).not.toHaveAttribute("style", original!);
  await box.press("Control+z");
  await expect(box).toHaveAttribute("style", original!);
  await button(page, "Redo").click();
  await expect(box).not.toHaveAttribute("style", original!);
  await button(page, "Undo").click();
  await box.press("Alt+ArrowUp");
  await expect(button(page, "Redo")).toBeDisabled();
});

for (const pdf of [false, true]) {
  test("restore deleted " + (pdf ? "PDF" : "image") + " redactions", async ({ page }) => {
    await page.goto(pdf ? "/redact-pdf/" : "/redact-image/");
    if (pdf) {
      const fixture = fileURLToPath(new URL("./fixtures/pdf/two-pages.pdf", import.meta.url));
      await page.locator("[data-mounted] .tool-drop input").setInputFiles(fixture);
    } else await button(page, "Try an example").click();
    await button(page, pdf ? "Add a box to page 1" : "Add a box").click();
    const box = page.locator(".redact-box");
    await expect(box).toHaveCount(1);
    await box.press("Delete");
    await expect(box).toHaveCount(0);
    await button(page, "Undo").click();
    await expect(box).toHaveCount(1);
    await button(page, "Redo").click();
    await expect(box).toHaveCount(0);
  });
}

test("sample form exposes a real native field", async ({ page }) => {
  await page.goto("/sign-pdf/");
  await button(page, "Try an example").click();
  await expect(page.locator(".sign-fields")).toContainText("Full name");
  await expect(button(page, "Try an example")).toBeHidden();
});

test("settings links restore controls without sharing files or query parameters", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  });
  for (const path of ["/compress-image-to-kb/", "/resize-image/", "/fit-image-to-4-5/", "/compress-image/"]) {
    await page.goto(path + "?private=secret");
    const number = page.locator('input[type="number"]:visible').first();
    if (path !== "/fit-image-to-4-5/") await number.fill("517");
    await button(page, "Share settings").click();
    const field = page.locator(".tool-extras input");
    await expect(field).toBeVisible();
    const link = new URL(await field.inputValue());
    expect(link.pathname).toBe(path);
    expect(link.search).toBe("");
    expect(link.hash).toMatch(/^#settings&/);
    await page.goto("/");
    await page.goto(link.href);
    await expect(button(page, "Share settings")).toBeVisible();
    if (path !== "/fit-image-to-4-5/") await expect(number).toHaveValue("517");
    await expect(page.locator(".tool-item")).toHaveCount(0);
  }
});
