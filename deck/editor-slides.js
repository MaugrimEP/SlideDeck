/**
 * Slide operations of the editor: add (from a layout), duplicate, delete and move slides.
 *
 * Every operation rewrites `slides.json` through tools/serve.py, then `onChange(focus)` lets
 * the deck read it again in place, without reloading the page (the presenter window reloads).
 * It is first recorded in an undo stack kept in sessionStorage, which stores the previous order
 * and the previous content of every scene file it wrote or deleted.
 *
 * Notes, hidden slides and comments follow their slide: each operation says where every slide
 * comes from (`origin`, an old position or -1 for a new slide, which starts without notes),
 * and an undo gives back those of a deleted slide.
 */
import { readClipboard, writeClipboard } from "./editor-canvas.js";
import { currentManifest, normalize, sceneName } from "./manifest.js";

const UNDO_KEY = `deck-editor-undo:${location.pathname}`;
const UNDO_LIMIT = 30;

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

/**
 * `onChange(focus, { origin, restore })`: slides.json was written, the deck reads it again,
 * moves the notes of each slide from `origin[i]` to `i`, puts back `restore` (position → what
 * `stateOf` returned) and shows `focus`. `stateOf(index)`: notes and comments of a slide.
 */
export function createSlideOps({ onChange, stateOf }) {
  // The manifest is read again after each operation: always take the latest one.
  const manifest = () => currentManifest()?.manifest;
  const base = currentManifest()?.base ?? location.href;
  const content = CONTENT[(document.documentElement.lang || "en").slice(0, 2)] ?? CONTENT.en;
  /** Entries as written in slides.json (a path or an object), to keep its formatting. */
  const raw = () => structuredClone(manifest()?.slides ?? []);

  async function post(path, body) {
    const response = await fetch(new URL(path, base), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const answer = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(answer.error ?? `${response.status}`);
    return answer;
  }

  /**
   * Copy of an entry for another place: a scene, or the layer of a slide in code, gets its own
   * file (from `data` when given, read from disk otherwise). Returns the entry and the files made.
   */
  async function cloneEntry(entry, data = {}) {
    const { src, overlay } = normalize(entry);
    if (isScene(entry)) {
      const answer = await post("__scene", { data: data.scene ?? (await readScene(src)), prefix: `${sceneName(src)}-copy` });
      return { copy: typeof entry === "string" ? answer.src : { ...entry, src: answer.src }, created: [answer.src] };
    }
    if (!overlay) return { copy: structuredClone(entry), created: [] };
    const answer = await post("__scene", { data: data.overlay ?? (await readScene(overlay)), prefix: `${stem(src)}-overlay` });
    return { copy: { ...entry, overlay: answer.src }, created: [answer.src] };
  }

  const readScene = async (src) => (await fetch(new URL(src, base), { cache: "no-store" })).json();
  const isScene = (entry) => normalize(entry).src.endsWith(".json");

  /**
   * Applies an operation: scene files first (`files`: src → data, null deletes), then the new
   * order. `undo` holds what restores the previous state, `focus` the slide to show after it.
   */
  async function commit(slides, { files = {}, undo, focus, message, origin, restore }) {
    for (const [src, data] of Object.entries(files)) await post("__scene", { src, data });
    if (undo) {
      // What the operation removes comes back with the undo.
      undo.origin = origin;
      undo.lost = Object.fromEntries(positions(raw().length).filter((i) => !origin.includes(i)).map((i) => [i, stateOf(i)]));
      pushUndo(undo);
    }
    await post("__slides", { ...manifest(), slides });
    await onChange(focus, { origin, restore });
    return message;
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
    available: Boolean(currentManifest()),
    layouts: Object.keys(LAYOUTS),

    /** New scene slide from a layout, inserted at `at`. */
    async add(layout, at) {
      const { src } = await post("__scene", { data: { layout, elements: LAYOUTS[layout](content) } });
      const slides = raw();
      const origin = positions(slides.length);
      slides.splice(at, 0, src);
      origin.splice(at, 0, -1);
      return commit(slides, { undo: await snapshot([], [src]), focus: at, message: "added", origin });
    },

    /** Copy placed after the slide: a new file for a scene, the same entry for code. */
    async duplicate(index) {
      const slides = raw();
      const { copy, created } = await cloneEntry(slides[index]);
      const undo = await snapshot([], created);
      const origin = positions(slides.length);
      slides.splice(index + 1, 0, copy);
      origin.splice(index + 1, 0, -1);
      return commit(slides, { undo, focus: index + 1, message: "duplicated", origin });
    },

    /** Removes the slide. A scene file no other entry uses is deleted (and restored by undo). */
    async remove(index) {
      const slides = raw();
      if (slides.length <= 1) return;
      const origin = positions(slides.length);
      origin.splice(index, 1);
      const [entry] = slides.splice(index, 1);
      // Its scene or its layer goes with it, unless another entry uses the same file.
      const { src, overlay } = normalize(entry);
      const used = (file) => slides.some((other) => normalize(other).src === file || normalize(other).overlay === file);
      const orphans = [isScene(entry) ? src : null, overlay].filter((file) => file && !used(file));
      const undo = await snapshot(orphans);
      return commit(slides, { files: Object.fromEntries(orphans.map((file) => [file, null])), undo, focus: Math.min(index, slides.length - 1), message: "deleted", origin });
    },

    /** Moves the slide at `from` so that it ends at position `to`. */
    async move(from, to) {
      const slides = raw();
      to = Math.min(Math.max(to, 0), slides.length - 1);
      if (from === to) return;
      const undo = await snapshot();
      const origin = positions(slides.length);
      slides.splice(to, 0, ...slides.splice(from, 1));
      origin.splice(to, 0, ...origin.splice(from, 1));
      return commit(slides, { undo, focus: to, message: "moved", origin });
    },

    /** Copies the slide to the editor's clipboard (a scene travels with its content). */
    async copy(index) {
      const entry = raw()[index];
      const { src, overlay } = normalize(entry);
      const scene = isScene(entry) ? await readScene(src) : null;
      writeClipboard({ kind: "slide", path: location.pathname, entry, scene, overlay: overlay ? await readScene(overlay) : null });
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
      if (!clip.scene && clip.path !== location.pathname) throw new Error("code-elsewhere");
      const { copy: entry, created } = await cloneEntry(clip.entry, { scene: clip.scene, overlay: clip.overlay });
      const undo = await snapshot([], created);
      const origin = positions(slides.length);
      slides.splice(at, 0, entry);
      origin.splice(at, 0, -1);
      return commit(slides, { undo, focus: at, message: "pasted", origin });
    },

    /** The layer of the slide in code at `index` got its file: slides.json names it. */
    async setOverlay(index, src) {
      const data = manifest();
      const entry = data.slides[index];
      data.slides[index] = typeof entry === "string" ? { src: entry, overlay: src } : { ...entry, overlay: src };
      await post("__slides", data);
    },

    /** Cut: copy, then delete. */
    async cut(index) {
      await this.copy(index);
      return this.remove(index);
    },

    canUndo: () => stack().length > 0,

    /** Restores the state before the last operation. */
    async undo() {
      const list = stack();
      const last = list.pop();
      if (!last) return;
      remember(UNDO_KEY, list);
      const focus = Math.min(last.focus ?? currentIndex(), last.slides.length - 1);
      // The inverse of the operation: each restored slide comes from where it was moved to.
      const origin = last.origin ? positions(last.slides.length).map((i) => last.origin.indexOf(i)) : undefined;
      // A layer drawn since then stays on its slide.
      const now = raw();
      if (origin) {
        last.slides = last.slides.map((entry, i) => {
          const layer = origin[i] >= 0 ? normalize(now[origin[i]]).overlay : null;
          if (!layer || normalize(entry).overlay) return entry;
          return typeof entry === "string" ? { src: entry, overlay: layer } : { ...entry, overlay: layer };
        });
      }
      return commit(last.slides, { files: last.files, focus, message: "undone", origin, restore: last.lost });
    },

    /** Moves the slide list of index.html to slides.json, which makes the operations possible. */
    async migrate() {
      await post("__migrate", {});
      location.reload();
    },
  };
}

/** File name without folder nor extension: `pages/plan.js` → `plan`. */
const stem = (src) => src.split("/").pop().replace(/\.\w+$/, "");

/** [0, 1, …, n − 1]: every slide stays where it is. */
const positions = (n) => Array.from({ length: n }, (_, i) => i);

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
