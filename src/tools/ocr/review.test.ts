import { describe, expect, it } from "vitest";
import type { ToolCtx } from "../types";
import { dragArea } from "./area";
import { editor } from "./review";

describe("image reading area", () => {
  it("uses the same bounded pixels in either drag direction", () => {
    const points = [-50, 0, 0.1, 0.5, 33.6, 79, 100, 120];
    for (const x of points) {
      for (const y of points) {
        const a = { x, y };
        const b = { x: 87, y: 30 };
        const rect = dragArea(a, b, 100, 80)!;
        expect(rect).toEqual(dragArea(b, a, 100, 80));
        expect(rect.left).toBeGreaterThanOrEqual(0);
        expect(rect.top).toBeGreaterThanOrEqual(0);
        expect(rect.right).toBeLessThanOrEqual(100);
        expect(rect.bottom).toBeLessThanOrEqual(80);
        expect(rect.right).toBeGreaterThan(rect.left);
        expect(rect.bottom).toBeGreaterThan(rect.top);
        expect(Object.values(rect).every(Number.isInteger)).toBe(true);
      }
    }
  });

  it("ignores a tap, thin line or drag completely outside the image", () => {
    const a = { x: 2, y: 3 };
    expect(dragArea(a, a, 100, 80)).toBeNull();
    expect(dragArea(a, { x: 2.2, y: 25 }, 100, 80)).toBeNull();
    expect(dragArea({ x: -9, y: 12 }, { x: -2, y: 30 }, 100, 80)).toBeNull();
    expect(dragArea({ x: 95.6, y: 120 }, a, 100, 80)).toEqual({ left: 2, top: 3, right: 96, bottom: 80 });
  });
});

describe("OCR text corrections", () => {
  it("keeps literal text, undoes and redoes replacements and discards a stale redo branch", () => {
    const values: string[] = [];
    const el = editor("<img>\n4821", "from receipt", "text", { t: (key: string) => key } as ToolCtx, (text) => values.push(text));
    const input = el.querySelector("textarea")!;
    const [undo, redo] = el.querySelectorAll("button");
    expect(el.querySelector("img")).toBeNull();
    expect(input.value).toBe("<img>\n4821");
    expect(undo!.disabled).toBe(true);
    function replace(text: string) {
      input.value = text;
      input.dispatchEvent(new InputEvent("input", { inputType: "insertFromPaste" }));
    }
    replace("a");
    replace("");
    undo!.click();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Z", metaKey: true, shiftKey: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true }));
    replace("è");
    expect(redo!.disabled).toBe(true);
    undo!.click();
    undo!.click();
    expect(values).toEqual(["a", "", "a", "", "a", "è", "a", "<img>\n4821"]);
    expect(undo!.disabled).toBe(true);
  });
});
