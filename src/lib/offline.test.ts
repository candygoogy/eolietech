// @vitest-environment node
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { MODEL_CACHE } from "../tools/ai-shared/model-files";
import { changeOffline, inspectOffline } from "./offline";

const file = (path: string) => ({ path, bytes: path.length, hash: createHash("sha256").update(path).digest("hex") });
const first = { version: "1", tools: [file("/"), file("/it/")], models: [file("/models/test/a.bin"), file("/models/test/b.bin")] };

function browser() {
  const base = new URL("https://example.test/offline/");
  const buckets = new Map<string, Map<string, Response>>();
  vi.stubGlobal("location", base);
  vi.stubGlobal("caches", {
    async match(key: string, { cacheName }: MultiCacheQueryOptions) {
      return buckets.get(cacheName!)?.get(key)?.clone();
    },
    async open(name: string) {
      const bucket = buckets.get(name) ?? new Map<string, Response>();
      buckets.set(name, bucket);
      return {
        async put(path: string, response: Response) { bucket.set(path, response); },
        async match(path: string) { return bucket.get(path)?.clone(); },
        async keys() { return [...bucket.keys()].map((path) => new Request(new URL(path, base))); },
      };
    },
    async has(name: string) { return buckets.has(name); },
    async keys() { return [...buckets.keys()]; },
    async delete(name: string) { return buckets.delete(name); },
  });
  const register = vi.fn();
  const unregister = vi.fn();
  vi.stubGlobal("navigator", {
    locks: { request: (_: string, run: () => Promise<void>) => run() },
    serviceWorker: {
      register, ready: Promise.resolve(),
      getRegistration: async () => ({ active: { scriptURL: new URL("/sw.js", base).href }, unregister }),
    },
  });
  const requests: string[] = [];
  const server = { index: first, fail: "" };
  vi.stubGlobal("fetch", async (path: string) => {
    requests.push(path);
    if (path === "/offline-assets.json") return Response.json(server.index);
    return new Response(path === server.fail ? "changed during deployment" : path);
  });
  return { buckets, requests, register, unregister, server };
}

afterEach(() => { vi.unstubAllGlobals(); });

it("prevents Cloudflare email rewriting on the offline pages with contact addresses", () => {
  const headers = readFileSync(new URL("../../public/_headers", import.meta.url), "utf8");
  const rules = headers.split(/\r?\n(?=\S)/);
  for (const path of ["/privacy/", "/terms/", "/it/privacy/", "/it/termini/"]) {
    const rule = rules.find((block) => block.split(/\r?\n/)[0] === path);
    expect(rule, path).toMatch(/Cache-Control: .*no-transform/);
  }
});

it("leaves an installed version intact after a bad update and cleans old versions after success", async () => {
  const { buckets, server, register, unregister, requests } = browser();
  const progress = vi.fn();
  expect((await inspectOffline()).ready).toBe(false);
  expect(register).not.toHaveBeenCalled();
  expect(buckets.size).toBe(0);
  await changeOffline("save", first, progress);
  expect((await inspectOffline()).ready).toBe(true);
  expect(requests.some((path) => path.startsWith("/models/"))).toBe(false);
  const old = [...buckets.keys()];
  server.index = { ...first, version: "2", tools: [...first.tools, file("/new/")] };
  server.fail = "/new/";
  await expect(changeOffline("save", server.index, progress)).rejects.toThrow("missing or changed");
  expect([...buckets.keys()]).toEqual(old);
  expect(await inspectOffline()).toMatchObject({ ready: true, needsUpdate: true });
  server.fail = "";
  await changeOffline("save", server.index, progress);
  expect(await inspectOffline()).toMatchObject({ ready: true, needsUpdate: false });
  expect(buckets.size).toBe(old.length);
  expect([...buckets.keys()]).not.toEqual(old);
  await changeOffline("remove", undefined, progress);
  expect(buckets.size).toBe(0);
  expect(unregister).toHaveBeenCalledOnce();
});

it("reuses verified model chunks, replaces corrupt ones and manages them separately", async () => {
  const { buckets, requests } = browser();
  const models = await caches.open(MODEL_CACHE);
  const [a, b] = first.models;
  await models.put(a!.path, new Response(a!.path));
  await models.put(b!.path, new Response("corrupt"));
  await changeOffline("saveModels", first, vi.fn());
  expect(requests).not.toContain(a!.path);
  expect(requests).toContain(b!.path);
  await changeOffline("remove", undefined, vi.fn());
  expect(buckets.has(MODEL_CACHE)).toBe(true);
  await changeOffline("removeModels", undefined, vi.fn());
  expect(buckets.has(MODEL_CACHE)).toBe(false);
});
