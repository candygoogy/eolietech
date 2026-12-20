import { localePath, t } from "../i18n";
import { publishedTools, toolPages } from "../tools/registry";
import { LOCALES, type Locale } from "../tools/types";
import { normalizeSearch, type SearchEntry } from "./tool-search";
import { pageH1, variantLabel } from "./tool-variants";

// Extra names for tasks and formats that aren't in the headings or URLs.
const aliases: Record<string, string | string[]> = {
  "image-compress": "jpg png webp avif reduce file size ridurre peso foto",
  "image-target-size": "jpg ridurre peso foto",
  "heic-to-jpg": "iphone foto",
  "image-resize": "pixels dimensioni foto",
  "image-resize/for-instagram": "1080 pixels px",
  "image-crop/square": "1:1",
  "image-crop/for-instagram": "4:5 3:4 1080x1350",
  "image-fit": "1:1 1080x1080 foto senza tagli no crop sfondo sfocato blurred background",
  "image-fit/16-9": "1920x1080 landscape orizzontale youtube no crop senza tagli",
  "image-fit/9-16": "1080x1920 instagram stories storie reels tiktok no crop senza tagli",
  "image-fit/4-5": ["1080x1350", "instagram post no crop foto senza tagli"],
  "image-fit/profile": "whatsapp linkedin avatar logo 800x800",
  "image-redact/blur": "sfoca facce nascondere",
  "exif-remover": "metadata metadati gps",
  "exif-remover/location": "gps geolocation geolocalizzazione",
  "pdf-merge": "join combine unisci unione",
  "pdf-split": "extract pages estrai pagine separa",
  "pdf-organize": "rotate reorder delete pages ruota riordina elimina pagine",
  "pdf-compress": "reduce file size ridurre peso",
  "image-to-pdf": "png photos foto immagini",
  "pdf-redact": "black out text nascondere testo",
  "pdf-password/unlock": "remove password rimuovere password",
  "pdf-sign": "firma signature fill form compilare modulo",
  ocr: "ocr jpg png scansione",
  "ocr/screenshot": "ocr schermata",
  "fattura-viewer": "xml sdi fattura elettronica",
  "fattura-viewer/to-pdf": "xml invoice",
  "background-remover": "transparent png trasparente scontornare",
  "audio-transcribe": "mp3 wav m4a ogg flac mp4 webm video trascrizione",
};

/** Build on the server only. Both languages are searchable, but links stay in the current locale. */
export function toolSearchIndex(locale: Locale): SearchEntry[] {
  return publishedTools().flatMap((tool) =>
    toolPages(tool, locale).map(({ slug, variant }) => {
      const key = variant ? `${tool.id}/${variant.id}` : tool.id;
      const name = (lang: Locale) => variant ? variantLabel(tool.id, variant, lang) : t(lang, `tools.${tool.id}.name`);
      const terms = LOCALES.flatMap((lang) => [
        pageH1(tool.id, lang, variant?.id),
        (variant ?? tool).slug[lang],
        name(lang),
      ]);
      const extra = aliases[key];
      terms.push(...(Array.isArray(extra) ? extra : [extra]));
      return {
        href: localePath(locale, slug),
        label: pageH1(tool.id, locale, variant?.id) ?? name(locale),
        terms: [...new Set(terms.map((term) => normalizeSearch(term ?? "")).filter(Boolean))],
      };
    }),
  );
}
