/**
 * Laser pointer (`l` key): a glowing red dot follows the mouse over the stage. Holding the left
 * button leaves a glowing trail, to circle or underline something, which fades out shortly after
 * the button is released. Colour, width and timings come from the settings (Laser tab of the
 * options). `onMove` receives the position (stage coordinates), whether the dot is visible,
 * whether a trail is being drawn and the look to draw it with, for the presenter view.
 */
import { onSettings, settings } from "./ui.js";

const W = 1920;
const H = 1080;
const SVG = "http://www.w3.org/2000/svg";

export function createLaser(stage, { onMove = () => {} } = {}) {
  const dot = document.createElement("div");
  dot.className = "laser-dot";
  const svg = document.createElementNS(SVG, "svg");
  svg.classList.add("laser-trail");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  stage.append(svg, dot);
  const state = { active: false };
  // The dot takes the colour of the window that moves it: its own, or the other one's.
  onSettings(() => dot.style.setProperty("--laser", settings.laser.color));

  function place(x, y, visible, color = settings.laser.color) {
    dot.style.left = `${x}px`;
    dot.style.top = `${y}px`;
    dot.style.setProperty("--laser", color);
    dot.classList.toggle("on", visible);
  }

  // Trails: each one a path whose points expire, and which fades out as a whole once ended.
  // Each keeps the look it started with. They are drawn on animation frames only while one is
  // on screen.
  let trails = [];
  let current = null;
  let frame = 0;
  function begin(look = settings.laser) {
    const path = document.createElementNS(SVG, "path");
    path.style.setProperty("--laser", look.color);
    path.style.strokeWidth = look.width;
    current = { points: [], end: 0, path, look: { ...look } };
    trails.push(current);
    svg.append(path);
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
      trail.path.setAttribute("d", trail.points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(""));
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
    place(x, y, inside);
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
    place(0, 0, false);
    onMove(0, 0, false, Boolean(current), settings.laser);
  });

  function toggle(on = !state.active) {
    state.active = on;
    document.body.classList.toggle("laser-on", on);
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
