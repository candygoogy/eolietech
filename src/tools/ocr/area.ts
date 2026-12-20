import { button, h } from "../pdf-shared/dom";
import type { ToolCtx } from "../types";

/** Pixel edges in the oriented source image, independent of the displayed preview size. */
export interface Area {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface Point { x: number; y: number }

export function dragArea(a: Point, b: Point, width: number, height: number): Area | null {
  const x = (n: number) => Math.round(Math.max(0, Math.min(n, width)));
  const y = (n: number) => Math.round(Math.max(0, Math.min(n, height)));
  const left = x(Math.min(a.x, b.x));
  const top = y(Math.min(a.y, b.y));
  const right = x(Math.max(a.x, b.x));
  const bottom = y(Math.max(a.y, b.y));
  return left < right && top < bottom ? { left, top, right, bottom } : null;
}

export function preview(source: ImageBitmap | HTMLCanvasElement, label: string) {
  const scale = Math.min(1, 1200 / Math.max(source.width, source.height));
  const canvas = h("canvas", {
    width: Math.max(1, Math.round(source.width * scale)),
    height: Math.max(1, Math.round(source.height * scale)),
    role: "img", "aria-label": label,
  });
  canvas.getContext("2d")!.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export function areaPicker(bitmap: ImageBitmap, name: string, { t }: ToolCtx) {
  const { width, height } = bitmap;
  const full = { left: 0, top: 0, right: width, bottom: height };
  let area = full;
  const box = h("div", { className: "ocr-selection", "aria-hidden": "true" });
  const canvas = preview(bitmap, t("ocr.source", { name }));
  const stage = h("div", { className: "ocr-stage" }, canvas, box);
  const fields = h("div", { className: "ocr-edges" });
  const inputs = new Map<keyof Area, HTMLInputElement>();
  for (const edge of ["left", "top", "right", "bottom"] as const) {
    const input = h("input", { type: "number", inputmode: "numeric", step: 1 });
    fields.append(h("label", {}, t(`ocr.${edge}`), input));
    inputs.set(edge, input);
    input.addEventListener("input", () => {
      if (input.value && input.validity.valid) {
        area = { ...area, [edge]: input.valueAsNumber };
        sync(input);
      }
    });
    input.addEventListener("blur", () => sync());
  }
  const reset = button(t("ocr.full"), { onClick: () => { area = full; sync(); } });
  const el = h("div", { className: "ocr-area", role: "group", "aria-label": t("ocr.area", { name }) },
    h("p", { className: "tool-note", text: t("ocr.select") }), stage, fields,
    h("div", { className: "tool-actions" }, reset),
  );

  function sync(active?: HTMLInputElement) {
    const { left, top, right, bottom } = area;
    box.style.inset = `${100 * top / height}% ${100 * (width - right) / width}% ${100 * (height - bottom) / height}% ${100 * left / width}%`;
    reset.disabled = left === 0 && top === 0 && right === width && bottom === height;
    box.hidden = reset.disabled;
    const min = { left: 0, top: 0, right: left + 1, bottom: top + 1 };
    const max = { left: right - 1, top: bottom - 1, right: width, bottom: height };
    for (const [edge, input] of inputs) {
      input.min = String(min[edge]);
      input.max = String(max[edge]);
      if (active !== input) input.value = String(area[edge]);
    }
  }

  function point(e: PointerEvent) {
    const rect = canvas.getBoundingClientRect();
    return { x: (e.clientX - rect.left) * width / rect.width, y: (e.clientY - rect.top) * height / rect.height };
  }

  let drag: { id: number; start: Point; previous: Area } | undefined;
  stage.addEventListener("pointerdown", (e) => {
    if (drag || !e.isPrimary || e.button !== 0) return;
    stage.setPointerCapture(e.pointerId);
    drag = { id: e.pointerId, start: point(e), previous: area };
  });
  function draw(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return;
    area = dragArea(drag.start, point(e), width, height) ?? drag.previous;
    sync();
    if (e.type === "pointerup") drag = undefined;
  }
  stage.addEventListener("pointermove", draw);
  stage.addEventListener("pointerup", draw);
  stage.addEventListener("lostpointercapture", (e) => {
    if (e.pointerId === drag?.id) {
      area = drag.previous;
      drag = undefined;
      sync();
    }
  });
  sync();
  return { el, get area() { return area; }, dispose() { canvas.width = canvas.height = 0; } };
}
