/**
 * Git view (`gitView` action, `d` key): shows the presentation as it is in the last commit,
 * on the same slide and step, to compare it with the files being changed. The history panel
 * (deck/history.js) opens any other version the same way.
 *
 * Nothing is written and no file moves. The committed files are read by tools/serve.py from
 * the Git objects, at `<presentation>/__at/<commit>/`, and that page is laid over the stage in
 * a frame without any interface (`?thumb`). The current version keeps living under it.
 */
import { t } from "./i18n.js";

const READY_MS = 15000;
const POLL_MS = 40;
/** What still works while the committed version is shown: moving around, nothing that edits. */
const ALLOWED = new Set(["next", "prev", "first", "last", "fullscreen", "options", "overview", "home", "presenter", "gitView", "history"]);
/** Parts of the editor that change the slides: using them goes back to the current version. */
const EDITING = '.ed-toolbar, .ed-panel, .ed-dropdown, [data-menu="edit"], [data-menu="slide"]';

/**
 * `entries()`: the entries of slides.json. `position()`: `{ index, step }` shown by the deck.
 * `onChange()`: the view was switched, or found to be available or not.
 */
export function createGitView({ stage, available, entries, position, onChange }) {
  // `target`: the version asked by the history panel, or null for the last commit. `frame`
  // shows `sha`, while `pending` loads the next one.
  const state = { on: false, head: null, target: null, sha: null, failed: false, committed: [], frame: null, pending: null };

  const layer = document.createElement("div");
  layer.className = "git-view";
  layer.innerHTML = `<p class="git-view-missing"></p><button class="git-view-badge" tabindex="-1"></button>`;
  const missing = layer.querySelector(".git-view-missing");
  const badge = layer.querySelector(".git-view-badge");

  const wanted = () => state.target?.id ?? state.head;

  /** Asks the server for the last commit that holds this presentation, or null. */
  async function refreshHead() {
    let head = null;
    try {
      const response = await fetch(new URL("__at", location.href), { cache: "no-store" });
      if (response.ok) head = (await response.json()).head ?? null;
    } catch {}
    const changed = Boolean(head) !== Boolean(state.head);
    state.head = head;
    if (changed) onChange();
  }

  /** Opens the committed presentation in the frame, unless that commit is already there. */
  async function load() {
    const sha = wanted();
    state.pending?.frame.remove();
    state.pending = null;
    state.failed = false;
    if (state.sha === sha) return paint();
    const base = new URL(`__at/${sha}/`, location.href);
    const frame = document.createElement("iframe");
    frame.tabIndex = -1;
    const pending = (state.pending = { sha, frame });
    paint();
    try {
      const response = await fetch(new URL("slides.json", base), { cache: "no-store" });
      if (!response.ok) throw new Error(response.statusText);
      const { slides = [] } = await response.json();
      if (state.pending !== pending) return;
      frame.src = `${base.pathname}?thumb`;
      layer.prepend(frame);
      const limit = performance.now() + READY_MS;
      while (!frame.contentWindow?.deck) {
        if (performance.now() > limit) throw new Error("timeout");
        await new Promise((done) => setTimeout(done, POLL_MS));
        if (state.pending !== pending) return;
      }
      // The version shown until now leaves once the new one is ready.
      state.frame?.remove();
      frame.classList.add("ready");
      Object.assign(state, { sha, frame, committed: slides, pending: null });
    } catch (error) {
      if (state.pending !== pending) return;
      console.warn("Git view", error);
      frame.remove();
      Object.assign(state, { failed: true, pending: null });
    }
    paint();
  }

  /** Shows the committed slide that matches the current one, on the same step. */
  function paint() {
    layer.classList.toggle("on", state.on);
    if (!state.on) return;
    const { index, step } = position();
    const usable = state.frame && !state.failed;
    const match = usable ? matching(entries(), state.committed, index) : -1;
    const absent = Boolean(usable) && match < 0;
    layer.classList.toggle("shown", match >= 0);
    layer.classList.toggle("absent", absent);
    if (match >= 0) state.frame.contentWindow.deck.goto(match + 1, step + 1);
    missing.textContent = t("gitView.missing");
    const ready = !state.failed && !state.pending && state.sha === wanted();
    const status = state.failed ? "failed" : ready ? "badge" : "loading";
    badge.textContent = ready && state.target ? state.target.label : t(`gitView.${status}`, { commit: state.sha?.slice(0, 7) ?? "" });
    badge.title = t("gitView.back");
  }

  /** Switches the view, on the last commit or on `target` (`{ id, label }`). */
  async function toggle(on = !state.on, target = null) {
    if (on && !available) return;
    if (on === state.on && target?.id === state.target?.id) return;
    state.on = on;
    state.target = on ? target : null;
    if (on) {
      document.activeElement?.blur?.();
      await refreshHead();
      if (!state.on) return;
      state.on = Boolean(wanted());
    }
    paint();
    onChange();
    if (state.on) await load();
  }

  if (available) {
    stage.appendChild(layer);
    badge.addEventListener("click", () => toggle(false));
    refreshHead();
    // A commit may have been made meanwhile, in a terminal or by an agent.
    addEventListener("focus", async () => {
      await refreshHead();
      if (!state.on) return;
      if (wanted()) load();
      else toggle(false);
    });
    const leave = () => state.on && toggle(false);
    addEventListener("pointerdown", (event) => {
      const strip = event.button === 2 && event.target.closest?.(".ed-film");
      if (strip || event.target.closest?.(EDITING)) leave();
    }, true);
    addEventListener("paste", leave, true);
    addEventListener("drop", leave, true);
  }

  return {
    toggle,
    active: () => state.on,
    /** Version shown, or null for the current files. */
    shown: () => (state.on ? wanted() : null),
    /** True when the presentation has a committed version. */
    available: () => Boolean(state.head),
    /** The deck moved to another slide or step. */
    sync: () => state.on && paint(),
    allows: (action) => ALLOWED.has(action),
  };
}

/**
 * Position in `after` of the slide at `index` in `before`, or -1. The same entry comes first,
 * then the same file and export (its arguments may have changed). A slide listed several times
 * is matched by rank.
 */
function matching(before, after, index) {
  const whole = (entry) => JSON.stringify(typeof entry === "string" ? { src: entry } : entry);
  const source = (entry) => (typeof entry === "string" ? entry : `${entry.src}#${entry.export ?? ""}`).replace(/#$/, "");
  for (const id of [whole, source]) {
    const wanted = id(before[index]);
    const rank = before.slice(0, index).filter((entry) => id(entry) === wanted).length;
    const found = after.flatMap((entry, i) => (id(entry) === wanted ? [i] : []));
    if (found.length > rank) return found[rank];
  }
  return -1;
}
