import type { ToolCtx } from "../tools/types";

// Only controls explicitly registered by each tool are eligible. Text, passwords,
// filenames and arbitrary document values never enter a settings link.
type Control = HTMLInputElement | HTMLSelectElement | HTMLInputElement[];
type Fields = Record<string, Control>;

function valid(field: Control, value: string): boolean {
  if (Array.isArray(field)) return field.some((input) => input.type === "radio" && input.value === value);
  if (field instanceof HTMLSelectElement) return Array.from(field.options).some((o) => o.value === value);
  // WebKit can expose type="color" as a text control. Still allow only a six-digit hex colour.
  switch (field.getAttribute("type")) {
    case "checkbox": return value === "1" || value === "0";
    case "color": return /^#[0-9a-f]{6}$/i.test(value);
    case "range":
    case "number":
      return (value === "" && field.type === "number" && !field.required)
        || (/^[1-9]\d{0,4}$/.test(value) && +value >= +field.min && +value <= +field.max);
    default: return false;
  }
}

export function encodeSettings(fields: Fields): string | null {
  const values = new URLSearchParams();
  for (const [key, field] of Object.entries(fields)) {
    const control = Array.isArray(field) ? field.find((input) => input.checked) : field;
    if (!control || !control.validity.valid || control.getAttribute("aria-invalid") === "true") return null;
    const value = control.type === "checkbox" ? String(Number((control as HTMLInputElement).checked)) : control.value;
    if (!valid(field, value)) return null;
    values.set(key, value);
  }
  return "#settings&" + values;
}

export function restoreSettings(fields: Fields, hash: string): boolean {
  if (!hash.startsWith("#settings&") || hash.length > 512) return false;
  const values = new URLSearchParams(hash.slice(10));
  const entries = Object.entries(fields);
  if (values.size !== entries.length || entries.some(([key, field]) =>
    !values.has(key) || !valid(field, values.get(key)!))) return false;
  for (const [key, field] of entries) {
    const value = values.get(key)!;
    if (Array.isArray(field)) field.find((input) => input.value === value)!.checked = true;
    else if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = value === "1";
    else field.value = value;
  }
  return true;
}

export function settingsLink(el: HTMLElement, ctx: ToolCtx, fields: Fields, update: () => void) {
  const button = el.parentElement?.querySelector<HTMLButtonElement>("[data-share-settings]");
  if (!button) return;
  const status = button.nextElementSibling!;
  status.replaceChildren();
  button.title = ctx.t("tool.settingsHint");
  if (restoreSettings(fields, location.hash)) {
    for (const field of Object.values(fields)) {
      if (field instanceof HTMLInputElement && field.type === "range") field.dispatchEvent(new Event("input"));
    }
    update();
  }
  let revision = 0;
  const clear = () => { revision++; status.replaceChildren(); };
  // The host survives back/forward navigation. Listen on the current tool's form only.
  const form = el.querySelector(".tool") ?? el;
  form.addEventListener("input", clear);
  form.addEventListener("change", clear);
  button.onclick = async () => {
    clear();
    const id = revision;
    const hash = encodeSettings(fields);
    if (!hash) {
      status.textContent = ctx.t("tool.settingsInvalid");
      return;
    }
    const link = location.origin + location.pathname + hash;
    try {
      await navigator.clipboard.writeText(link);
      if (revision === id) status.textContent = ctx.t("tool.settingsCopied") + ". " + ctx.t("tool.settingsHint");
    } catch {
      if (revision !== id) return;
      const input = document.createElement("input");
      input.readOnly = true;
      input.value = link;
      input.setAttribute("aria-label", ctx.t("tool.copySettings"));
      status.append(ctx.t("tool.settingsHint"), " ", input);
      input.select();
    }
  };
}
