/** Only ordinary, visible AcroForm controls can be edited. Keep the original field refs across saves. */
import {
  PDFArray, PDFCheckBox, PDFDict, PDFDropdown, PDFHexString, PDFName, PDFNumber, PDFOptionList,
  PDFRadioGroup, PDFString, PDFTextField, type PDFDocument, type PDFField,
} from "pdf-lib";
import { toRotation, userToView, visibleBox, type ViewRect } from "../pdf-shared/page-box";

interface Widget {
  page: number;
  rect: ViewRect;
  option?: string;
}

export interface FormField {
  id: string;
  label: string;
  widgets: Widget[];
  kind: "text" | "multiline" | "check" | "choice" | "radio";
  initial: string;
  options?: string[];
  maxLength?: number;
}

const key = PDFName.of;

/** getForm removes XFA. A full rewrite also invalidates existing digital signatures. */
export function protectedForm(doc: PDFDocument) {
  const form = doc.catalog.lookup(key("AcroForm"));
  if (form instanceof PDFDict && form.has(key("XFA"))) return "xfa";
  const permissions = doc.catalog.lookup(key("Perms"));
  if (permissions instanceof PDFDict && permissions.has(key("DocMDP"))) return "signed";
  for (const [, dict] of doc.context.enumerateIndirectObjects()) {
    if (!(dict instanceof PDFDict)) continue;
    if (dict.has(key("ByteRange")) || (dict.lookup(key("FT")) === key("Sig") && dict.has(key("V")))) return "signed";
  }
  // Also cover direct field dictionaries and inherited field types.
  const roots = form instanceof PDFDict && form.lookup(key("Fields"));
  if (roots instanceof PDFArray) {
    const stack = roots.asArray().map((ref) => ({ ref, signed: false }));
    const seen = new Set<PDFDict>();
    while (stack.length) {
      const { ref, signed } = stack.pop()!;
      const dict = doc.context.lookup(ref);
      if (!(dict instanceof PDFDict) || seen.has(dict)) continue;
      seen.add(dict);
      const signature = signed || dict.lookup(key("FT")) === key("Sig");
      if (signature && dict.has(key("V"))) return "signed";
      const kids = dict.lookup(key("Kids"));
      if (kids instanceof PDFArray) {
        for (const kid of kids.asArray()) stack.push({ ref: kid, signed: signature });
      }
    }
  }
  return null;
}

function describeField(field: PDFField, positions: Map<PDFDict, Widget>): FormField | undefined {
  if (field.isReadOnly()) return;
  const annotations = field.acroField.getWidgets();
  const widgets: Widget[] = [];
  for (const annotation of annotations) {
    const position = positions.get(annotation.dict);
    if (!position) return;
    widgets.push(position);
  }
  if (!widgets.length) return;
  const title = field.acroField.dict.lookup(key("TU"));
  const label = title instanceof PDFString || title instanceof PDFHexString ? title.decodeText() : field.getName();
  if (!label?.trim()) return;
  const shared = { id: field.ref.toString(), label, widgets };
  if (field instanceof PDFTextField) {
    if (field.isPassword() || field.isFileSelector() || field.isRichFormatted()) return;
    return {
      ...shared, kind: field.isMultiline() ? "multiline" : "text",
      initial: (field.getText() ?? "").replace(/\r\n?/g, "\n"), maxLength: field.getMaxLength(),
    };
  }
  if (field instanceof PDFCheckBox) {
    const on = field.acroField.getOnValue();
    if (annotations.some((annotation) => annotation.getOnValue() !== on)) return;
    const value = field.acroField.getValue();
    if (value !== key("Off") && value !== (on ?? key("Yes"))) return;
    return { ...shared, kind: "check", initial: value === key("Off") ? "" : "on" };
  }
  if (field instanceof PDFRadioGroup) {
    const options = field.getOptions();
    if (options.length !== annotations.length || new Set(options).size !== options.length || options.includes("")) return;
    return {
      ...shared, kind: "radio", options, initial: field.getSelected() ?? "",
      widgets: widgets.map((widget, i) => ({ ...widget, option: options[i] })),
    };
  }
  if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
    if (field.isMultiselect()) return;
    const options = field.getOptions();
    if (!options.length || new Set(options).size !== options.length || options.includes("")) return;
    const selected = field.getSelected()[0] ?? "";
    const index = field.acroField.getOptions().findIndex((opt) => opt.value.decodeText() === selected);
    const initial = options[index] ?? selected;
    if (initial && !options.includes(initial)) return;
    return { ...shared, kind: "choice", options, initial };
  }
}

export function inspectForm(doc: PDFDocument) {
  const { context } = doc;
  const form = doc.catalog.lookup(key("AcroForm"));
  const fields = form instanceof PDFDict && form.lookup(key("Fields"));
  const blocked = protectedForm(doc);
  let interactive = (fields instanceof PDFArray && fields.size() > 0) || blocked === "xfa";
  const positions = new Map<PDFDict, Widget>();
  const widgets = doc.getPages().map((page, index) => {
    const rects: ViewRect[] = [];
    const annots = page.node.lookup(key("Annots"));
    if (!(annots instanceof PDFArray)) return rects;
    const box = visibleBox(page.getMediaBox(), page.getCropBox());
    const rotation = toRotation(page.getRotation().angle);
    for (const ref of annots.asArray()) {
      const widget = context.lookup(ref);
      if (!(widget instanceof PDFDict) || widget.lookup(key("Subtype")) !== key("Widget")) continue;
      interactive = true;
      const flags = widget.lookup(key("F"));
      if (flags instanceof PDFNumber && (flags.asNumber() & (2 | 32))) continue; // Hidden or NoView
      const rect = widget.lookup(key("Rect"));
      if (!(rect instanceof PDFArray) || rect.size() !== 4) continue;
      const coords = rect.asArray().map((v) => context.lookup(v));
      if (!coords.every((v) => v instanceof PDFNumber)) continue;
      const a = userToView(coords[0]!.asNumber(), coords[1]!.asNumber(), box, rotation);
      const b = userToView(coords[2]!.asNumber(), coords[3]!.asNumber(), box, rotation);
      const w = Math.abs(b.x - a.x);
      const h = Math.abs(b.y - a.y);
      if (!w || !h) continue;
      const area = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w, h };
      rects.push(area);
      positions.set(widget, { page: index, rect: area });
    }
    return rects;
  });
  const editable: FormField[] = [];
  if (!blocked && fields instanceof PDFArray && fields.size() && positions.size) {
    try {
      for (const field of doc.getForm().getFields()) {
        const description = describeField(field, positions);
        if (description) editable.push(description);
      }
    } catch {
      // Malformed forms still reserve their widget rectangles.
      editable.length = 0;
    }
  }
  return { interactive, widgets, editable, blocked };
}

export class FieldWriteError extends Error {
  constructor(readonly fieldId: string) {
    super("Could not write PDF form field");
  }
}

export function writeFields(doc: PDFDocument, changes: ReadonlyMap<string, string>) {
  if (!changes.size) return;
  const form = doc.getForm();
  const fields = new Map(form.getFields().map((field) => [field.ref.toString(), field]));
  for (const [id, value] of changes) {
    try {
      const field = fields.get(id);
      if (!field || field.isReadOnly()) throw new FieldWriteError(id);
      if (field instanceof PDFTextField && !field.isPassword() && !field.isFileSelector() && !field.isRichFormatted()) {
        field.setText(value);
        field.defaultUpdateAppearances(form.getDefaultFont());
      } else if (field instanceof PDFCheckBox && (value === "on" || !value)) {
        // A widget without an on appearance would otherwise keep /AS /Off even after check().
        if (!field.acroField.getOnValue()) field.defaultUpdateAppearances();
        if (value) field.check();
        else field.uncheck();
      } else if (field instanceof PDFRadioGroup) {
        field.select(value);
      } else if ((field instanceof PDFDropdown || field instanceof PDFOptionList) && !field.isMultiselect()) {
        const index = field.getOptions().indexOf(value);
        if (value && index < 0) throw new FieldWriteError(id);
        if (value) field.select(value);
        else field.clear();
        field.defaultUpdateAppearances(form.getDefaultFont());
        // pdf-lib uses the visible label for both the appearance and /V. Restore the export code.
        const choice = field.acroField.getOptions()[index];
        if (choice) field.acroField.dict.set(key("V"), choice.value);
      } else throw new FieldWriteError(id);
    } catch {
      throw new FieldWriteError(id);
    }
  }
}
