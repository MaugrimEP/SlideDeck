/**
 * Editing interface around the stage, in the spirit of Google Slides: a menu bar, a toolbar,
 * a vertical film strip of the slides on the left, a step bar under the stage and a side panel
 * that can be folded. It is off by default (focus mode, the slide alone) and toggled with the
 * `editor` action (`i` key) or the button that appears near the top left corner. Only on a page
 * served by tools/serve.py: never in an export, a thumbnail or the presenter window.
 *
 * This is the shell of the visual editor: slides are browsed and the existing tools (pen,
 * laser, comments, bibliography, overview, presenter view, export) are reached from it.
 * Editing slides and their elements comes on top of it.
 */
import { addStrings, keyLabel, t } from "./i18n.js";
import { currentManifest } from "./manifest.js";
import { freeze, miniStage } from "./mount.js";
import { HOME_URL, exported, hasHome, loadStyle, settings, thumbnail } from "./ui.js";

const ACTIVE_KEY = "deck-editor-active";
const PANEL_KEY = "deck-editor-panel";
/** Heights and widths of the interface, in CSS px (mirrored in editor.css). */
const SIZE = { top: 100, film: 208, steps: 52, panel: 300, gap: 32 };
const REVEAL_ZONE = { x: 320, y: 72 };

const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  laser: '<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  comment: '<path d="M4 5h16v11H9l-5 4z"/>',
  book: '<path d="M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4z"/><path d="M20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z"/>',
  panel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/>',
  presenter: '<rect x="2" y="4" width="13" height="10" rx="1"/><rect x="17" y="7" width="5" height="7" rx="1"/><path d="M8 18v2M5 20h6"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-2.7 1.1V21a2 2 0 0 1-4 0v-.1a1.6 1.6 0 0 0-2.7-1.1l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0-1.1-2.7H3a2 2 0 0 1 0-4h.1a1.6 1.6 0 0 0 1.1-2.7l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 2.7-1.1V3a2 2 0 0 1 4 0v.1a1.6 1.6 0 0 0 2.7 1.1l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0 1.1 2.7H21a2 2 0 0 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/>',
  play: '<path d="M7 4l13 8-13 8z"/>',
  fold: '<path d="M6 15l6-6 6 6"/>',
  edit: '<path d="M4 20h4L20 8l-4-4L4 16z"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
};
const icon = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

addStrings({
  en: {
    "ed.file": "File",
    "ed.view": "View",
    "ed.slide": "Slide",
    "ed.tools": "Tools",
    "ed.home": "All presentations",
    "ed.export": "Export (HTML, PDF, GIF)…",
    "ed.options": "Options…",
    "ed.focus": "Focus mode (slide only)",
    "ed.present": "Present",
    "ed.presenter": "Presenter view",
    "ed.overview": "Overview",
    "ed.panel": "Slide panel",
    "ed.fullscreen": "Fullscreen",
    "ed.prevSlide": "Previous slide",
    "ed.nextSlide": "Next slide",
    "ed.first": "First slide",
    "ed.last": "Last slide",
    "ed.hide": "Skip this slide when presenting",
    "ed.show": "Show this slide when presenting",
    "ed.pen": "Pen",
    "ed.laser": "Laser pointer",
    "ed.comments": "Comments for the agent",
    "ed.bib": "Bibliography",
    "ed.reveal": "Edit",
    "ed.fold": "Hide the interface",
    "ed.step": "Step {step} of {steps}",
    "ed.stepGo": "Go to step {step}",
    "ed.slideTitle": "Slide {n}",
    "ed.kind.code": "Code",
    "ed.kind.scene": "Visual",
    "ed.kindHelp.code": "Written in code by you or an agent. Ask the agent to change it, or leave comments.",
    "ed.kindHelp.scene": "Described as data in a .json file, which the visual editor will change directly.",
    "ed.source": "File",
    "ed.function": "Function",
    "ed.steps": "Steps",
    "ed.elements": "Elements",
    "ed.hidden": "Skipped when presenting",
    "ed.panelClose": "Close the panel",
  },
  fr: {
    "ed.file": "Fichier",
    "ed.view": "Affichage",
    "ed.slide": "Diapositive",
    "ed.tools": "Outils",
    "ed.home": "Toutes les présentations",
    "ed.export": "Exporter (HTML, PDF, GIF)…",
    "ed.options": "Options…",
    "ed.focus": "Mode focus (slide seule)",
    "ed.present": "Présenter",
    "ed.presenter": "Vue présentateur",
    "ed.overview": "Vue d'ensemble",
    "ed.panel": "Panneau de la slide",
    "ed.fullscreen": "Plein écran",
    "ed.prevSlide": "Slide précédente",
    "ed.nextSlide": "Slide suivante",
    "ed.first": "Première slide",
    "ed.last": "Dernière slide",
    "ed.hide": "Passer cette slide en présentation",
    "ed.show": "Afficher cette slide en présentation",
    "ed.pen": "Stylo",
    "ed.laser": "Pointeur laser",
    "ed.comments": "Commentaires pour l'agent",
    "ed.bib": "Bibliographie",
    "ed.reveal": "Éditer",
    "ed.fold": "Masquer l'interface",
    "ed.step": "Étape {step} sur {steps}",
    "ed.stepGo": "Aller à l'étape {step}",
    "ed.slideTitle": "Slide {n}",
    "ed.kind.code": "Code",
    "ed.kind.scene": "Visuelle",
    "ed.kindHelp.code": "Écrite en code, par vous ou un agent. Demandez la modification à l'agent, ou laissez des commentaires.",
    "ed.kindHelp.scene": "Décrite en données dans un fichier .json, que l'éditeur visuel modifiera directement.",
    "ed.source": "Fichier",
    "ed.function": "Fonction",
    "ed.steps": "Étapes",
    "ed.elements": "Éléments",
    "ed.hidden": "Passée en présentation",
    "ed.panelClose": "Fermer le panneau",
  },
});

/** True where the interface may appear: a page served by tools/serve.py, in its own tab. */
export function editorAvailable() {
  const query = new URLSearchParams(location.search);
  return hasHome() && !exported() && !thumbnail() && !query.has("presenter") && window.top === window;
}

const STUB = { area: () => null, active: () => false, toggle() {}, update() {}, refreshHidden() {}, handleKey: () => false, setMode() {}, relayout() {} };

/**
 * `slides`, `numbers`, `names`: the deck's slides. `actions`: the deck's keyboard actions,
 * reused by the menus. `goto(index, step)` jumps without animation. `isHidden` / `onHide`:
 * slides skipped when presenting. `extraInset()`: width taken on the right by another panel
 * (edit-mode comments). `onLayout()`: the stage must be fitted again.
 */
export function createEditor({ slides, numbers, names, actions, goto, isHidden, onHide, openExport, extraInset = () => 0, onLayout }) {
  if (!editorAvailable()) return STUB;
  loadStyle("editor.css");
  const state = { active: remembered(ACTIVE_KEY, false), panel: remembered(PANEL_KEY, false), index: 0, step: 0, steps: 1, menu: null };
  const entries = currentManifest()?.entries ?? [];

  const root = document.createElement("div");
  root.className = "ed-root";
  root.style.display = "none"; // until editor.css is loaded
  root.innerHTML = `
    <header class="ed-top">
      <div class="ed-titlebar">
        <a class="ed-logo" href="${HOME_URL}" title="${t("ed.home")}">${icon("home")}</a>
        <div class="ed-heading">
          <div class="ed-name">${escape(document.title)}</div>
          <nav class="ed-menus">${["file", "view", "slide", "tools"].map((id) => `<button class="ed-menu-button" data-menu="${id}">${t(`ed.${id}`)}</button>`).join("")}</nav>
        </div>
        <div class="ed-actions">
          <button class="ed-icon" data-act="presenter" title="${hint("ed.presenter", "presenter")}">${icon("presenter")}</button>
          <button class="ed-icon" data-act="options" title="${hint("ed.options", "options")}">${icon("gear")}</button>
          <button class="ed-present" data-act="present">${icon("play")}<span>${t("ed.present")}</span></button>
        </div>
      </div>
      <div class="ed-toolbar">
        <button class="ed-tool" data-act="overview" title="${hint("ed.overview", "overview")}">${icon("grid")}</button>
        <span class="ed-sep"></span>
        <button class="ed-tool" data-act="pen" data-mode="pen" title="${hint("ed.pen", "pen")}">${icon("pen")}</button>
        <button class="ed-tool" data-act="laser" data-mode="laser" title="${hint("ed.laser", "laser")}">${icon("laser")}</button>
        <button class="ed-tool" data-act="edit" data-mode="edit" title="${hint("ed.comments", "edit")}">${icon("comment")}</button>
        <button class="ed-tool" data-act="bib" title="${hint("ed.bib", "bib")}">${icon("book")}</button>
        <span class="ed-spring"></span>
        <button class="ed-tool" data-act="panel" data-mode="panel" title="${t("ed.panel")}">${icon("panel")}</button>
        <button class="ed-tool" data-act="fold" title="${hint("ed.fold", "editor")}">${icon("fold")}</button>
      </div>
    </header>
    <div class="ed-dropdown" hidden></div>
    <nav class="ed-film">${slides.map((_, i) => `
      <div class="ed-frame" data-index="${i}">
        <span class="ed-number">${numbers[i]}</span>
        <button class="ed-thumb" data-goto="${i}" title="${escape(names[i] || t("ed.slideTitle", { n: numbers[i] }))}">
          <span class="ed-eye" data-hide="${i}" role="button"></span>
          ${slides[i].scene ? "" : '<span class="ed-code" aria-hidden="true">&lt;/&gt;</span>'}
        </button>
      </div>`).join("")}
    </nav>
    <div class="ed-steps"></div>
    <aside class="ed-panel"></aside>`;
  document.body.appendChild(root);

  // Focus mode: a small button appears when the pointer nears the top left corner.
  const reveal = document.createElement("button");
  reveal.className = "ed-reveal";
  reveal.style.display = "none";
  reveal.innerHTML = `${icon("edit")}<span>${t("ed.reveal")}</span><kbd>${keyLabel(settings.shortcuts.editor?.[0] ?? "i")}</kbd>`;
  reveal.addEventListener("click", () => toggle(true));
  document.body.appendChild(reveal);
  addEventListener("pointermove", (event) => {
    document.body.classList.toggle("ed-near", !state.active && event.clientX < REVEAL_ZONE.x && event.clientY < REVEAL_ZONE.y);
  });

  const film = root.querySelector(".ed-film");
  const frames = [...root.querySelectorAll(".ed-frame")];
  const dropdown = root.querySelector(".ed-dropdown");

  // ---------- thumbnails, built when they scroll into view ----------

  const built = new Set();
  const queue = [];
  const observer = new IntersectionObserver(
    (seen) => {
      for (const { isIntersecting, target } of seen) {
        const i = Number(target.dataset.index);
        if (isIntersecting && !built.has(i)) built.add(i), queue.push(i);
      }
      if (queue.length) requestAnimationFrame(drain);
    },
    { root: film, rootMargin: "400px 0px" },
  );
  /** A few thumbnails per frame, so that scrolling stays smooth. */
  function drain() {
    for (const i of queue.splice(0, 2)) {
      try {
        freeze(slides[i], miniStage(frames[i].querySelector(".ed-thumb")));
      } catch (error) {
        console.warn(`Film strip: slide ${numbers[i]}`, error);
      }
    }
    if (queue.length) requestAnimationFrame(drain);
  }

  // ---------- menus ----------

  const MENUS = {
    file: () => [
      { label: "ed.home", run: () => location.assign(HOME_URL) },
      { label: "ed.export", run: () => openExport() },
      { label: "ed.options", key: "options", run: actions.options },
    ],
    view: () => [
      { label: "ed.focus", key: "editor", run: () => toggle(false) },
      { label: "ed.present", run: present },
      { label: "ed.presenter", key: "presenter", run: actions.presenter },
      { label: "ed.overview", key: "overview", run: actions.overview },
      { label: "ed.panel", run: () => setPanel(!state.panel), checked: state.panel },
      { label: "ed.fullscreen", key: "fullscreen", run: actions.fullscreen },
    ],
    slide: () => [
      { label: "ed.prevSlide", run: () => step(-1) },
      { label: "ed.nextSlide", run: () => step(1) },
      { label: "ed.first", key: "first", run: actions.first },
      { label: "ed.last", key: "last", run: actions.last },
      "-",
      { label: isHidden(state.index) ? "ed.show" : "ed.hide", run: () => hide(state.index) },
    ],
    tools: () => [
      { label: "ed.pen", key: "pen", run: actions.pen, checked: document.body.classList.contains("ed-mode-pen") },
      { label: "ed.laser", key: "laser", run: actions.laser, checked: document.body.classList.contains("ed-mode-laser") },
      { label: "ed.comments", key: "edit", run: actions.edit, checked: document.body.classList.contains("reviewing") },
      { label: "ed.bib", key: "bib", run: actions.bib },
    ],
  };
  let items = [];

  function openMenu(id) {
    state.menu = id;
    root.querySelectorAll("[data-menu]").forEach((b) => b.classList.toggle("on", b.dataset.menu === id));
    if (!id) return (dropdown.hidden = true);
    items = MENUS[id]();
    dropdown.innerHTML = items
      .map((item, i) => (item === "-" ? '<hr />' : `<button data-item="${i}" class="${item.checked ? "checked" : ""}"><span>${t(item.label)}</span><kbd>${item.key ? keyLabel(settings.shortcuts[item.key]?.[0] ?? "") : ""}</kbd></button>`))
      .join("");
    const anchor = root.querySelector(`[data-menu="${id}"]`).getBoundingClientRect();
    Object.assign(dropdown.style, { left: `${anchor.left}px`, top: `${anchor.bottom + 4}px` });
    dropdown.hidden = false;
  }

  root.addEventListener("click", (event) => {
    const target = event.target.closest("button, [data-hide]");
    if (!target) return;
    if (target.dataset.menu) return openMenu(state.menu === target.dataset.menu ? null : target.dataset.menu);
    if (target.dataset.item !== undefined) {
      const item = items[Number(target.dataset.item)];
      openMenu(null);
      return item.run();
    }
    if (target.dataset.hide !== undefined) return event.stopPropagation(), hide(Number(target.dataset.hide));
    if (target.dataset.goto !== undefined) return goto(Number(target.dataset.goto), 0);
    if (target.dataset.step !== undefined) return goto(state.index, Number(target.dataset.step));
    const act = target.dataset.act;
    if (act === "present") present();
    else if (act === "panel") setPanel(!state.panel);
    else if (act === "fold") toggle(false);
    else if (act === "prev") goto(state.index, Math.max(0, state.step - 1));
    else if (act === "next") goto(state.index, Math.min(state.steps - 1, state.step + 1));
    else if (act && actions[act]) actions[act]();
  });
  // Hovering another menu title while one is open switches to it, as in a desktop menu bar.
  root.addEventListener("pointerover", (event) => {
    const button = event.target.closest("[data-menu]");
    if (button && state.menu && state.menu !== button.dataset.menu) openMenu(button.dataset.menu);
  });
  addEventListener("pointerdown", (event) => {
    if (state.menu && !event.target.closest(".ed-dropdown, [data-menu]")) openMenu(null);
  });
  // Buttons keep the keyboard on the slide (arrows still navigate after a click).
  root.addEventListener("mousedown", (event) => event.target.closest("button") && event.preventDefault());

  // ---------- actions ----------

  function step(dir) {
    const index = Math.min(Math.max(state.index + dir, 0), slides.length - 1);
    if (index !== state.index) goto(index, 0);
  }

  function hide(index) {
    onHide(index, !isHidden(index));
    refreshHidden();
    renderPanel();
  }

  /** Presenting: back to the slide alone, in fullscreen. */
  function present() {
    toggle(false);
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  }

  function setPanel(on) {
    state.panel = on;
    remember(PANEL_KEY, on);
    render();
    layout();
  }

  function toggle(on = !state.active) {
    if (on === state.active) return;
    state.active = on;
    remember(ACTIVE_KEY, on);
    openMenu(null);
    document.body.classList.remove("ed-near");
    render();
    layout();
  }

  /** The stage glides to its new place while the interface opens or closes. */
  function layout() {
    document.body.classList.add("ed-moving");
    clearTimeout(layout.timer);
    layout.timer = setTimeout(() => document.body.classList.remove("ed-moving"), 320);
    onLayout();
  }

  // ---------- rendering ----------

  function render() {
    document.body.classList.toggle("ed-on", state.active);
    document.body.classList.toggle("ed-panel-on", state.active && state.panel && !extraInset());
    // Right edge of the top bar (comments panel) and of the step bar (any right panel).
    root.style.setProperty("--ed-right", `${extraInset()}px`);
    root.style.setProperty("--ed-side", `${extraInset() || (state.panel ? SIZE.panel : 0)}px`);
    root.querySelector('[data-mode="panel"]').classList.toggle("on", state.panel && !extraInset());
    if (!state.active) return;
    frames.forEach((frame, i) => frame.classList.toggle("current", i === state.index));
    if (!built.size) frames.forEach((frame) => observer.observe(frame));
    frames[state.index]?.scrollIntoView({ block: "nearest" });
    renderSteps();
    renderPanel();
  }

  function renderSteps() {
    const dots = Array.from({ length: state.steps }, (_, k) =>
      `<button class="ed-dot${k <= state.step ? " seen" : ""}${k === state.step ? " here" : ""}" data-step="${k}" title="${t("ed.stepGo", { step: k + 1 })}"></button>`,
    ).join("");
    root.querySelector(".ed-steps").innerHTML = `
      <button class="ed-icon small" data-act="prev" ${state.step === 0 ? "disabled" : ""}>${icon("prev")}</button>
      <div class="ed-dots">${dots}</div>
      <button class="ed-icon small" data-act="next" ${state.step >= state.steps - 1 ? "disabled" : ""}>${icon("next")}</button>
      <span class="ed-step-label">${t("ed.step", { step: state.step + 1, steps: state.steps })}</span>`;
  }

  function renderPanel() {
    const panel = root.querySelector(".ed-panel");
    if (!state.active || !state.panel) return;
    const i = state.index;
    const entry = entries[i] ?? {};
    const scene = slides[i].scene;
    const kind = scene ? "scene" : "code";
    const rows = [
      [t("ed.source"), entry.src ? `<code>${escape(entry.src)}</code>` : ""],
      [t("ed.function"), !scene && names[i] ? `<code>${escape(names[i])}()</code>` : ""],
      [t("ed.steps"), state.steps],
      [t("ed.elements"), scene ? (scene.elements ?? []).length : ""],
    ].filter(([, value]) => value !== "");
    panel.innerHTML = `
      <header><strong>${t("ed.slideTitle", { n: numbers[i] })}</strong><button class="ed-icon small" data-act="panel" title="${t("ed.panelClose")}">×</button></header>
      <span class="ed-kind ${kind}">${t(`ed.kind.${kind}`)}</span>
      <p class="ed-help">${t(`ed.kindHelp.${kind}`)}</p>
      <dl>${rows.map(([label, value]) => `<dt>${label}</dt><dd>${value}</dd>`).join("")}</dl>
      <label class="ed-check"><input type="checkbox" ${isHidden(i) ? "checked" : ""} data-hide-box /> ${t("ed.hidden")}</label>`;
    panel.querySelector("[data-hide-box]").addEventListener("change", () => hide(i));
  }

  function refreshHidden() {
    frames.forEach((frame, i) => {
      const hidden = isHidden(i);
      frame.classList.toggle("hidden-slide", hidden);
      const eye = frame.querySelector(".ed-eye");
      eye.innerHTML = icon(hidden ? "eyeOff" : "eye");
      eye.title = t(hidden ? "ed.show" : "ed.hide");
    });
  }

  refreshHidden();
  render();

  return {
    active: () => state.active,
    toggle,
    /** Area left to the stage while the interface is shown, or null (whole window). */
    area() {
      if (!state.active) return null;
      const right = extraInset() || (state.panel ? SIZE.panel : 0);
      const x = SIZE.film + SIZE.gap;
      const y = SIZE.top + SIZE.gap * 0.75;
      return { x, y, w: Math.max(200, innerWidth - x - right - SIZE.gap), h: Math.max(120, innerHeight - y - SIZE.steps - SIZE.gap * 0.5) };
    },
    update(index, step, steps) {
      Object.assign(state, { index, step, steps });
      render();
    },
    refreshHidden,
    /** Escape closes an open menu. Returns true when the key is consumed. */
    handleKey(event) {
      if (state.menu && event.key === "Escape") return openMenu(null), true;
      return false;
    },
    /** Pen, laser or comments active: their toolbar button is highlighted. */
    setMode(mode, on) {
      document.body.classList.toggle(`ed-mode-${mode}`, on);
      root.querySelector(`[data-mode="${mode}"]`)?.classList.toggle("on", on);
    },
    /** Another panel took the right side (or left it): the layout follows. */
    relayout() {
      render();
      layout();
    },
  };
}

function hint(label, action) {
  const key = settings.shortcuts[action]?.[0];
  return key ? `${t(label)} (${keyLabel(key)})` : t(label);
}

function remembered(key, fallback) {
  try {
    const value = sessionStorage.getItem(key);
    return value === null ? fallback : value === "1";
  } catch {
    return fallback;
  }
}

function remember(key, on) {
  try {
    sessionStorage.setItem(key, on ? "1" : "0");
  } catch {}
}

function escape(text) {
  return String(text).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
