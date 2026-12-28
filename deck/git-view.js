/**
 * Git view (`gitView` action, `d` key): shows the presentation as it is in the last commit,
 * on the same slide and step, to compare it with the files being changed.
 *
 * Nothing is written and no file moves. The committed files are read by tools/serve.py from
 * the Git objects, at `<presentation>/__at/<commit>/`, and that page is laid over the stage in
 * a frame without any interface (`?thumb`). The current version keeps living under it.
 */
import { t } from "./i18n.js";

const READY_MS = 15000;
const POLL_MS = 40;
/** What still works while the committed version is shown: moving around, nothing that edits. */
const ALLOWED = new Set(["next", "prev", "first", "last", "fullscreen", "options", "overview", "home", "presenter", "gitView"]);
/** Parts of the editor that change the slides: using them goes back to the current version. */
const EDITING = '.ed-toolbar, .ed-panel, .ed-dropdown, [data-menu="edit"], [data-menu="slide"]';

/**
 * `entries()`: the entries of slides.json. `position()`: `{ index, step }` shown by the deck.
 * `onChange()`: the view was switched, or found to be available or not.
 */
export function createGitView({ stage, available, entries, position, onChange }) {
  const state = { on: false, head: null, sha: null, ready: false, failed: false, committed: [], frame: null };

  const layer = document.createElement("div");
  layer.className = "git-view";
  layer.innerHTML = `<p class="git-view-missing"></p><button class="git-view-badge" tabindex="-1"></button>`;
  const missing = layer.querySelector(".git-view-missing");
  const badge = layer.querySelector(".git-view-badge");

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
    const sha = state.head;
    if (state.sha === sha && !state.failed) return;
    state.frame?.remove();
    const base = new URL(`__at/${sha}/`, location.href);
    const frame = document.createElement("iframe");
    frame.tabIndex = -1;
    Object.assign(state, { sha, frame, ready: false, failed: false, committed: [] });
    paint();
    try {
      const response = await fetch(new URL("slides.json", base), { cache: "no-store" });
      if (!response.ok) throw new Error(response.statusText);
      const { slides = [] } = await response.json();
      if (state.frame !== frame) return;
      frame.src = `${base.pathname}?thumb`;
      layer.prepend(frame);
      const limit = performance.now() + READY_MS;
      while (!frame.contentWindow?.deck) {
        if (performance.now() > limit) throw new Error("timeout");
        await new Promise((done) => setTimeout(done, POLL_MS));
        if (state.frame !== frame) return;
      }
      state.committed = slides;
      state.ready = true;
    } catch (error) {
      if (state.frame !== frame) return;
      console.warn("Git view", error);
      state.failed = true;
    }
    paint();
  }

  /** Shows the committed slide that matches the current one, on the same step. */
  function paint() {
    layer.classList.toggle("on", state.on);
    if (!state.on) return;
    const { index, step } = position();
    const match = state.ready ? matching(entries(), state.committed, index) : -1;
    const absent = state.ready && match < 0;
    layer.classList.toggle("shown", state.ready && !absent);
    layer.classList.toggle("absent", absent);
    if (match >= 0) state.frame.contentWindow.deck.goto(match + 1, step + 1);
    missing.textContent = t("gitView.missing");
    const status = state.failed ? "failed" : state.ready ? "badge" : "loading";
    badge.textContent = t(`gitView.${status}`, { commit: state.sha?.slice(0, 7) ?? "" });
    badge.title = t("gitView.back");
  }

  async function toggle(on = !state.on) {
    if (on === state.on || (on && !available)) return;
    state.on = on;
    if (on) {
      document.activeElement?.blur?.();
      await refreshHead();
      if (!state.on) return;
      state.on = Boolean(state.head);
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
      if (state.head) load();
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
