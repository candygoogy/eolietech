import { expect, test } from "@playwright/test";

for (const { path, label, profile, clear } of [
  { path: "/", label: "Find a tool", profile: "/resize-profile-picture/", clear: "Clear" },
  { path: "/tools/", label: "Find a tool", profile: "/resize-profile-picture/", clear: "Clear" },
  { path: "/it/", label: "Cerca uno strumento", profile: "/it/ridimensionare-foto-profilo/", clear: "Cancella" },
  { path: "/it/strumenti/", label: "Cerca uno strumento", profile: "/it/ridimensionare-foto-profilo/", clear: "Cancella" },
]) {
  test(`search and reset from the keyboard on ${path}`, async ({ page }) => {
    await page.goto(path);
    const input = page.getByRole("searchbox", { name: label });
    const directory = page.locator("#tool-directory");
    const links = page.locator("#tool-results").getByRole("link");
    await input.fill("WhatsApp");
    await expect(links).toHaveCount(1);
    await expect(links.first()).toHaveAttribute("href", profile);
    await expect(directory).toBeHidden();
    await input.press("ArrowDown");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(input).toBeFocused();
    await expect(input).toHaveValue("");
    await expect(directory).toBeVisible();
    await input.fill("zzzzzz");
    await expect(links).toHaveCount(0);
    await expect(page.getByRole("search").getByRole("status")).toContainText(/No matches|Nessun risultato/);
    await page.getByRole("search").getByRole("button", { name: clear, exact: true }).click();
    await expect(directory).toBeVisible();
    await expect(input).toBeFocused();
  });
}

test("dimensions on a narrow Italian homepage open the Italian preset", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/it/");
  const input = page.getByRole("searchbox");
  await input.fill("1080 × 1350");
  await expect(page.locator("#tool-results a").first()).toHaveAttribute("href", "/it/adattare-immagine-4-5/");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await input.press("Enter");
  await expect(page).toHaveURL(/\/it\/adattare-immagine-4-5\/$/);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the original directory and shortcuts are available without search", async ({ page }) => {
    for (const path of ["/", "/tools/"]) {
      await page.goto(path);
      await expect(page.getByRole("searchbox")).toHaveCount(0);
      const directory = page.locator("#tool-directory");
      await expect(directory.locator('a[href="/sign-pdf/"]')).toBeVisible();
      await expect(directory.locator('a[href="/resize-profile-picture/"]')).toBeVisible();
    }
  });
});
