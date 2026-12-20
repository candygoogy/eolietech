import { describe, expect, it } from "vitest";
import { localePath } from "../i18n";
import { publishedTools, toolPages } from "../tools/registry";
import { LOCALES } from "../tools/types";
import { searchTools } from "./tool-search";
import { toolSearchIndex } from "./tool-search-index";
import { pageH1 } from "./tool-variants";

describe.each(LOCALES)("tool search in %s", (locale) => {
  const index = toolSearchIndex(locale);
  const find = (query: string) => searchTools(index, query).map(({ href }) => href);

  it("indexes each published destination once and finds it by headings and slugs in either language", () => {
    const destinations = publishedTools().flatMap((tool) => toolPages(tool, locale).map(({ slug, variant }) => {
      const href = localePath(locale, slug);
      for (const language of LOCALES) {
        const otherSlug = (variant ?? tool).slug[language];
        const heading = pageH1(tool.id, language, variant?.id);
        if (otherSlug) expect(find(otherSlug)[0]).toBe(href);
        if (heading) expect(find(heading)[0]).toBe(href);
      }
      return href;
    }));
    expect(index.map(({ href }) => href)).toEqual(destinations);
    expect(new Set(destinations).size).toBe(destinations.length);
  });

  it.each([
    ["WhatsApp", "resize-profile-picture", "ridimensionare-foto-profilo"],
    ["1080 × 1350", "fit-image-to-4-5", "adattare-immagine-4-5"],
    ["1080X1350", "fit-image-to-4-5", "adattare-immagine-4-5"],
    ["9:16 no crop", "fit-image-to-9-16", "adattare-immagine-9-16"],
    ["firma", "sign-pdf", "firmare-pdf"],
    ["foto senza tagli", "make-image-square", "foto-quadrata-senza-tagliare"],
    ["  FÓTO   SENZA  TÀGLI ", "make-image-square", "foto-quadrata-senza-tagliare"],
    ["WebP to PNG", "webp-to-png", "webp-in-png"],
    ["PNG in WebP", "png-to-webp", "png-in-webp"],
    ["JPEG to PNG", "jpg-to-png", "jpg-in-png"],
    [".mp3", "transcribe-audio", "trascrivere-audio"],
  ])("ranks the matching task first for %s", (query, en, it) => {
    expect(find(query)[0]).toBe(localePath(locale, locale === "it" ? it : en));
  });

  it("distinguishes 20 KB from 200 KB", () => {
    expect(find("20kb")).toEqual(find("20 KB"));
    expect(find("20kb")).toHaveLength(1);
    expect(find("20kb")[0]).toContain("20kb");
  });

  it("returns no destinations for empty and unknown searches", () => {
    for (const query of ["", "  ", "...", "zzzzzz"]) expect(find(query)).toEqual([]);
  });
});
