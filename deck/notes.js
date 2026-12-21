/**
 * Speaker notes, written in the presenter view and saved to `notes.json` next to
 * `index.html` (through tools/serve.py). Without a server (exported page), they are read
 * from the export and edits stay in the browser.
 *
 * A note's key is the slide function's name and its occurrence (`planRecap#2`), so it
 * follows its slide when other slides are inserted before it.
 *
 * The same file keeps the hidden slides (eye icon of the overview, `g` key) under `hidden`,
 * with the same keys: navigation skips them, the overview can still open them.
 */
import { t } from "./i18n.js";
import { exported } from "./ui.js";

const SAVE_DELAY = 500;

export function noteKeys(names) {
  const seen = {};
  return names.map((name, i) => {
    if (!name) return `slide-${i + 1}`;
    seen[name] = (seen[name] ?? 0) + 1;
    return `${name}#${seen[name]}`;
  });
}

export function createNotes(keys) {
  const url = new URL("__notes", location.href);
  const localKey = `deck-notes:${url.pathname}`;
  const served = !exported() && location.protocol.startsWith("http");
  let notes = {};
  let hidden = new Set();
  let timer = null;
  const listeners = new Set();

  const ready = (async () => {
    try {
      if (served) {
        const response = await fetch(url, { cache: "no-store" });
        if (response.ok) {
          const data = await response.json();
          notes = data.notes ?? {};
          hidden = new Set(data.hidden ?? []);
        }
      } else {
        notes = { ...(window.__DECK_NOTES__ ?? {}) };
        hidden = new Set(window.__DECK_HIDDEN__ ?? []);
      }
    } catch {}
    try {
      const local = JSON.parse(localStorage.getItem(localKey)) ?? {};
      // Older local copies hold the notes only, newer ones { notes, hidden }.
      if (local.notes) {
        Object.assign(notes, local.notes);
        if (local.hidden) hidden = new Set(local.hidden);
      } else Object.assign(notes, local);
    } catch {}
    listeners.forEach((fn) => fn());
  })();

  let writing = Promise.resolve();

  /** Reads notes.json again after a change on disk, unless a note is being written. */
  async function reload() {
    await writing;
    if (!served || timer !== null) return;
    const before = JSON.stringify([notes, [...hidden]]);
    try {
      const response = await fetch(url, { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json();
      if (timer !== null || JSON.stringify([notes, [...hidden]]) !== before) return;
      notes = data.notes ?? {};
      hidden = new Set(data.hidden ?? []);
    } catch {}
  }

  async function flush(onStatus) {
    timer = null;
    const body = JSON.stringify({ version: 1, notes, hidden: [...hidden], updated: new Date().toISOString() }, null, 2);
    try {
      if (!served) throw new Error("no server");
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body });
      if (!response.ok) throw new Error(response.statusText);
      localStorage.removeItem(localKey);
      onStatus?.(t("notes.saved"));
    } catch {
      try {
        localStorage.setItem(localKey, JSON.stringify({ notes, hidden: [...hidden] }));
      } catch {}
      onStatus?.(t("notes.local"));
    }
  }

  function save() {
    clearTimeout(timer);
    timer = setTimeout(() => (writing = flush()), SAVE_DELAY);
  }

  return {
    ready,
    reload,
    onLoad: (fn) => listeners.add(fn),
    get: (index) => notes[keys[index]] ?? "",
    set(index, text, onStatus) {
      if (text.trim()) notes[keys[index]] = text;
      else delete notes[keys[index]];
      clearTimeout(timer);
      onStatus?.(t("notes.saving"));
      timer = setTimeout(() => (writing = flush(onStatus)), SAVE_DELAY);
    },
    all: () => ({ ...notes }),
    isHidden: (index) => hidden.has(keys[index]),
    /** Hides or shows a slide and saves it (no save when `save` is false: received change). */
    setHidden(index, on, write = true) {
      if (on) hidden.add(keys[index]);
      else hidden.delete(keys[index]);
      if (write) save();
    },
    /** Note and hidden state of a slide, to be given back by `setState`. */
    stateOf: (index) => ({ note: notes[keys[index]], hidden: hidden.has(keys[index]) }),
    setState(index, { note, hidden: on } = {}) {
      if (note) notes[keys[index]] = note;
      else delete notes[keys[index]];
      if (on) hidden.add(keys[index]);
      else hidden.delete(keys[index]);
      save();
    },
    /**
     * The slides changed: `keys` already holds the new keys, `before` the old ones, and the
     * slide now at `i` was at `origin[i]` (-1 for a new slide, which starts without a note).
     * A key that matched no slide is kept as it is.
     */
    remap(origin, before) {
      if (!Object.keys(notes).length && !hidden.size) return;
      const old = new Set(before);
      const nextNotes = Object.fromEntries(Object.entries(notes).filter(([key]) => !old.has(key)));
      const nextHidden = new Set([...hidden].filter((key) => !old.has(key)));
      origin.forEach((from, i) => {
        delete nextNotes[keys[i]];
        nextHidden.delete(keys[i]);
        if (from < 0) return;
        if (notes[before[from]]) nextNotes[keys[i]] = notes[before[from]];
        if (hidden.has(before[from])) nextHidden.add(keys[i]);
      });
      notes = nextNotes;
      hidden = nextHidden;
      save();
    },
    /** Hidden slides, as keys (sent to the other window, embedded in an export). */
    hiddenKeys: () => [...hidden],
    setHiddenKeys: (list) => (hidden = new Set(list)),
  };
}
