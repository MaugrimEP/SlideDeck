/**
 * Order of the slides: `slides.json`, next to `index.html`.
 *
 *   {
 *     "footer": ["Author", "Talk", "17/12/2026"],
 *     "slides": [
 *       "pages/cover.js",
 *       { "src": "pages/plan.js", "export": "recap", "args": [0] },
 *       { "src": "pages/mpnn.js", "context": { "src": "helpers.js", "export": "where", "args": [1] } },
 *       "pages/objective.json"
 *     ]
 *   }
 *
 * An entry is a path, or an object with:
 * - `src`: a module (its `export`, `default` by default) or a scene (`.json`, deck/scene.js);
 * - `args`: when present, the export is a factory called with them (`recap(0)`);
 * - `context`: HTML shown in the footer (see `section()`), or an export to call the same way;
 * - `overlay`: for a slide in code, a scene file whose elements are drawn over it (written by
 *   the visual editor, see `overlaid()` in deck/scene.js).
 *
 * The visual editor rewrites this file. In an HTML export, the manifest, the modules and the scenes are embedded in the page
 * (`window.__DECK_MANIFEST__`, `__DECK_MODULES__`, `__DECK_SCENES__`, see deck/export.js).
 */
import { gsap } from "gsap";
import { section } from "./deck.js";
import { overlaid, sceneSlide } from "./scene.js";

export const MANIFEST = "slides.json";
let loaded = null;
/** Version of the slide modules: a browser never reads the same module address twice. */
let revision = 0;

/** The manifest the deck was started from: `{ manifest, entries, base }`. */
export function currentManifest() {
  return loaded;
}

/** Entry as an object: `"pages/a.js"` → `{ src: "pages/a.js" }`. */
export function normalize(entry) {
  return typeof entry === "string" ? { src: entry } : { ...entry };
}

/** Name of a scene slide, used as the key of its notes: its file name without extension. */
export const sceneName = (src) => src.split("/").pop().replace(/\.json$/, "");

/**
 * Reads the manifest and loads every slide. A slide that fails to load is replaced with an
 * error slide, so that the rest of the deck stays usable (and editable). `fresh` reads the
 * modules again too, after a change on disk (tools/serve.py passes the version on to the
 * modules they import).
 */
export async function loadManifest(base = location.href, { fresh = false } = {}) {
  if (fresh) revision += 1;
  const manifest = window.__DECK_MANIFEST__ ?? (await fetchJson(new URL(MANIFEST, base)));
  const entries = (manifest.slides ?? []).map(normalize);
  const cache = new Map();
  const load = (src) => {
    if (!cache.has(src)) cache.set(src, src.endsWith(".json") ? loadScene(src, base) : loadModule(src, base));
    return cache.get(src);
  };
  const slides = await Promise.all(
    entries.map(async (entry) => {
      try {
        const slide = await resolve(entry, load, base);
        if (entry.src.endsWith(".json")) return entry.context === undefined ? slide : section(slide, await contextOf(entry.context, load));
        // A slide in code may carry a layer drawn in the editor (`overlay`, a scene file).
        const placed = entry.context === undefined ? slide : section(slide, await contextOf(entry.context, load));
        return overlaid(placed, entry.overlay ? await loadScene(entry.overlay, base) : null, base);
      } catch (error) {
        console.error(`slides.json: ${entry.src}`, error);
        return errorSlide(entry.src, error);
      }
    }),
  );
  loaded = { manifest, entries, base };
  return { slides, footer: manifest.footer, entries };
}

async function resolve(entry, load, base) {
  if (!entry.src) throw new Error("entry without src");
  if (entry.src.endsWith(".json")) return sceneSlide(await load(entry.src), sceneName(entry.src), base);
  const value = call((await load(entry.src))[entry.export ?? "default"], entry);
  if (typeof value !== "function") throw new Error(`${entry.export ?? "default"} is not a slide function`);
  return value;
}

/** Footer context: HTML, or an export of a module (called when `args` is given). */
async function contextOf(context, load) {
  if (typeof context === "string") return context;
  return call((await load(context.src))[context.export ?? "default"], context) ?? "";
}

const call = (value, { args }) => (Array.isArray(args) ? value(...args) : value);

async function loadModule(src, base) {
  if (window.__DECK_MODULES__?.[src]) return window.__DECK_MODULES__[src];
  const url = new URL(src, base);
  if (revision) url.searchParams.set("v", revision);
  return import(url.href);
}

async function loadScene(src, base) {
  return window.__DECK_SCENES__?.[src] ?? fetchJson(new URL(src, base));
}

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}

/** Stand-in for a slide that failed to load: the file and the error, in red. */
export function errorSlide(src, error) {
  const slide = (root) => {
    const node = document.createElement("div");
    node.className = "abs";
    Object.assign(node.style, { left: "160px", top: "400px", width: "1600px", fontSize: "36px", color: "var(--red)" });
    node.textContent = `${src} — ${error?.message ?? error}`;
    root.appendChild(node);
    return gsap.timeline();
  };
  slide.failed = true;
  slide.slideName = src ? src.split("/").pop().replace(/\.\w+$/, "") : "error";
  return slide;
}
