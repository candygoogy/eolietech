import { describe, expect, it } from "vitest";
import { userToView, viewToUser, visibleBox, type Box, type Rotation, type ViewRect } from "../pdf-shared/page-box";
import { centeredInField, drawParams, drawnCorners, fitInside, minTextWidth, nudge, placeAt, placeLine, refitText, resizeFromCorner } from "./geometry";

/** A Letter-ish page whose visible box is offset from the origin (CropBox inside a larger MediaBox). */
const media: Box = { x: 0, y: 0, width: 700, height: 900 };
const crop: Box = { x: 50, y: 30, width: 600, height: 800 };
const box = visibleBox(media, crop);

/** The rectangle an image drawn with drawParams covers, back in view coordinates. */
function landed(rect: ViewRect, rotation: Rotation): ViewRect {
  const corners = drawnCorners(drawParams(rect, box, rotation)).map((c) => userToView(c.x, c.y, box, rotation));
  const xs = corners.map((c) => c.x);
  const ys = corners.map((c) => c.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

describe("view <-> PDF user space", () => {
  it.each([0, 90, 180, 270] as Rotation[])("draws an image exactly on the placed rectangle at rotation %i", (r) => {
    const rect = { x: 100, y: 420, w: 150, h: 50 };
    const p = drawParams(rect, box, r);
    expect(p.rotate).toBe(r);
    expect([p.width, p.height]).toEqual([150, 50]);
    const got = landed(rect, r);
    for (const k of ["x", "y", "w", "h"] as const) expect(got[k]).toBeCloseTo(rect[k], 9);
  });

  it("anchors the image at its on-screen bottom-left corner, upright for the reader", () => {
    // Rotated 90: the page is turned clockwise on screen, so the image is drawn turned
    // counter-clockwise: its "up" runs toward -x in user space and its width toward +y.
    const p = drawParams({ x: 10, y: 20, w: 30, h: 5 }, box, 90);
    expect(viewToUser(10, 25, box, 90)).toEqual({ x: p.x, y: p.y });
    const [bl, br, , tl] = drawnCorners(p);
    expect(br!.y - bl!.y).toBeCloseTo(30);
    expect(tl!.x - bl!.x).toBeCloseTo(-5);
  });
});

describe("placing and editing in the view", () => {
  const page = { width: 600, height: 800 };

  it("avoids form widgets for automatic placement and ignores incidental overlaps", () => {
    const fields = [{ x: 240, y: 180, w: 120, h: 40 }];
    expect(centeredInField(placeLine(20, 4, page, []), fields)).toBe(true);
    expect(centeredInField(placeLine(20, 4, page, fields), fields)).toBe(false);
    expect(centeredInField({ x: 240, y: 219, w: 80, h: 20 }, fields)).toBe(false);
  });

  it("reuses the vacant space when the first of two lines was deleted", () => {
    const a = placeLine(20, 4, page, []);
    const b = placeLine(20, 4, page, [a]);
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.h);
    expect(placeLine(20, 4, page, [b])).toEqual(a);
  });

  it("finds space beside a tall mark, and keeps the new line on the page even when full", () => {
    const mark = { x: 0, y: 0, w: 520, h: 800 };
    expect(placeLine(20, 4, page, [mark]).x).toBe(520);
    expect(placeLine(20, 4, page, [{ ...mark, w: 600 }])).toEqual(placeLine(20, 4, page, []));
  });

  it("does not jump to the touch minimum when resizing a short initial on a phone", () => {
    const start = { x: 10, y: 80, w: 8, h: 16 };
    const min = minTextWidth(start.w / start.h);
    const larger = nudge(start, "ArrowRight", 1, true, page, min);
    expect(larger.w).toBe(9);
    expect(nudge(larger, "ArrowLeft", 1, true, page, min)).toEqual(start);
    expect(resizeFromCorner(larger, "se", -1, 0, page, min)).toEqual(start);
    expect(resizeFromCorner(start, "nw", 100, 0, page, min).h).toBeCloseTo(9.6);
  });

  it("keeps a resized text line aligned when editing and fits longer entries on a rotated page", () => {
    const r = { x: 100, y: 120, w: 60, h: 15 };
    expect(refitText(r, 10, page)).toEqual({ ...r, w: 150 });
    expect(refitText(r, 38, page)).toEqual({ ...r, x: 30, w: 570 });
    const edited = refitText(r, 60, { width: 480, height: 340 });
    expect(edited).toEqual({ x: 0, y: 120, w: 480, h: 8 });
    expect(landed(edited, 90)).toEqual(edited);
  });

  it("places centred on the click and keeps the box on the page", () => {
    expect(placeAt(300, 400, 150, 3, page)).toEqual({ x: 225, y: 375, w: 150, h: 50 });
    expect(placeAt(590, 5, 150, 3, page)).toEqual({ x: 450, y: 0, w: 150, h: 50 });
    // Wider than the page: scaled down, aspect kept.
    expect(fitInside({ x: 0, y: 0, w: 1200, h: 100 }, page)).toEqual({ x: 0, y: 0, w: 600, h: 50 });
  });

  it("resizes from a corner with the aspect kept and the opposite corner fixed", () => {
    const start = { x: 100, y: 100, w: 150, h: 50 };
    expect(resizeFromCorner(start, "se", 30, 0, page, 20)).toEqual({ x: 100, y: 100, w: 180, h: 60 });
    const nw = resizeFromCorner(start, "nw", 0, 10, page, 20);
    expect(nw).toEqual({ x: 130, y: 110, w: 120, h: 40 });
    // Never past the page edge or below the minimum.
    expect(resizeFromCorner(start, "se", 5000, 0, page, 20).w).toBe(500);
    expect(resizeFromCorner(start, "se", -5000, 0, page, 20).w).toBe(20);
  });

  it("nudges with arrows and resizes with Alt+arrows", () => {
    const r = { x: 100, y: 100, w: 150, h: 50 };
    expect(nudge(r, "ArrowRight", 10, false, page, 20)).toEqual({ x: 110, y: 100, w: 150, h: 50 });
    expect(nudge(r, "ArrowUp", 1, false, page, 20)).toEqual({ x: 100, y: 99, w: 150, h: 50 });
    expect(nudge({ ...r, x: 0 }, "ArrowLeft", 10, false, page, 20).x).toBe(0);
    expect(nudge(r, "ArrowDown", 15, true, page, 20)).toEqual({ x: 100, y: 100, w: 165, h: 55 });
    expect(nudge(r, "ArrowLeft", 15, true, page, 20)).toEqual({ x: 100, y: 100, w: 135, h: 45 });
  });
});
