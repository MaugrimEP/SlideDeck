/**
 * Uncommitted Git diff status per slide (green: additions only, red: deletions only,
 * orange: updates). Controlled by `settings.gitGlow` (on by default) and resilient when
 * the deck has no Git repository or is opened without tools/serve.py.
 */
import { exported, hasHome, onSettings, settings, thumbnail } from "./ui.js";

const cleanPath = (src) => src.replace(/^\.\//, "");

/** Combines statuses of a slide's files (its source and optional overlay). */
function combine(statuses) {
  if (!statuses.length) return null;
  if (statuses.every((kind) => kind === "added")) return "added";
  if (statuses.every((kind) => kind === "deleted")) return "deleted";
  return "updated";
}

export function createGitStatus({ entries, onChange }) {
  const available = !exported() && !thumbnail() && hasHome();
  const state = { git: false, files: {} };
  let requestId = 0;

  function statusOf(index) {
    if (!settings.gitGlow || !state.git) return null;
    const entry = entries()[index];
    if (!entry) return null;
    const kinds = [entry.src, entry.overlay]
      .filter(Boolean)
      .map((src) => state.files[cleanPath(src)])
      .filter(Boolean);
    return combine(kinds);
  }

  async function refresh() {
    if (!available || !settings.gitGlow) {
      const had = state.git || Object.keys(state.files).length > 0;
      state.git = false;
      state.files = {};
      if (had) onChange();
      return;
    }
    const id = ++requestId;
    try {
      const response = await fetch(new URL("__git", location.href), { cache: "no-store" });
      if (!response.ok) throw new Error(response.statusText);
      const data = await response.json();
      if (id !== requestId || !settings.gitGlow) return;
      state.git = Boolean(data?.git);
      state.files = state.git && data?.files && typeof data.files === "object" ? data.files : {};
    } catch {
      if (id !== requestId) return;
      state.git = false;
      state.files = {};
    }
    onChange();
  }

  if (available) {
    let lastEnabled = null;
    onSettings((current) => {
      const enabled = Boolean(current.gitGlow);
      if (enabled === lastEnabled) return;
      lastEnabled = enabled;
      refresh();
    });
    addEventListener("focus", () => {
      if (settings.gitGlow) refresh();
    });
  }

  return { statusOf, refresh };
}
