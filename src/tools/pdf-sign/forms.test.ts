// @vitest-environment node
import { PDFDict, PDFDocument, PDFName, PDFString } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { FieldWriteError, inspectForm, loadPdf, signPdf } from "./writer";

async function makeForm() {
  const doc = await PDFDocument.create();
  const a = doc.addPage();
  const b = doc.addPage();
  const form = doc.getForm();
  const field = form.createTextField("address");
  field.enableMultiline();
  field.setMaxLength(64);
  field.setText("Roma");
  field.addToPage(a);
  field.addToPage(b);
  const fixed = form.createTextField("fixed");
  fixed.setText("Paolo");
  fixed.enableReadOnly();
  fixed.addToPage(a);
  const check = form.createCheckBox("accept");
  check.addToPage(a);
  check.check();
  const radio = form.createRadioGroup("delivery");
  radio.addOptionToPage("post", a);
  radio.addOptionToPage("email", a);
  radio.select("post");
  const list = form.createOptionList("country");
  list.setOptions(["Italy", "France"]);
  list.addToPage(b);
  const choice = form.createDropdown("city");
  choice.acroField.setOptions([
    { value: PDFString.of("RM"), display: PDFString.of("Roma") },
    { value: PDFString.of("MI"), display: PDFString.of("Milano") },
  ]);
  choice.addToPage(a);
  return loadPdf(await doc.save());
}

describe("AcroForm editing", () => {
  it("round trips all supported controls across pages with the original field flags and export codes", async () => {
    const doc = await makeForm();
    const { editable } = inspectForm(doc);
    expect(editable.map((f) => f.label)).toEqual(["address", "accept", "delivery", "country", "city"]);
    expect(editable[0]).toMatchObject({ initial: "Roma", maxLength: 64, widgets: [{ page: 0 }, { page: 1 }] });
    expect(editable[1]!.initial).toBe("on");
    expect(editable[2]!.widgets.map((widget) => widget.option)).toEqual(["post", "email"]);
    const updates = ["Città\nVia Etna 4", "", "email", "Italy", "Milano"];
    const changes = new Map(editable.map((f, i) => [f.id, updates[i]!]));
    const out = await loadPdf(await signPdf(doc, {}, [], changes));
    expect(inspectForm(out).editable.map((f) => f.initial)).toEqual(updates);
    const form = out.getForm();
    expect(form.getTextField("fixed").getText()).toBe("Paolo");
    expect(form.getTextField("fixed").isReadOnly()).toBe(true);
    expect(form.getDropdown("city").getSelected()).toEqual(["MI"]);
    expect(form.getTextField("address").isMultiline()).toBe(true);
    expect(form.getTextField("address").getMaxLength()).toBe(64);
    const again = await loadPdf(await signPdf(out, {}, [], new Map([[editable[1]!.id, "on"]])));
    expect(again.getForm().getCheckBox("accept").isChecked()).toBe(true);
    expect(again.getForm().getRadioGroup("delivery").getSelected()).toBe("email");
  });

  it("keeps the checkbox appearance and value in sync when a form has no appearance streams", async () => {
    const doc = await makeForm();
    const check = doc.getForm().getCheckBox("accept");
    check.acroField.getWidgets()[0]!.dict.delete(PDFName.of("AP"));
    expect(inspectForm(doc).editable.find((field) => field.label === "accept")!.initial).toBe("on");
    check.uncheck();
    const saved = await loadPdf(await signPdf(doc, {}, [], new Map([[check.ref.toString(), "on"]])));
    const output = saved.getForm().getCheckBox("accept");
    expect(output.isChecked()).toBe(true);
    expect(output.acroField.getWidgets()[0]!.getAppearanceState()).toBe(PDFName.of("Yes"));
  });

  it("rejects attempts to change read-only values or write unrenderable text", async () => {
    for (const [name, value] of [["fixed", "change"], ["address", "東京"], ["address", "a".repeat(65)]] as const) {
      const doc = await makeForm();
      const id = doc.getForm().getField(name).ref.toString();
      await expect(signPdf(doc, {}, [], new Map([[id, value]]))).rejects.toEqual(new FieldWriteError(id));
    }
  });

  it("never strips XFA during inspection or writes to an XFA document", async () => {
    const doc = await makeForm();
    const form = doc.catalog.lookup(PDFName.of("AcroForm"), PDFDict);
    form.set(PDFName.of("XFA"), doc.context.obj([]));
    expect(inspectForm(doc)).toMatchObject({ blocked: "xfa", editable: [] });
    await expect(signPdf(doc, {}, [])).rejects.toThrow("xfa");
    expect(form.has(PDFName.of("XFA"))).toBe(true);
  });

  it("blocks signed PDFs even without visible signature widgets", async () => {
    const doc = await makeForm();
    const field = doc.getForm().getField("fixed").acroField.dict;
    field.set(PDFName.of("FT"), PDFName.of("Sig"));
    field.set(PDFName.of("V"), doc.context.obj({ Type: "Sig" }));
    expect(inspectForm(doc).blocked).toBe("signed");
    await expect(signPdf(doc, {}, [])).rejects.toThrow("signed");
    field.delete(PDFName.of("V"));
    expect(inspectForm(doc).blocked).toBeNull();
    doc.context.register(doc.context.obj({ Type: "DocTimeStamp", ByteRange: [0, 100, 200, 300] }));
    expect(inspectForm(doc).blocked).toBe("signed");
  });
});
