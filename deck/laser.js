/**
 * Laser pointer (`l` key): over the stage, the mouse cursor becomes a glowing red dot. Holding
 * the left button leaves a glowing trail, to circle or underline something, which fades out
 * shortly after the button is released. Colour, width and timings come from the settings (Laser tab of the
 * options). `onMove` receives the position (stage coordinates), whether the dot is visible,
 * whether a trail is being drawn and the look to draw it with, for the presenter view.
 *
 * Locally the dot is the system cursor (an image), drawn by the window system: a DOM dot moved
 * on every frame inside the scaled stage made Firefox repaint the slide under it, which froze
 * the display for up to half a second. The other window, which has no mouse to follow, gets a
 * DOM dot on its own layer, outside the stage.
 */
import { onSettings, settings } from "./ui.js";

const W = 1920;
const H = 1080;
const SVG = "http://www.w3.org/2000/svg";
/** Cursor image size, in CSS px. */
const CURSOR = 40;

/** The dot as a cursor image, in a given colour. */
function cursorFor(color) {
  const r = CURSOR / 2;
  const stops = [[0.1, "#fff", 1], [0.2, color, 1], [0.38, color, 0.6], [0.65, color, 0.25], [1, color, 0]];
  const svg = `<svg xmlns="${SVG}" width="${CURSOR}" height="${CURSOR}"><defs><radialGradient id="g">${stops
    .map(([offset, c, opacity]) => `<stop offset="${offset}" stop-color="${c}" stop-opacity="${opacity}"/>`)
    .join("")}</radialGradient></defs><circle cx="${r}" cy="${r}" r="${r}" fill="url(#g)"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${r} ${r}, crosshair`;
}

export function createLaser(stage, { onMove = () => {} } = {}) {
  const dot = document.createElement("div");
  dot.className = "laser-dot";
  const svg = document.createElementNS(SVG, "svg");
  svg.classList.add("laser-trail");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  stage.append(svg);
  document.body.append(dot);
  const state = { active: false, color: "", visible: false, cursor: "" };

  /** Shows the dot of the other window at a stage position, with its colour. */
  function place(x, y, visible, color = settings.laser.color) {
    // Hidden with the stage (presenter view with the current slide hidden).
    visible &&= !document.body.classList.contains("pr-no-stage");
    if (visible) {
      const box = stage.getBoundingClientRect();
      const scale = box.width / W;
      dot.style.transform = `translate(${box.left + x * scale}px, ${box.top + y * scale}px) scale(${scale})`;
    }
    if (color !== state.color) dot.style.setProperty("--laser", (state.color = color));
    if (visible !== state.visible) dot.classList.toggle("on", (state.visible = visible));
  }
  /** Local cursor: the dot image while the laser is on, in the current colour. */
  function applyCursor() {
    const cursor = state.active ? cursorFor(settings.laser.color) : "";
    if (cursor !== state.cursor) stage.style.cursor = state.cursor = cursor;
  }
  onSettings(applyCursor);

  // Trails: each one a path whose points expire, and which fades out as a whole once ended.
  // Each keeps the look it started with. They are drawn on animation frames only while one is
  // on screen.
  let trails = [];
  let current = null;
  let frame = 0;
  // The glow is a wider translucent stroke under the line: a CSS filter on the SVG would be
  // recomputed on every frame, which stalls Firefox for hundreds of milliseconds.
  function begin(look = settings.laser) {
    const group = document.createElementNS(SVG, "g");
    group.style.setProperty("--laser", look.color);
    group.innerHTML = `<path class="glow" style="stroke-width: ${look.width * 3}"/><path class="glow" style="stroke-width: ${look.width * 1.8}"/><path style="stroke-width: ${look.width}"/>`;
    current = { points: [], end: 0, path: group, look: { ...look } };
    trails.push(current);
    svg.append(group);
  }
  function add(x, y) {
    current?.points.push({ x, y, t: performance.now() });
    frame ||= requestAnimationFrame(render);
  }
  function finish() {
    if (current) current.end = performance.now();
    current = null;
    frame ||= requestAnimationFrame(render);
  }
  function clear() {
    current = null;
    for (const trail of trails) trail.path.remove();
    trails = [];
  }
  function render() {
    frame = 0;
    const now = performance.now();
    trails = trails.filter((trail) => {
      const { hold, fade, tail } = trail.look;
      trail.points = trail.points.filter((p) => now - p.t < tail * 1000);
      const opacity = trail.end ? 1 - (now - trail.end - hold * 1000) / Math.max(1, fade * 1000) : 1;
      if (opacity <= 0 || (trail.end && !trail.points.length)) {
        trail.path.remove();
        return false;
      }
      const d = trail.points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");
      for (const line of trail.path.children) line.setAttribute("d", d);
      trail.path.style.opacity = Math.min(1, opacity);
      return true;
    });
    if (trails.length) frame = requestAnimationFrame(render);
  }

  /** Pointer position in stage coordinates, and whether it is over the stage. */
  function locate(event) {
    const box = stage.getBoundingClientRect();
    const x = ((event.clientX - box.left) * W) / box.width;
    const y = ((event.clientY - box.top) * H) / box.height;
    return { x, y, inside: x >= 0 && y >= 0 && x <= W && y <= H };
  }

  addEventListener("pointerdown", (event) => {
    // Only a press on the stage itself: a window above it (options, overview…) keeps its clicks.
    if (!state.active || event.button !== 0 || !stage.contains(event.target)) return;
    const { x, y, inside } = locate(event);
    if (!inside) return;
    event.preventDefault();
    begin();
    add(x, y);
    onMove(x, y, true, true, settings.laser);
  });
  addEventListener("pointermove", (event) => {
    if (!state.active) return;
    const { x, y, inside } = locate(event);
    // Points outside the stage are skipped, as in the other window, which only gets visible ones.
    if (current && inside) add(x, y);
    onMove(x, y, inside, Boolean(current), settings.laser);
  });
  const release = (event) => {
    if (!state.active || !current) return;
    finish();
    const { x, y, inside } = locate(event);
    onMove(x, y, inside, false, settings.laser);
  };
  addEventListener("pointerup", release);
  addEventListener("pointercancel", release);
  document.addEventListener("pointerleave", () => {
    if (!state.active) return;
    onMove(0, 0, false, Boolean(current), settings.laser);
  });

  function toggle(on = !state.active) {
    state.active = on;
    applyCursor();
    if (!on) {
      clear();
      place(0, 0, false);
      onMove(0, 0, false, false, settings.laser);
    }
  }

  return {
    toggle,
    active: () => state.active,
    /** Position sent by the other window (presenter ↔ audience). */
    remote(x, y, visible, trail = false, look = settings.laser) {
      place(x, y, visible, look.color);
      if (!trail) return current && finish();
      if (!current) begin(look);
      if (visible) add(x, y);
    },
  };
}
