import { h } from "../pdf-shared/dom";
import type { Size } from "../pdf-shared/page-box";
import type { FormField } from "./forms";

interface FieldPanel {
  id: string;
  panel: HTMLDetailsElement;
  list: HTMLElement;
  layer: HTMLElement;
  page: number;
  size: Size;
  fields: FormField[];
  changes: Map<string, string>;
  onChange: (field: FormField, value: string, start: boolean) => void;
}

/** One full-size control per field. Repeated widgets jump to the same control and share its value. */
export function renderFields({ id, panel, list, layer, page, size, fields, changes, onChange }: FieldPanel) {
  list.replaceChildren();
  layer.replaceChildren();
  for (const [index, field] of fields.entries()) {
    const widgets = field.widgets.filter((widget) => widget.page === page);
    if (!widgets.length) continue;
    const value = changes.get(field.id) ?? field.initial;
    const group = h("fieldset", { className: "sign-field" }, h("legend", { text: field.label }));
    const pins = widgets.map(({ rect, option }) => {
      const pin = h("button", {
        type: "button", className: "sign-field-pin", "aria-label": option ? `${field.label}, ${option}` : field.label,
      });
      pin.style.left = `${rect.x / size.width * 100}%`;
      pin.style.top = `${rect.y / size.height * 100}%`;
      pin.style.width = `${rect.w / size.width * 100}%`;
      pin.style.height = `${rect.h / size.height * 100}%`;
      pin.addEventListener("click", () => {
        panel.open = true;
        const inputs = group.querySelectorAll<HTMLElement>("input, textarea, select");
        const selected = option ? field.options!.indexOf(option) : 0;
        inputs[selected]?.focus();
      });
      layer.append(pin);
      return { pin, option };
    });
    function preview(current: string) {
      for (const { pin, option } of pins) {
        const changed = current !== field.initial;
        pin.toggleAttribute("data-changed", changed);
        const label = field.kind === "check" ? (current ? "✓" : "") :
          field.kind === "radio" ? (option === current ? "●" : "") : current;
        pin.textContent = changed ? label : "";
      }
    }
    function edit(current: string, start = true) {
      onChange(field, current, start);
      preview(current);
    }
    group.addEventListener("focusin", () => pins.forEach(({ pin }) => pin.toggleAttribute("data-active", true)));
    group.addEventListener("focusout", () => pins.forEach(({ pin }) => pin.removeAttribute("data-active")));
    preview(value);

    const attrs = { "aria-label": field.label, autocomplete: "off", spellcheck: "false" };
    if (field.kind === "radio") {
      for (const option of field.options!) {
        const radio = h("input", { type: "radio", name: `${id}-field-${index}`, checked: value === option });
        radio.addEventListener("change", () => { if (radio.checked) edit(option); });
        group.append(h("label", {}, radio, option));
      }
    } else if (field.kind === "check") {
      const check = h("input", { ...attrs, type: "checkbox", checked: value === "on" });
      check.addEventListener("change", () => edit(check.checked ? "on" : ""));
      group.replaceChildren(h("label", {}, check, field.label));
    } else if (field.kind === "choice") {
      const select = h("select", attrs, h("option", { value: "", text: "…" }));
      for (const option of field.options!) select.append(h("option", { value: option, text: option }));
      select.value = value;
      select.addEventListener("change", () => edit(select.value));
      group.append(select);
    } else {
      const input = field.kind === "text" ? h("input", { ...attrs, type: "text" }) : h("textarea", { ...attrs, rows: 3 });
      input.value = value;
      if (field.maxLength !== undefined && field.maxLength >= 0) input.maxLength = field.maxLength;
      // Coalesce a typing session so Undo can revert a whole answer.
      let first = true;
      input.addEventListener("blur", () => { first = true; });
      input.addEventListener("input", () => {
        edit(input.value, first);
        first = false;
      });
      group.append(input);
    }
    list.append(group);
  }
  panel.hidden = !list.childElementCount;
}
