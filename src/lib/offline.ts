import { MODEL_CACHE, sha256Hex } from "../tools/ai-shared/model-files";
import { INDEX, STATE, marker, type Asset, type Index } from "./offline-index";

const PREFIX = "eolietech-tools-";
const WORKER = "/sw.js";

export type Action = "save" | "remove" | "saveModels" | "removeModels";
export type Progress = (loaded: number, total: number) => void;

const sum = (files: Asset[]) => files.reduce((total, file) => total + file.bytes, 0);

async function latest(): Promise<Index> {
  const res = await fetch(INDEX, { cache: "no-store", credentials: "omit", redirect: "error" });
  if (!res.ok) throw new Error("Offline index unavailable");
  return res.json();
}

async function keys(name: string | null | undefined) {
  if (!name || !(await caches.has(name))) return new Set<string>();
  return new Set((await (await caches.open(name)).keys()).map((request) => new URL(request.url).pathname));
}

async function registration() {
  const reg = await navigator.serviceWorker.getRegistration("/");
  return reg?.active?.scriptURL === new URL(WORKER, location.href).href ? reg : undefined;
}

export async function inspectOffline() {
  const active = await marker();
  const saved: Index | undefined = await active?.json();
  const current = await latest().catch(() => undefined);
  const index = current ?? saved;
  const tools = await keys(active?.headers.get("X-Tools-Cache"));
  const models = await keys(MODEL_CACHE);
  const ready = !!saved && saved.tools.every(({ path }) => tools.has(path)) && !!(await registration());
  return {
    index, ready,
    online: !!current,
    needsUpdate: ready && !!current && current.version !== saved?.version,
    toolsBytes: sum(index?.tools ?? []),
    hasTools: !!active || (await caches.keys()).some((name) => name.startsWith(PREFIX)),
    modelsBytes: sum(index?.models ?? []),
    hasModels: models.size > 0,
    modelsReady: !!index && index.models.every(({ path }) => models.has(path)),
  };
}

async function cleanup(keep?: string) {
  for (const name of await caches.keys()) {
    if (name.startsWith(PREFIX) && name !== keep) await caches.delete(name);
  }
}

// Fetch only the build's fixed list. Check the decoded bytes before storing the original
// response (including CSP, COEP and COOP). A deploy mid-download must not mix two builds.
async function saveFiles(cache: Cache, files: Asset[], progress: Progress, models = false) {
  let loaded = 0;
  let next = 0;
  const total = sum(files);
  progress(0, total);
  const abort = new AbortController();
  async function run() {
    while (next < files.length && !abort.signal.aborted) {
      const file = files[next++]!;
      const url = new URL(file.path, location.href);
      if (url.origin !== location.origin || url.pathname !== file.path || file.path.startsWith("/api/")) {
        throw new Error("Invalid offline path");
      }
      const hit = models && await cache.match(file.path);
      if (!hit || (await sha256Hex(await hit.arrayBuffer())) !== file.hash) {
        const response = await fetch(file.path, {
          credentials: "omit", cache: "no-store", redirect: "error", signal: abort.signal,
        });
        if (!response.ok || (await sha256Hex(await response.clone().arrayBuffer())) !== file.hash) {
          throw new Error("Offline file missing or changed");
        }
        await cache.put(file.path, response);
      }
      loaded += file.bytes;
      progress(loaded, total);
    }
  }

  // Bound memory use for large WASM and model files. Wait for in-flight writes before cleanup.
  const tasks = Array.from({ length: models ? 1 : 5 }, run);
  try {
    await Promise.all(tasks);
  } catch (error) {
    abort.abort();
    await Promise.allSettled(tasks);
    throw error;
  }
}

async function saveTools(index: Index, progress: Progress) {
  await cleanup((await marker())?.headers.get("X-Tools-Cache") ?? undefined);
  const name = PREFIX + crypto.randomUUID();
  try {
    await saveFiles(await caches.open(name), index.tools, progress);
    await navigator.serviceWorker.register(WORKER, { updateViaCache: "none" });
    await navigator.serviceWorker.ready;
    const state = await caches.open(STATE);
    await state.put(INDEX, Response.json(index, { headers: { "X-Tools-Cache": name } }));
  } catch (error) {
    await caches.delete(name);
    throw error;
  }
  await cleanup(name);
}

// A tab closed during a download leaves an unreferenced staging cache. The next update or
// removal prunes it. Serialize across tabs so a second download cannot reclaim a live one.
export function changeOffline(action: Action, index: Index | undefined, progress: Progress) {
  return navigator.locks.request(STATE, async () => {
    if (action === "remove") {
      await caches.delete(STATE);
      await cleanup();
      await (await registration())?.unregister();
    } else if (action === "removeModels") {
      await caches.delete(MODEL_CACHE);
    } else {
      if (!index || (await latest()).version !== index.version) throw new Error("Refresh download size");
      if (action === "save") await saveTools(index, progress);
      else await saveFiles(await caches.open(MODEL_CACHE), index.models, progress, true);
    }
  });
}
