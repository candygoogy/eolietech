import { expect, it } from "vitest";
import { encodeSettings, restoreSettings } from "./settings-link";

function controls() {
  const size = document.createElement("input");
  size.type = "number";
  size.min = "1";
  size.max = "20000";
  const format = document.createElement("select");
  for (const value of ["jpg", "webp"]) {
    const option = document.createElement("option");
    option.value = value;
    format.append(option);
  }
  const lock = document.createElement("input");
  lock.type = "checkbox";
  return { size, format, lock };
}

it("round-trips optional sizes, bounded numbers and checkboxes without including other page inputs", () => {
  for (const n of ["", "1", "25", "854", "19999", "20000"]) {
    for (const lock of [true, false]) {
      const fields = controls();
      fields.size.value = n;
      fields.format.value = "webp";
      fields.lock.checked = lock;
      const hash = encodeSettings(fields)!;
      const copy = controls();
      expect(restoreSettings(copy, hash)).toBe(true);
      expect([copy.size.value, copy.format.value, copy.lock.checked]).toEqual([n, "webp", lock]);
    }
  }
});

it("keeps the colour whitelist when a browser falls back to a plain text control", () => {
  const color = document.createElement("input");
  color.type = "color";
  Object.defineProperty(color, "type", { value: "text" });
  color.value = "#abcdef";
  expect(encodeSettings({ color })).toBe("#settings&color=%23abcdef");
  expect(restoreSettings({ color }, "#settings&color=private")).toBe(false);
  expect(restoreSettings({ color }, "#settings&color=%23112233")).toBe(true);
  expect(color.value).toBe("#112233");
});

it("rejects malformed, oversized, duplicate or unrecognized settings atomically", () => {
  const fields = controls();
  const valid = "#settings&size=512&format=jpg&lock=1";
  for (const hash of [
    valid + "&size=510", valid + "&private=query", valid + "a".repeat(513),
    "#settings&size=512&format=svg&lock=1", "#settings&size=1&format=jpg",
    ...["0", "-1", "1.5", "20001", "1e2", "NaN", "%FF", "one"].map((n) => valid.replace("512", n)),
  ]) {
    expect(restoreSettings(fields, hash)).toBe(false);
    expect(fields.size.value).toBe("");
    expect(fields.lock.checked).toBe(false);
  }
  for (const type of ["text", "hidden", "password", "file", "email"]) {
    const input = document.createElement("input");
    input.type = type;
    expect(encodeSettings({ input })).toBeNull();
    expect(restoreSettings({ input }, "#settings&input=123")).toBe(false);
  }
});
