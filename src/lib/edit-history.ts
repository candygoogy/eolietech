import { button } from "../tools/pdf-shared/dom";
import type { ToolCtx } from "../tools/types";

/** Bounded snapshots of plain edit data only. Call commit once per gesture, not per pointer event. */
export function editHistory<T>(
  root: HTMLElement, anchor: HTMLElement, ctx: ToolCtx,
  read: () => T, apply: (state: T) => void, blocked: () => boolean,
) {
  const states: string[] = [];
  let index = -1;
  let restoring = false;
  const undo = button(ctx.t("tool.undo"), { variant: "ghost", onClick: () => move(-1) });
  const redo = button(ctx.t("tool.redo"), { variant: "ghost", onClick: () => move(1) });
  undo.setAttribute("aria-keyshortcuts", "Control+z Meta+z");
  redo.setAttribute("aria-keyshortcuts", "Control+Shift+z Meta+Shift+z Control+y");
  anchor.before(undo, redo);

  function sync() {
    undo.disabled = index <= 0 || blocked();
    redo.disabled = index >= states.length - 1 || blocked();
  }

  function move(delta: number) {
    if (blocked() || index + delta < 0 || index + delta >= states.length) return;
    const focused = document.activeElement;
    restoring = true;
    try {
      index += delta;
      apply(JSON.parse(states[index]!));
    } finally {
      restoring = false;
      sync();
    }
    if (focused && (!focused.isConnected || focused === undo && undo.disabled || focused === redo && redo.disabled)) {
      (delta < 0 ? redo : undo).focus({ preventScroll: true });
    }
  }

  root.addEventListener("keydown", (e) => {
    if (e.defaultPrevented || !(e.ctrlKey || e.metaKey) || e.altKey || e.isComposing ||
        (e.target as HTMLElement).closest("input,textarea,select,[contenteditable]")) return;
    const key = e.key.toLowerCase();
    if (key !== "z" && key !== "y" || index < 0 || blocked()) return;
    e.preventDefault();
    move(key === "y" || e.shiftKey ? 1 : -1);
  });

  function commit() {
    if (restoring) return;
    const state = JSON.stringify(read());
    if (state === states[index]) return;
    states.splice(index + 1);
    states.push(state);
    if (states.length > 51) states.shift();
    index = states.length - 1;
    sync();
  }

  function clear() {
    states.length = 0;
    index = -1;
    sync();
  }
  sync();
  return { commit, clear, sync };
}
