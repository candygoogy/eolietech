import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JobSettings } from "./protocol";

// The WASM codecs are replaced by stand-ins that only track sizes.
const img = (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(0) }) as unknown as ImageData;
vi.mock("./codecs", () => ({
  decode: vi.fn(async () => img(64, 48)),
  fit: vi.fn(async (i: ImageData, maxW?: number | null) => (maxW && maxW < i.width ? img(maxW, (i.height * maxW) / i.width) : i)),
  resizeTo: vi.fn(async (_i: ImageData, w: number, h: number) => img(w, h)),
  encode: vi.fn(async () => ({ buffer: new ArrayBuffer(1), flattened: false })),
}));

const { decode, encode, fit, resizeTo } = await import("./codecs");
const { JobError, runJob } = await import("./run-job");

const PNG = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]).buffer;

describe("runJob", () => {
  beforeEach(() => vi.clearAllMocks());

  it("resizes to the exact requested size and reports the size before", async () => {
    const { res } = await runJob(
      { id: 1, buffer: PNG(), settings: { output: "original", quality: 80, resize: { mode: "width", width: 128, enlarge: true } } },
      ["png"],
    );
    expect(resizeTo).toHaveBeenCalledWith(expect.anything(), 128, 96);
    expect(fit).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: true, format: "png", width: 128, height: 96, sourceWidth: 64, sourceHeight: 48, notEnlarged: false });
  });

  it("flags an image too small to enlarge, and keeps the max-bounds path for the other tools", async () => {
    const small = await runJob(
      { id: 2, buffer: PNG(), settings: { output: "jpg", quality: 80, resize: { mode: "width", width: 128, enlarge: false } } },
      ["png"],
    );
    expect(small.res).toMatchObject({ ok: true, format: "jpg", width: 64, height: 48, notEnlarged: true });

    vi.clearAllMocks();
    const compress = await runJob({ id: 3, buffer: PNG(), settings: { output: "original", quality: 75, maxWidth: 32 } }, ["png"]);
    expect(fit).toHaveBeenCalledWith(expect.anything(), 32, undefined);
    expect(resizeTo).not.toHaveBeenCalled();
    expect(compress.res).toMatchObject({ ok: true, width: 32, height: 24, notEnlarged: false });
  });

  it("runs a tool's own transform instead of the resize step, with the settings as posted", async () => {
    const transform = vi.fn(async (_i: ImageData, s: JobSettings) => {
      const size = (s as JobSettings & { fit: { size: number } }).fit.size;
      return { image: img(size, size), keepTransformed: true };
    });
    const settings = { output: "png" as const, quality: 80, resize: { mode: "width" as const, width: 10, enlarge: true }, fit: { size: 100 } };
    const { res } = await runJob({ id: 4, buffer: PNG(), settings }, ["png"], undefined, transform);
    expect(transform).toHaveBeenCalledWith(expect.anything(), settings);
    expect(resizeTo).not.toHaveBeenCalled();
    expect(fit).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: true, format: "png", width: 100, height: 100, sourceWidth: 64, sourceHeight: 48, keepTransformed: true });
  });

  it("runs a tool's own encode step with the source bytes, and reports its size, quality and kept original", async () => {
    const buffer = PNG();
    const step = vi.fn(async () => ({ buffer: new ArrayBuffer(3), flattened: true, width: 32, height: 24, quality: 61 }));
    const settings = { output: "jpg" as const, quality: 92, targetBytes: 1000 };
    const { res, transfer } = await runJob({ id: 5, buffer, settings }, ["png"], undefined, undefined, step);
    expect(step).toHaveBeenCalledWith(expect.objectContaining({ width: 64, height: 48 }), "jpg", settings, { buffer, input: "png" });
    expect(encode).not.toHaveBeenCalled();
    expect(res).toMatchObject({ ok: true, format: "jpg", width: 32, height: 24, sourceWidth: 64, sourceHeight: 48, quality: 61, flattened: true });
    expect(res).not.toHaveProperty("unchanged");
    expect(transfer).toHaveLength(1);

    const kept = await runJob(
      { id: 6, buffer: PNG(), settings: { output: "png", quality: 92 } },
      ["png"],
      undefined,
      undefined,
      async (_img, _f, _s, source) => ({ buffer: source.buffer, flattened: false, unchanged: true }),
    );
    expect(kept.res).toMatchObject({ ok: true, width: 64, height: 48, unchanged: true });
    expect(kept.res).not.toHaveProperty("quality");
  });

  it("turns a JobError from the encode step into its error code", async () => {
    const { res } = await runJob({ id: 7, buffer: PNG(), settings: { output: "jpg", quality: 92 } }, ["png"], undefined, undefined, async () => {
      throw new JobError("noFit");
    });
    expect(res).toMatchObject({ id: 7, ok: false, error: "noFit" });
  });

  it("sends a JobError's kind next to its code", async () => {
    vi.mocked(encode).mockRejectedValueOnce(new JobError("memory", "avifTooLarge"));
    const { res } = await runJob({ id: 9, buffer: PNG(), settings: { output: "avif", quality: 50 } }, ["png"]);
    expect(res).toMatchObject({ id: 9, ok: false, error: "memory", kind: "avifTooLarge" });
    vi.mocked(decode).mockRejectedValueOnce(new JobError("unsupported", "cmyk"));
    const cmyk = await runJob({ id: 10, buffer: PNG(), settings: { output: "jpg", quality: 80 } }, ["png"]);
    expect(cmyk.res).toMatchObject({ ok: false, error: "unsupported", kind: "cmyk" });
  });

  it("says when an animated PNG was reduced to its first frame", async () => {
    const chunk = (type: string, len: number) => [0, 0, 0, len, ...[...type].map((c) => c.charCodeAt(0)), ...new Array(len + 4).fill(0)];
    const apng = new Uint8Array([...new Uint8Array(PNG()), ...chunk("IHDR", 13), ...chunk("acTL", 8), ...chunk("IDAT", 2)]).buffer;
    const { res } = await runJob({ id: 11, buffer: apng, settings: { output: "png", quality: 80 } }, ["png"]);
    expect(res).toMatchObject({ ok: true, firstFrameOnly: true });
    const still = await runJob({ id: 12, buffer: PNG(), settings: { output: "png", quality: 80 } }, ["png"]);
    expect(still.res).not.toHaveProperty("firstFrameOnly");
  });

  it("leaves responses of the other tools without the new fields", async () => {
    const { res } = await runJob({ id: 8, buffer: PNG(), settings: { output: "jpg", quality: 80 } }, ["png"]);
    expect(res.ok && "quality" in res).toBe(false);
    expect(res.ok && "unchanged" in res).toBe(false);
  });
});
