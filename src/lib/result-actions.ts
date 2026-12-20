import { button, h } from "../tools/pdf-shared/dom";
import { getTool } from "../tools/registry";
import type { ToolCtx } from "../tools/types";
import { formatBytes } from "./tool-ui";

type ResultContext = Pick<ToolCtx, "locale" | "t" | "toolId">;

const imageTargets = [
  "image-crop", "image-fit", "image-resize", "image-compress", "image-target-size",
  "background-remover", "image-redact", "exif-remover", "image-to-pdf",
];
const pdfTargets = [
  "pdf-sign", "pdf-organize", "pdf-compress", "pdf-merge", "pdf-split", "pdf-redact",
  "pdf-page-numbers", "pdf-watermark", "pdf-password", "pdf-to-image", "ocr",
];

export function destinations(ctx: ResultContext, blob: Pick<Blob, "size" | "type">) {
  let ids: string[] = [];
  if (blob.type === "application/pdf") ids = pdfTargets;
  else if (ctx.toolId === "p7m-opener" && blob.type === "application/xml") ids = ["fattura-viewer"];
  else if (blob.type === "image/avif") ids = imageTargets.filter((id) => id !== "exif-remover");
  else if (["image/jpeg", "image/png", "image/webp"].includes(blob.type)) ids = [...imageTargets, "ocr"];
  else if (blob.type === "image/gif") ids = ["background-remover"];
  else if (blob.type === "image/heic") ids = ["heic-to-jpg", "image-to-pdf"];

  return ids.flatMap((id) => {
    const tool = getTool(id);
    const slug = tool?.slug[ctx.locale];
    if (!tool || !slug || id === ctx.toolId || tool.status !== "live" || !tool.locales.includes(ctx.locale)
      || blob.size > tool.limits.free.maxBytes) return [];
    return [{ id, path: (ctx.locale === "it" ? "/it/" : "/") + slug + "/" }];
  });
}

function modal(ctx: ResultContext, title: string, name: string, cleanup: () => void) {
  const close = button(ctx.t("tool.close"), { variant: "ghost", onClick: () => dialog.close() });
  const dialog = h("dialog", { className: "result-dialog", "aria-label": title },
    h("header", {}, h("strong", { text: title }), close),
    h("p", { className: "result-caption", text: name }),
  );
  const dispose = () => {
    window.removeEventListener("pagehide", dispose);
    cleanup();
    dialog.remove();
  };
  window.addEventListener("pagehide", dispose);
  dialog.addEventListener("close", dispose, { once: true });
  document.body.append(dialog);
  return dialog;
}

function chooseTool(ctx: ResultContext, blob: Blob, name: string, targets: ReturnType<typeof destinations>) {
  const { t } = ctx;
  let cancel: (() => void) | undefined;
  const dialog = modal(ctx, t("tool.continue"), name, () => cancel?.());
  const choices = h("div", { className: "result-targets" });
  const status = h("p", { role: "status", text: t("tool.newTab") });
  dialog.append(status, choices);

  function send(path: string, guide?: string) {
    let child: Window | null;
    try {
      child = window.open(path + "#continue" + (guide ? "&guide=" + guide : ""), "_blank");
    } catch {
      child = null;
    }
    if (!child) {
      status.textContent = t("tool.transferFailed");
      return;
    }
    let port: MessagePort | undefined;
    const timeout = setTimeout(fail, 20_000);
    choices.inert = true;
    status.textContent = t("tool.transferring");
    function clear() {
      clearTimeout(timeout);
      window.removeEventListener("message", ready);
      port?.close();
      cancel = undefined;
    }
    function fail() {
      clear();
      choices.inert = false;
      status.textContent = t("tool.transferFailed");
    }
    function ready(event: MessageEvent) {
      if (!dialog.open || event.source !== child || event.origin !== location.origin ||
          event.data?.type !== "eolie:ready" || event.data.path !== path || !event.ports[0]) return;
      window.removeEventListener("message", ready);
      port = event.ports[0];
      port.onmessageerror = fail;
      port.onmessage = ({ data }) => {
        if (data !== true) return fail();
        clear();
        dialog.close();
      };
      try {
        port.postMessage(new File([blob], name, { type: blob.type }));
      } catch {
        fail();
      }
    }
    cancel = clear;
    window.addEventListener("message", ready);
  }
  const step = document.querySelector<HTMLElement>("[data-guide]:not([hidden])")?.dataset;
  if (step?.nextPath && targets.some((target) => target.id === step.nextId)) {
    choices.append(button(t("tool.nextStep") + " · " + step.nextLabel, {
      variant: "primary", onClick: () => send(step.nextPath!, step.guide),
    }));
  }
  for (const { id, path } of targets) {
    choices.append(button(t("tool.next." + id), { variant: "ghost", onClick: () => send(path) }));
  }
  dialog.showModal();
}

export function continueButton(ctx: ResultContext, blob: Blob, name: string, newVersion = false) {
  const targets = destinations(ctx, blob);
  const next = button(ctx.t(newVersion ? "tool.continueNew" : "tool.continue"), {
    variant: "ghost",
    ariaLabel: ctx.t(newVersion ? "tool.continueNew" : "tool.continueNamed", { name }) + (newVersion ? " · " + name : ""),
    onClick: () => chooseTool(ctx, blob, name, targets),
  });
  next.classList.add("result-continue");
  next.hidden = !targets.length;
  return next;
}

function preview(ctx: ResultContext, blob: Blob, name: string, original?: File) {
  const { t } = ctx;
  const url = URL.createObjectURL(blob);
  const source = original && URL.createObjectURL(original);
  const dialog = modal(ctx, t(source ? "tool.compare" : "tool.preview"), name, () => {
    URL.revokeObjectURL(url);
    if (source) URL.revokeObjectURL(source);
  });
  dialog.classList.add("result-viewer");
  const after = h("img", { alt: t("tool.after") });
  const canvas = h("div", { className: "result-canvas" }, after);
  const stage = h("div", { className: "result-stage", tabindex: 0, "aria-label": name, role: "region" }, canvas);
  const dimensions = h("span");
  const zoom = button(t("tool.zoom"), { variant: "ghost", onClick: () => {
    const large = canvas.toggleAttribute("data-zoom");
    zoom.textContent = t(large ? "tool.fit" : "tool.zoom");
    stage.scrollTo((stage.scrollWidth - stage.clientWidth) / 2, (stage.scrollHeight - stage.clientHeight) / 2);
  } });
  const circle = h("input", { type: "checkbox" });
  const mask = h("label", { hidden: true }, circle, t("tool.circle"));
  circle.onchange = () => canvas.toggleAttribute("data-circle", circle.checked);
  const controls = h("div", { className: "tool-actions" }, zoom, mask, dimensions);
  const error = h("p", { role: "alert", hidden: true, text: t("tool.previewFailed") });
  if (ctx.toolId === "postcard") controls.append(continueButton(ctx, blob, name));
  dialog.append(stage, controls, error);
  after.onload = () => {
    dimensions.textContent = after.naturalWidth + " × " + after.naturalHeight + " px · " + formatBytes(blob.size, ctx.locale);
    mask.hidden = after.naturalWidth !== after.naturalHeight;
  };
  after.onerror = () => {
    controls.hidden = stage.hidden = true;
    error.hidden = false;
  };
  after.src = url;
  if (source && original) {
    const before = h("img", { className: "result-before", alt: t("tool.before") });
    const divider = h("span", { className: "result-divider" });
    const range = h("input", { type: "range", min: 0, max: 100, value: 50, "aria-label": t("tool.compare") });
    const compare = h("div", { className: "result-split" },
      h("span", { text: t("tool.before") + " · " + formatBytes(original.size, ctx.locale) }),
      h("span", { text: t("tool.after") + " · " + formatBytes(blob.size, ctx.locale) }), range);
    const update = () => {
      canvas.style.setProperty("--split", range.value + "%");
      range.setAttribute("aria-valuetext", range.value + "% " + t("tool.before"));
    };
    range.oninput = update;
    update();
    canvas.append(before, divider);
    controls.before(compare);
    before.onerror = () => {
      before.remove();
      divider.remove();
      compare.remove();
      error.hidden = false;
    };
    before.src = source;
  }
  dialog.showModal();
}

export function previewButton(ctx: ResultContext, blob: Blob, name: string, thumb?: HTMLElement, original?: File) {
  const label = ctx.t(original ? "tool.compare" : "tool.preview");
  const open = button(label, {
    variant: "ghost", ariaLabel: label + " · " + name,
    onClick: () => preview(ctx, blob, name, original),
  });
  if (thumb) {
    open.className = "tool-item__thumb result-thumb";
    open.title = label;
    open.replaceChildren(thumb);
  }
  open.classList.add("result-preview");
  return open;
}

export function resultActions(ctx: ResultContext, blob: Blob, name: string) {
  const actions = h("span", { className: "result-actions" });
  if (/^image\/(jpeg|png|webp|avif|gif)$/.test(blob.type)) actions.append(previewButton(ctx, blob, name));
  const next = continueButton(ctx, blob, name);
  if (!next.hidden) actions.append(next);
  return actions;
}
