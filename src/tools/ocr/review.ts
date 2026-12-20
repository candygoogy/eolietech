import { button, h, readFile } from "../pdf-shared/dom";
import type { ToolCtx } from "../types";

interface Edit {
  text: string;
  start: number;
  end: number;
}

/** One bounded history per file. Keep the insertion point with the text, including after a paste. */
export function editor(initial: string, label: string, id: string, { t }: ToolCtx, change: (value: string) => void) {
  const field = h("textarea", {
    id, className: "ocr-text", rows: 9, spellcheck: "false", autocomplete: "off", autocapitalize: "off",
    "aria-label": label, dir: "auto",
  }, initial);
  const undo = button(t("ocr.undo"), { onClick: () => restore(-1) });
  const redo = button(t("ocr.redo"), { onClick: () => restore(1) });
  const el = h("div", { className: "ocr-editor", role: "region", "aria-label": label },
    h("div", { className: "tool-actions" }, h("label", { for: id, text: t("ocr.edit") }), undo, redo),
    field,
  );
  const snapshot = (): Edit => ({ text: field.value, start: field.selectionStart, end: field.selectionEnd });
  const history = [snapshot()];
  let index = 0;
  let lastType = "";
  let lastTime = 0;
  let merge = false;

  function update() {
    undo.disabled = index === 0;
    redo.disabled = index === history.length - 1;
  }

  function restore(direction: number) {
    const next = history[index + direction];
    if (!next) return;
    index += direction;
    lastType = "";
    field.value = next.text;
    field.focus();
    field.setSelectionRange(next.start, next.end);
    update();
    change(next.text);
  }

  field.addEventListener("keydown", (e) => {
    if (e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey)) return;
    const key = e.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    e.preventDefault();
    restore(e.shiftKey || key === "y" ? 1 : -1);
  });
  field.addEventListener("beforeinput", (e) => {
    if (e.cancelable && (e.inputType === "historyUndo" || e.inputType === "historyRedo")) {
      e.preventDefault();
      restore(e.inputType === "historyUndo" ? -1 : 1);
      return;
    }
    const current = history[index]!;
    merge = e.inputType === lastType && performance.now() - lastTime < 750 &&
      /^(insertText|deleteContentBackward|deleteContentForward|insertCompositionText)$/.test(lastType) &&
      current.end === field.selectionStart && field.selectionStart === field.selectionEnd;
    if (!merge) history[index] = snapshot();
  });
  field.addEventListener("input", (event) => {
    const edit = snapshot();
    if (edit.text === history[index]!.text) return;
    history.splice(index + 1);
    if (!merge) index++;
    history[index] = edit;
    // Large PDFs should not keep dozens of full copies in memory.
    const limit = Math.max(2, Math.min(60, Math.floor(2_000_000 / Math.max(1, edit.text.length))));
    while (history.length > limit) { history.shift(); index--; }
    merge = false;
    lastType = event.inputType;
    lastTime = performance.now();
    update();
    change(edit.text);
  });
  update();
  return el;
}

/** Keep only one preview per result and release the PDF.js worker after drawing each page. */
export function pdfPreview(file: File, pages: number, { t }: ToolCtx) {
  const display = h("div", { className: "ocr-page", tabindex: 0, role: "group", "aria-label": t("ocr.source", { name: file.name }) });
  const label = h("span", { "aria-live": "polite" });
  const previous = button(t("ocr.previous"), { onClick: () => void show(current - 1) });
  const next = button(t("ocr.next"), { onClick: () => void show(current + 1) });
  const el = h("div", { className: "ocr-document" },
    h("div", { className: "tool-actions" }, pages > 1 && previous, label, pages > 1 && next), display);
  let current = 1;
  let disposed = false;
  let close: (() => void) | undefined;

  function clear() {
    const canvas = display.querySelector("canvas");
    if (canvas) canvas.width = canvas.height = 0;
    display.replaceChildren();
  }

  async function show(page: number) {
    current = page;
    label.textContent = t("ocr.pageHeading", { page });
    previous.disabled = next.disabled = true;
    clear();
    try {
      const { openForRender, renderThumbnail } = await import("../pdf-shared/pdfjs");
      const data = await readFile(file);
      if (disposed) return;
      const doc = await openForRender(data);
      close = () => { void doc.loadingTask.destroy(); };
      if (disposed) return;
      const canvas = await renderThumbnail(await doc.getPage(page), 800);
      if (disposed) {
        canvas.width = canvas.height = 0;
        return;
      }
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", t("ocr.source", { name: file.name }));
      display.append(canvas);
    } catch {
      if (!disposed) display.textContent = t("ocr.noPreview");
    } finally {
      close?.();
      close = undefined;
      previous.disabled = page <= 1;
      next.disabled = page >= pages;
    }
  }

  void show(1);
  return { el, dispose() { disposed = true; close?.(); close = undefined; clear(); } };
}
