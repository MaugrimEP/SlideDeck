/**
 * Live update: tools/serve.py names the files that changed on disk (an agent, a text editor)
 * and the page takes them in place, without reloading, so that the interface stays still. The
 * slides are read again by `update()` in deck.js, and a stylesheet is replaced once the new one
 * is loaded. A short green flash tells which slide was updated, or a red one that it fails.
 *
 * The page still reloads for what cannot be swapped: the engine's code, index.html, the footer
 * of slides.json, and an image already shown, which the browser would keep.
 */
import { exported, thumbnail } from "./ui.js";

const FLASH_MS = 1100;
const FLASH_WIDTH = 14; // stage pixels

/**
 * `update({ changed, code, shared })` reads the slides again and returns false when the page
 * must reload. `release(changed)` is told at once, before a pending save overwrites a new file.
 */
export function liveReload({ update, release }) {
  if (exported() || thumbnail() || location.protocol === "file:") return;
  // Long enough to remember every image the slides loaded.
  performance.setResourceTimingBufferSize(5000);
  const waiting = new Set();
  let running = false;

  /** Takes the waiting files, one group after the other. */
  async function run() {
    if (running) return;
    running = true;
    while (waiting.size) {
      const paths = [...waiting];
      waiting.clear();
      try {
        if (!(await apply(paths, update))) return location.reload();
      } catch (error) {
        // slides.json is half written, for instance: tried again with the next change.
        console.warn("Live update", error);
        const more = waiting.size > 0;
        paths.forEach((path) => waiting.add(path));
        if (!more) break;
      }
    }
    running = false;
  }

  const source = new EventSource("/__reload");
  // The server sends its version on every connection: another one means it restarted
  // with new code (edit, git pull), so the page reloads to use it.
  let version = null;
  source.onmessage = ({ data }) => {
    if (data.startsWith("version ")) {
      if (version !== null && version !== data) location.reload();
      version = data;
      return;
    }
    const paths = JSON.parse(data).changed.map(decodeURIComponent);
    paths.forEach((path) => waiting.add(path));
    release(among(paths));
    run();
  };
  source.onerror = () => source.readyState === EventSource.CLOSED && source.close();
}

const pathOf = (url) => decodeURIComponent(new URL(url, location.href).pathname);

/** Tells whether a file, written as in slides.json, is one of `paths`. */
const among = (paths) => (src) => Boolean(src) && paths.includes(pathOf(src));

/** Takes the changed files in place. Returns false when the page must reload. */
async function apply(paths, update) {
  const styles = [];
  const sources = [];
  for (const path of paths) {
    const link = [...document.querySelectorAll('link[rel="stylesheet"]')].find((node) => pathOf(node.href) === path);
    if (link) styles.push(link);
    else if (/^\/deck\/themes\/[^/]+\.css$/.test(path)) continue; // the theme of other decks
    else if (path.startsWith("/deck/") || /\.(css|html)$/.test(path)) return false;
    else if (/\.(js|json|bib)$/.test(path)) sources.push(path);
    else if (performance.getEntriesByType("resource").some(({ name }) => pathOf(name) === path)) return false;
  }
  await Promise.all(styles.map(swapStyle));
  if (styles.length && !sources.length) flashStage(document.querySelector(".stage"));
  if (!sources.length) return true;
  const manifest = await fetch(new URL("slides.json", location.href), { cache: "no-store" }).then((response) => response.json());
  const own = new Set(["slides.json", ...manifest.slides.flatMap((entry) => (typeof entry === "string" ? [entry] : [entry.src, entry.overlay]))].filter(Boolean).map(pathOf));
  return update({
    changed: among(sources),
    code: sources.some((path) => path.endsWith(".js")),
    shared: sources.some((path) => !own.has(path)),
  });
}

/** Loads the new version of a stylesheet next to the old one, which then goes away. */
function swapStyle(link) {
  return new Promise((done) => {
    const next = link.cloneNode();
    const url = new URL(link.href);
    url.searchParams.set("v", Date.now());
    next.href = url.href;
    next.onload = () => (link.remove(), done());
    next.onerror = () => (next.remove(), done());
    link.after(next);
  });
}

// ---------- flash ----------

const color = (failed) => `var(--u-${failed ? "danger" : "success"})`;

/** Ring inside the edge of the stage, so that it also shows when the slide fills the screen. */
export function flashStage(stage, failed = false) {
  stage.querySelector(":scope > .live-flash")?.remove();
  const ring = document.createElement("div");
  ring.className = "live-flash";
  Object.assign(ring.style, {
    position: "absolute", inset: "0", zIndex: "46", pointerEvents: "none",
    boxShadow: `inset 0 0 0 ${FLASH_WIDTH}px ${color(failed)}, inset 0 0 90px ${color(failed)}`,
  });
  stage.appendChild(ring);
  ring.animate([{ opacity: 0 }, { opacity: 0.85, offset: 0.12 }, { opacity: 0.85, offset: 0.35 }, { opacity: 0 }], { duration: FLASH_MS, easing: "ease-out" }).finished.then(() => ring.remove(), () => {});
}

/** The same flash around a thumbnail of the film strip. */
export function flashFrame(node, failed = false) {
  const on = `0 0 0 4px ${color(failed)}`;
  node.animate([{ boxShadow: "0 0 0 0 transparent" }, { boxShadow: on, offset: 0.12 }, { boxShadow: on, offset: 0.5 }, { boxShadow: "0 0 0 0 transparent" }], { duration: FLASH_MS * 1.5, easing: "ease-out" });
}
