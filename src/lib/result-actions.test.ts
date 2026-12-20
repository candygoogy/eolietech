import { describe, expect, it, vi } from "vitest";
import { getTool } from "../tools/registry";
import { destinations } from "./result-actions";
import { createDropzone, receiveFile } from "./tool-ui";

const ctx = { locale: "it" as const, toolId: "image-fit", t: (key: string) => key };

describe("local file transfers", () => {
  it("only offers compatible destinations in the current locale", () => {
    const ids = (type: string) => destinations(ctx, { type, size: 1 }).map((target) => target.id);
    expect(ids("image/png")).toContain("image-crop");
    expect(ids("image/png")).not.toContain("image-fit");
    expect(ids("image/png")).not.toContain("pdf-sign");
    expect(ids("image/avif")).not.toContain("ocr");
    expect(ids("image/avif")).not.toContain("exif-remover");
    expect(ids("image/heic")).toEqual(["heic-to-jpg", "image-to-pdf"]);
    expect(ids("image/gif")).toEqual(["background-remover"]);
    expect(ids("application/pdf")).toContain("pdf-sign");
    expect(ids("application/pdf")).not.toContain("image-crop");
    expect(ids("application/zip")).toEqual([]);
    expect(ids("image/svg+xml")).toEqual([]);
    expect(destinations(ctx, { type: "application/pdf", size: 10 })).toContainEqual({ id: "pdf-sign", path: "/it/firmare-pdf/" });
  });

  it("removes each destination at its exact file size boundary", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/avif", "image/heic", "image/gif", "application/pdf"]) {
      const targets = destinations(ctx, { type, size: 1 });
      for (const target of targets) {
        const size = getTool(target.id)!.limits.free.maxBytes;
        expect(destinations(ctx, { type, size })).toContainEqual(target);
        expect(destinations(ctx, { type, size: size + 1 })).not.toContainEqual(target);
      }
    }
  });

  it("rechecks file type, size and availability before passing a file to a tool", () => {
    const root = document.createElement("div");
    const onFiles = vi.fn();
    const zone = createDropzone({
      ctx: { ...ctx, limits: { maxBytes: 4, maxFiles: 1 } }, multiple: false, accept: "image/png", onFiles,
    });
    const file = new File(["1234"], "photo.png", { type: "image/png" });
    expect(receiveFile(root, file)).toBe(false);
    root.append(zone);
    root.hidden = true;
    expect(receiveFile(root, file)).toBe(false);
    root.hidden = false;
    expect(receiveFile(root, new File(["12345"], file.name, { type: file.type }))).toBe(false);
    expect(receiveFile(root, new File(["1234"], "other.pdf", { type: "application/pdf" }))).toBe(false);
    expect(onFiles).not.toHaveBeenCalled();
    expect(receiveFile(root, file)).toBe(true);
    expect(onFiles).toHaveBeenCalledWith({ ok: [file], rejected: [] });
  });
});
