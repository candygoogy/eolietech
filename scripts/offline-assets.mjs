import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const digest = (data) => createHash("sha256").update(data).digest("hex");

// Include lazy chunks, worker-only codecs and PDF.js fonts/maps, even if a visitor never opens
// the tool online. The waitlist needs a network and has a different security policy.
export function offlineIndex(dir) {
  const assets = [];
  const models = [];
  const files = readdirSync(dir, { recursive: true, encoding: "utf8" }).map((s) => s.replaceAll("\\", "/")).sort();
  for (const file of files) {
    if (/^(?:pricing|it\/prezzi|404|it\/404|api)\//.test(file)) continue;
    const page = /(^|\/)index\.html$/.test(file);
    const model = /^models\/[^/]+\/manifest\.json$/.test(file);
    if (!page && !model && !/^(_astro\/[^/]+|fonts\/[^/]+\.woff2|tessdata\/[^/]+\/\w+\.traineddata|site\.webmanifest|(?:favicon|icon-[\w-]+|apple-touch-icon|logo(?:-dark)?)\.(?:png|svg|ico))$/.test(file)) continue;
    const data = readFileSync(new URL(file, dir));
    const path = "/" + (page ? file.slice(0, -"index.html".length) : file);
    assets.push({ path, bytes: data.length, hash: digest(data) });
    if (model) {
      // Only manifests belong to the tools. Chunks go into the existing, separately managed AI cache.
      for (const { chunks } of JSON.parse(data.toString()).files) {
        for (const { name, size, sha256 } of chunks) {
          models.push({ path: path.replace("manifest.json", name), bytes: size, hash: sha256 });
        }
      }
    }
  }

  // Vite emits a second copy from the worker. gs.worker.ts instantiates the module supplied by
  // the page, so the Emscripten fallback URL is never fetched.
  const gs = assets.find(({ path }) => path.startsWith("/_astro/gs.") && path.endsWith(".wasm"));
  const tools = assets.filter(({ path, hash }) => !path.startsWith("/_astro/gs-") || hash !== gs?.hash);
  const headers = readFileSync(new URL("_headers", dir), "utf8");
  const version = digest(headers + JSON.stringify(tools));
  return { version, tools, models };
}

/** @type {import("astro").AstroIntegration} */
export const offlineAssets = {
  name: "offline-assets",
  hooks: {
    "astro:build:done": ({ dir }) => {
      writeFileSync(new URL("offline-assets.json", dir), JSON.stringify(offlineIndex(dir)));
    },
  },
};
