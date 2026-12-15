/**
 * Slide operations of the editor: add (from a layout), duplicate, delete and move slides.
 *
 * Every operation rewrites `slides.json` through tools/serve.py, which reloads the open
 * windows (the presenter view too) on the slide that was touched. It is first recorded in an
 * undo stack kept in sessionStorage, so that Ctrl+Z still works after that reload: the stack
 * stores the previous order and the previous content of every scene file it wrote or deleted.
 */
import { readClipboard, writeClipboard } from "./editor-canvas.js";
import { currentManifest, normalize, sceneName } from "./manifest.js";

const UNDO_KEY = `deck-editor-undo:${location.pathname}`;
const TOAST_KEY = `deck-editor-toast:${location.pathname}`;
const UNDO_LIMIT = 30;
const RELOAD_FALLBACK = 1500;

/** Placeholder text of the new slides, in the language of the presentation (not the interface). */
const CONTENT = {
  en: { title: "Slide title", text: "Text of the slide", left: "Left column", right: "Right column", section: "Section title" },
  fr: { title: "Titre de la slide", text: "Texte de la slide", left: "Colonne de gauche", right: "Colonne de droite", section: "Titre de la partie" },
};

/** Layouts of a new slide: the elements of its scene (deck/scene.js), in stage pixels. */
export const LAYOUTS = {
  "title-text": (c) => [
    { id: "title", type: "text", role: "title", html: c.title },
    { id: "body", type: "text", x: 160, y: 260, w: 1600, h: 600, size: 40, html: c.text },
  ],
  "two-columns": (c) => [
    { id: "title", type: "text", role: "title", html: c.title },
    { id: "left", type: "text", x: 160, y: 260, w: 760, h: 600, size: 36, html: c.left },
    { id: "right", type: "text", x: 1000, y: 260, w: 760, h: 600, size: 36, html: c.right },
  ],
  title: (c) => [{ id: "title", type: "text", role: "title", html: c.title }],
  section: (c) => [{ id: "title", type: "text", x: 160, y: 380, w: 1600, h: 320, size: 88, font: "display", align: "center", valign: "middle", html: c.section }],
  blank: () => [],
};
export const DEFAULT_LAYOUT = "title-text";

export function createSlideOps() {
  const loaded = currentManifest();
  const base = loaded?.base ?? location.href;
  const content = CONTENT[(document.documentElement.lang || "en").slice(0, 2)] ?? CONTENT.en;
  /** Entries as written in slides.json (a path or an object), to keep its formatting. */
  const raw = () => structuredClone(loaded.manifest.slides ?? []);

  async function post(path, body) {
    const response = await fetch(new URL(path, base), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.error ?? `${response.status}`);
    return answer;
  }

  const readScene = async (src) => (await fetch(new URL(src, base), { cache: "no-store" })).json();
  const isScene = (entry) => normalize(entry).src.endsWith(".json");

  /**
   * Applies an operation: scene files first (`files`: src → data, null deletes), then the new
   * order. `undo` holds what restores the previous state, `focus` the slide to show after it.
   */
  async function commit(slides, { files = {}, undo, focus, message }) {
    for (const [src, data] of Object.entries(files)) await post("__scene", { src, data });
    if (undo) pushUndo(undo);
    remember(TOAST_KEY, { message, undo: Boolean(undo) });
    history.replaceState(null, "", `#/${focus + 1}/1`);
    await post("__slides", { ...loaded.manifest, slides });
    // The server's reload event normally comes first, this is in case it does not.
    setTimeout(() => location.reload(), RELOAD_FALLBACK);
  }

  /** What restores the current order and the given scene files. */
  async function snapshot(srcs = [], created = []) {
    const files = {};
    for (const src of srcs) files[src] = await readScene(src).catch(() => null);
    for (const src of created) files[src] = null;
    return { slides: raw(), files, focus: currentIndex() };
  }

  return {
    /** False for a presentation that still lists its slides in index.html. */
    available: Boolean(loaded),
    layouts: Object.keys(LAYOUTS),

    /** New scene slide from a layout, inserted at `at`. */
    async add(layout, at) {
      const { src } = await post("__scene", { data: { layout, elements: LAYOUTS[layout](content) } });
      const slides = raw();
      slides.splice(at, 0, src);
      await commit(slides, { undo: await snapshot([], [src]), focus: at, message: "added" });
    },

    /** Copy placed after the slide: a new file for a scene, the same entry for code. */
    async duplicate(index) {
      const slides = raw();
      const entry = slides[index];
      let copy = structuredClone(entry);
      let created = [];
      if (isScene(entry)) {
        const src = normalize(entry).src;
        const answer = await post("__scene", { data: await readScene(src), prefix: `${sceneName(src)}-copy` });
        copy = typeof entry === "string" ? answer.src : { ...entry, src: answer.src };
        created = [answer.src];
      }
      const undo = await snapshot([], created);
      slides.splice(index + 1, 0, copy);
      await commit(slides, { undo, focus: index + 1, message: "duplicated" });
    },

    /** Removes the slide. A scene file no other entry uses is deleted (and restored by undo). */
    async remove(index) {
      const slides = raw();
      if (slides.length <= 1) return;
      const [entry] = slides.splice(index, 1);
      const src = normalize(entry).src;
      const orphan = isScene(entry) && !slides.some((other) => normalize(other).src === src);
      const undo = await snapshot(orphan ? [src] : []);
      await commit(slides, { files: orphan ? { [src]: null } : {}, undo, focus: Math.min(index, slides.length - 1), message: "deleted" });
    },

    /** Moves the slide at `from` so that it ends at position `to`. */
    async move(from, to) {
      const slides = raw();
      to = Math.min(Math.max(to, 0), slides.length - 1);
      if (from === to) return;
      const undo = await snapshot();
      slides.splice(to, 0, ...slides.splice(from, 1));
      await commit(slides, { undo, focus: to, message: "moved" });
    },

    /** Copies the slide to the editor's clipboard (a scene travels with its content). */
    async copy(index) {
      const entry = raw()[index];
      const scene = isScene(entry) ? await readScene(normalize(entry).src) : null;
      writeClipboard({ kind: "slide", path: location.pathname, entry, scene });
    },

    /** True when the clipboard holds a slide that can be pasted here. */
    canPaste() {
      const clip = readClipboard();
      return clip?.kind === "slide" && (Boolean(clip.scene) || clip.path === location.pathname);
    },

    /**
     * Pastes the copied slide at `at`: a scene as a new file, a code slide as the same entry,
     * which only makes sense in its own presentation.
     */
    async paste(at) {
      const clip = readClipboard();
      if (clip?.kind !== "slide") return;
      const slides = raw();
      let entry = structuredClone(clip.entry);
      let created = [];
      if (clip.scene) {
        const name = sceneName(normalize(entry).src);
        const answer = await post("__scene", { data: clip.scene, prefix: `${name}-copy` });
        entry = typeof entry === "string" ? answer.src : { ...entry, src: answer.src };
        created = [answer.src];
      } else if (clip.path !== location.pathname) throw new Error("code-elsewhere");
      const undo = await snapshot([], created);
      slides.splice(at, 0, entry);
      await commit(slides, { undo, focus: at, message: "pasted" });
    },

    /** Cut: copy, then delete. */
    async cut(index) {
      await this.copy(index);
      await this.remove(index);
    },

    canUndo: () => stack().length > 0,

    /** Restores the state before the last operation. */
    async undo() {
      const list = stack();
      const last = list.pop();
      if (!last) return;
      remember(UNDO_KEY, list);
      const focus = Math.min(last.focus ?? currentIndex(), last.slides.length - 1);
      await commit(last.slides, { files: last.files, focus, message: "undone" });
    },

    /** Message of the operation that caused the last reload, shown once (with Undo). */
    takeToast() {
      const toast = recall(TOAST_KEY);
      sessionStorage.removeItem(TOAST_KEY);
      return toast;
    },

    /** Moves the slide list of index.html to slides.json, which makes the operations possible. */
    async migrate() {
      await post("__migrate", {});
      location.reload();
    },
  };
}

const currentIndex = () => Number(location.hash.match(/^#\/(\d+)/)?.[1] ?? 1) - 1;

function stack() {
  return recall(UNDO_KEY) ?? [];
}

function pushUndo(entry) {
  const list = stack();
  list.push(entry);
  remember(UNDO_KEY, list.slice(-UNDO_LIMIT));
}

function recall(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null;
  }
}

function remember(key, value) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
