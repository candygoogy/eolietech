import type { ToolCtx } from "../tools/types";
import { receiveFile } from "./tool-ui";

async function pdfSample(ctx: ToolCtx) {
  const { PDFDocument, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const it = ctx.locale === "it";
  const sign = ctx.toolId === "pdf-sign";
  const ink = rgb(0.06, 0.19, 0.24);
  const sea = rgb(0.03, 0.37, 0.4);
  for (const index of sign ? [1] : [2, 1, 3]) {
    const page = doc.addPage([480, 610]);
    const line = (y: number) => page.drawLine({ start: { x: 38, y }, end: { x: 442, y }, thickness: 1, color: sea });
    const text = (value: string, y: number, size = 14) => page.drawText(value, { x: 38, y, size, color: ink });
    text(it ? "EOLIE  /  ESEMPIO" : "EOLIE  /  EXAMPLE", 562, 12);
    line(546);
    if (sign) {
      text(it ? "Visita al museo" : "Museum visit", 493, 30);
      text(it ? "Nome e cognome" : "Full name", 433);
      const name = doc.getForm().createTextField(it ? "Nome e cognome" : "Full name");
      name.addToPage(page, { x: 38, y: 380, width: 400, height: 34, borderColor: sea });
      text(it ? "Numero di visitatori" : "Number of visitors", 328);
      line(288);
      text(it ? "Data" : "Date", 234);
      line(192);
      text(it ? "Firma" : "Signature", 143);
      line(72);
    } else {
      const stops = it ? ["Partenza da Lipari", "Sosta a Salina", "Arrivo a Stromboli"] : ["Depart Lipari", "Stop at Salina", "Arrive at Stromboli"];
      text(it ? "Diario di viaggio" : "Travel journal", 481, 28);
      text(String(index), 270, 130);
      text(stops[index - 1]!, 182, 22);
      line(108);
      text(it ? "Riordina le tre pagine." : "Put the three pages in order.", 68);
    }
  }
  return new File([await doc.save() as BlobPart], it ? "esempio.pdf" : "example.pdf", { type: "application/pdf" });
}

async function example(ctx: ToolCtx): Promise<File> {
  const it = ctx.locale === "it";
  if (ctx.toolId === "pdf-sign" || ctx.toolId === "pdf-organize") return pdfSample(ctx);
  if (ctx.toolId !== "ocr") {
    const { default: url } = await import("../../e2e/fixtures/ai/photo.png?url");
    const response = await fetch(url);
    if (!response.ok) throw new Error("Example unavailable");
    return new File([await response.blob()], it ? "esempio.png" : "example.png", { type: "image/png" });
  }
  const canvas = document.createElement("canvas");
  canvas.width = 900;
  canvas.height = 310;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.fillStyle = "#142d3b";
  g.font = "bold 40px Arial";
  g.fillText(it ? "Escursione a Salina" : "Salina day trip", 56, 86);
  g.font = "34px Arial";
  g.fillText(it ? "Partenza da Lipari alle 09:30." : "Depart from Lipari at 09:30.", 56, 163);
  g.fillText(it ? "Porta acqua e scarpe comode." : "Bring water and comfortable shoes.", 56, 231);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve));
  if (!blob) throw new Error("Cannot draw example");
  return new File([blob], it ? "esempio.png" : "example.png", { type: "image/png" });
}

/** Only an empty picker can load an example. A real file chosen mid-download always wins. */
export function offerExample(root: HTMLElement, ctx: ToolCtx) {
  const zone = root.querySelector(".tool-drop");
  const sample = root.parentElement?.querySelector<HTMLButtonElement>("[data-example]");
  if (!sample) return;
  if (!zone) {
    sample.hidden = true;
    return;
  }
  const message = sample.nextElementSibling!;
  sample.hidden = false;
  sample.disabled = false;
  message.textContent = "";
  zone.addEventListener("eolie:intake", () => {
    sample.hidden = true;
    message.textContent = "";
  }, { once: true });
  sample.onclick = async () => {
    sample.disabled = true;
    message.textContent = "";
    try {
      const file = await example(ctx);
      if (!zone.isConnected || sample.hidden) return;
      if (receiveFile(root, file)) {
        root.scrollIntoView({ block: "nearest" });
        return;
      }
    } catch { /* Leave the normal file picker available. */ }
    if (!zone.isConnected || sample.hidden) return;
    sample.disabled = false;
    message.textContent = ctx.t("tool.sampleFail");
  };
}
