/**
 * Home page thumbnails (`?thumb`). Once the slide is drawn, the thumbnail sends the server a
 * still copy of it: the stage's HTML with the page's stylesheets, without any script. The home
 * page shows that light copy next time, until the presentation or the engine changes
 * (tools/library.py decides).
 */
import { UI_STYLES } from "./ui.js";

/** Elements of the tool, not of the slide: left out of the copy. */
const TOOL_PARTS = ".pen-layer, .pen-cursor, .laser-trail";

export async function sendThumbnail(stage) {
  await document.fonts.ready;
  await new Promise(requestAnimationFrame);
  const version = new URLSearchParams(location.search).get("v");
  if (!version) return;

  const copy = stage.cloneNode(true);
  copy.querySelectorAll(TOOL_PARTS).forEach((el) => el.remove());
  const sheets = [...document.head.querySelectorAll('link[rel="stylesheet"], style')]
    .filter((el) => !UI_STYLES.some((file) => el.href?.endsWith(`/${file}`)))
    .map((el) => el.outerHTML)
    .join("");
  const root = document.documentElement;
  const attributes = [...root.attributes].map((a) => ` ${a.name}="${a.value.replaceAll('"', "&quot;")}"`).join("");
  // The copy is opened at the same size (1920×1080), so the stage keeps its position. Its base
  // is a path without the server's address, which may change (another port).
  const html = `<!doctype html><html${attributes}><head><meta charset="utf-8"><base href="${location.pathname}">${sheets}</head><body>${copy.outerHTML}</body></html>`;
  try {
    await fetch(new URL("__thumb", location.href), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ version, html }) });
  } catch {}
}
