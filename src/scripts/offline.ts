import { changeOffline, inspectOffline, type Action } from "../lib/offline";
import { formatBytes } from "../lib/tool-ui";

const installation = document.getElementById("installation")!;
const install = document.querySelector<HTMLButtonElement>("#install")!;
installation.hidden = matchMedia("(display-mode: standalone)").matches;

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  install.hidden = false;
  install.onclick = async () => {
    install.hidden = true;
    await (event as Event & { prompt(): Promise<unknown> }).prompt();
  };
});
window.addEventListener("appinstalled", () => { installation.hidden = true; });

const actions = ["save", "remove", "saveModels", "removeModels"] as const;
const button = (action: Action) => document.querySelector<HTMLButtonElement>(`#${action}`)!;
const feedback = document.getElementById("feedback")!;
const message = document.getElementById("message")!;
const progress = feedback.querySelector("progress")!;
const copy = feedback.dataset;
const tools = document.getElementById("tools-state")!;
const models = document.getElementById("models-state")!;
const openTools = document.getElementById("open-tools")!;
let state: Awaited<ReturnType<typeof inspectOffline>>;
let busy = false;

async function refresh(result?: string) {
  try {
    state = await inspectOffline();
    const { ready, needsUpdate, online, modelsReady, toolsBytes, modelsBytes } = state;
    const label = needsUpdate ? tools.dataset.update : ready ? tools.dataset.ready : "";
    tools.textContent = [label, toolsBytes && formatBytes(toolsBytes)].filter(Boolean).join(" · ");
    models.textContent = [modelsReady && models.dataset.ready, modelsBytes && formatBytes(modelsBytes)].filter(Boolean).join(" · ");
    openTools.hidden = !ready;
    button("save").hidden = !online || (ready && !needsUpdate);
    button("save").textContent = needsUpdate ? button("save").dataset.update! : button("save").dataset.save!;
    button("saveModels").hidden = !online || !ready || needsUpdate || modelsReady;
    button("remove").hidden = !state.hasTools;
    button("removeModels").hidden = !state.hasModels;
    message.textContent = result ?? (online ? "" : copy.connect!);
  } catch {
    for (const action of actions) button(action).hidden = true;
    message.textContent = copy.unavailable!;
  }
}

async function change(action: Action) {
  if (busy) return;
  busy = true;
  const trigger = button(action);
  trigger.parentElement!.after(feedback);
  for (const key of actions) button(key).disabled = true;
  message.textContent = copy.working!;
  try {
    await changeOffline(action, state.index, (loaded, total) => {
      progress.hidden = false;
      progress.max = total;
      progress.value = loaded;
    });
    await refresh(copy.done);
  } catch {
    await refresh(copy.error);
  } finally {
    progress.hidden = true;
    for (const key of actions) button(key).disabled = false;
    busy = false;
    if (trigger.hidden) {
      message.tabIndex = -1;
      message.focus({ preventScroll: true });
    }
  }
}

if ("serviceWorker" in navigator && "caches" in window && "locks" in navigator) {
  for (const action of actions) button(action).onclick = () => change(action);
  const check = () => { if (!busy) void refresh(); };
  window.addEventListener("online", check);
  window.addEventListener("offline", check);
  window.addEventListener("pageshow", (event) => { if (event.persisted) check(); });
  check();
} else {
  message.textContent = copy.unavailable!;
}
