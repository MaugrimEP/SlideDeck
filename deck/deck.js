import { gsap } from "gsap";
import { loadBibliography } from "./bib.js";
import { createBibliography } from "./bibliography.js";
import { createEditor, editorAvailable } from "./editor.js";
import { createGitStatus } from "./git.js";
import { createGitView } from "./git-view.js";
import { createHistory } from "./history.js";
import { createLaser } from "./laser.js";
import { flashStage, liveReload } from "./live.js";
import { currentManifest, errorSlide, loadManifest } from "./manifest.js";
import { mountSlide, renderFooter, setPage, setTotal } from "./mount.js";
import { createNotes, noteKeys } from "./notes.js";
import { createOptions } from "./options.js";
import { createOverview } from "./overview.js";
import { createPen } from "./pen.js";
import { createPresenter } from "./presenter.js";
import { createReview } from "./review.js";
import { BACKDROPS, HOME_URL, actionFor, exported, hasHome, loadStyle, onSettings, thumbnail, tourPending } from "./ui.js";

const STAGE = { width: 1920, height: 1080 };
const FADE = 0.35;
/** Wait before trying again to update slides the user is changing, in ms. */
const BUSY_MS = 200;

/** Marks the end of a step: the speaker stops here. */
export function pause(tl) {
  return tl.addLabel(`stop-${Object.keys(tl.labels).length}`);
}

/**
 * Background loop of a slide (a graph that floats while the audience settles in): it plays on
 * its own whenever the slide is on screen, outside the steps, so coming back to the slide
 * starts it again. Thumbnails and the overview keep it at its start, and captures follow the
 * timeline's time, so they stay exact.
 */
export function ambient(root, timeline) {
  root.ambient = timeline.pause(0);
  return timeline;
}

/**
 * Attaches a context shown in the footer to a slide (current part, etc.).
 * Without context the area stays empty: useful before the outline is announced.
 */
export function section(slide, html) {
  const wrapped = (root) => slide(root);
  wrapped.context = html;
  wrapped.slideName = slide.slideName ?? slide.name;
  wrapped.scene = slide.scene;
  return wrapped;
}

/** Waits for the theme's body and heading fonts, so that the first measures are right. */
export async function fontsReady() {
  const style = getComputedStyle(document.querySelector(".stage"));
  const families = ["--serif", "--display"].map((name) => style.getPropertyValue(name).trim()).filter(Boolean);
  await Promise.all(families.flatMap((family) => ["400", "600"].map((weight) => document.fonts.load(`${weight} 44px ${family}`).catch(() => []))));
}

/**
 * Starts the presentation: each slide is a function (element) => GSAP timeline.
 * The slides and the footer are read from `slides.json` (deck/manifest.js), which the
 * visual editor can rewrite. The shared bibliography is loaded first, so that `cite()` can
 * format its labels.
 */
export async function startDeck() {
  await loadBibliography();
  const manifest = await loadManifest();
  const { footer } = manifest;
  // Reassigned by rebuild() when the visual editor rewrites slides.json.
  let allSlides = manifest.slides;
  // HTML export: only the chosen slides are kept, with their original numbers.
  const kept = window.__DECK_EXPORT__?.slides?.filter((n) => n >= 1 && n <= allSlides.length);
  const numbers = kept?.length ? kept : allSlides.map((_, i) => i + 1);
  const slides = numbers.map((n) => allSlides[n - 1]);
  const stage = document.querySelector(".stage");
  // Total number of slides, for the themes that show "3 / 17" (CSS `var(--total)`).
  document.documentElement.style.setProperty("--total", `"${allSlides.length}"`);
  setTotal(allSlides.length);
  const footerNode = footer ? renderFooter(stage, footer) : null;
  const state = { index: -1, step: 0, current: null, tween: null };
  loadStyle("options.css");
  onSettings((settings) => document.documentElement.style.setProperty("--backdrop", BACKDROPS[settings.backdrop]));

  const nameOf = (slide) => slide.slideName ?? slide.name ?? "";
  const names = slides.map(nameOf);
  const review = createReview(stage, {
    names,
    goto: (index, step) => show(index, step, false),
    onLayout: () => (editor ? editor.relayout() : fit()),
    onChange: () => editor?.refreshComments(),
  });
  let editor = null;
  let overview = null;
  const git = createGitStatus({
    entries: () => currentManifest()?.entries ?? [],
    onChange() {
      editor?.refreshGit();
      overview?.refreshGit();
    },
  });
  const gitView = createGitView({
    stage,
    available: editorAvailable(),
    entries: () => currentManifest()?.entries ?? [],
    position: () => ({ index: state.index, step: state.step }),
    onChange() {
      editor?.setGitView(gitView.available(), gitView.active());
      history.select(gitView.shown());
    },
  });
  const history = createHistory({
    available: editorAvailable(),
    open(version) {
      putToolsAway();
      gitView.toggle(Boolean(version), version);
    },
    onLayout: () => (editor ? editor.relayout() : fit()),
  });
  /** An older version is only looked at: the tools that write are put away first. */
  function putToolsAway() {
    pen.toggle(false);
    laser.toggle(false);
    if (review.active()) review.toggle(false);
  }
  /** Width taken on the right of the stage by the comments or the history. */
  const inset = () => Math.max(review.inset(), history.inset());
  const pen = createPen(stage, { onChange: (message) => presenter.pen(message) });
  const printPdf = async ({ picked, perStep, onProgress }) =>
    (await import("./print.js")).printSlides({ slides, numbers, footer, picked, perStep, onProgress });
  const options = createOptions({ names, current: () => state.index, pen, printPdf });
  const keys = noteKeys(names);
  const notes = createNotes(keys);
  const bib = createBibliography();
  overview = createOverview({
    slides, numbers, names,
    current: () => state.index,
    onPick: (index) => go(index, 0, false),
    isHidden: (index) => notes.isHidden(index),
    onHide: (index, on) => {
      hideSlide(index, on);
      editor?.refreshHidden();
    },
    gitStatus: (index) => git.statusOf(index),
    onOpen: () => git.refresh(),
  });
  function hideSlide(index, on) {
    notes.setHidden(index, on);
    presenter.hidden(notes.hiddenKeys());
  }
  // Navigation received from the other window (presenter ↔ audience): applied without echoing it.
  const apply = {
    current: () => ({ index: state.index, step: state.step, animate: false }),
    to(index, step, animate) {
      if (index === state.index && step === state.step) return;
      state.remote = true;
      show(index, step, animate);
      state.remote = false;
    },
  };
  const laser = createLaser(stage, { onMove: (...args) => presenter.laser(...args) });
  const presenter = createPresenter({ slides, numbers, names, notes, footer, apply, onLaser: laser.remote, pen, onLayout: () => fit() });

  // The stage fills the window, minus the editing interface, the edit-mode panel or the
  // presenter view.
  const fit = () => {
    const area = presenter.area() ?? editor?.area() ?? { x: 0, y: 0, w: innerWidth - inset(), h: innerHeight };
    const scale = Math.min(area.w / STAGE.width, area.h / STAGE.height);
    stage.style.left = `${area.x + area.w / 2}px`;
    stage.style.top = `${area.y + area.h / 2}px`;
    stage.style.transform = `translate(-50%, -50%) scale(${scale})`;
  };

  const mount = (index) => mountSlide(slides[index], stage, footerNode);

  /** User navigation in this window. */
  const go = (index, step, animate) => show(index, step, animate);

  function show(index, step, animate) {
    state.tween?.kill();
    // A slide being edited is shown still, in its final state (deck/editor-canvas.js).
    if (editor?.editing(index)) animate = false;
    let changed = false;
    if (index !== state.index) {
      const old = state.current;
      stage.querySelectorAll(".slide.leaving").forEach((el) => el.remove());
      old?.tl.kill();
      old?.el.ambient?.kill();
      if (old && animate) {
        old.el.classList.add("leaving");
        gsap.to(old.el, { opacity: 0, duration: FADE, ease: "power2.in", onComplete: () => old.el.remove() });
      } else old?.el.remove();
      changed = Boolean(old);
      state.current = mount(index);
      // Home page thumbnails stay still.
      if (!thumbnail()) state.current.el.ambient?.play(0);
      state.index = index;
    }
    const { tl, stops } = state.current;
    const target = step < 0 ? stops.length - 1 : Math.min(step, stops.length - 1);
    if (animate) {
      const from = target === 0 ? 0 : stops[target - 1];
      tl.seek(from);
      state.tween = tl.tweenFromTo(from, stops[target], { delay: changed ? FADE * 0.6 : 0 });
    } else tl.seek(stops[target]);
    state.step = target;
    // Position in the talk, for the themes that draw a progress bar (CSS `var(--progress)`).
    stage.style.setProperty("--progress", numbers[index] / allSlides.length);
    pen.setSlide(index);
    if (footerNode) updateFooter(footerNode, numbers[index], slides[index].context ?? "", animate);
    review.update(index, target, stops.length);
    editor?.update(index, target, stops.length);
    if (state.remote) presenter.refresh(index, target, stops.length);
    else presenter.notify(index, target, animate, stops.length);
    gitView.sync();
    window.history.replaceState(null, "", `#/${index + 1}/${target + 1}`);
  }

  /** Nearest slide not hidden from `index` in direction `dir` (±1), or -1. */
  function visible(index, dir) {
    for (let i = index; i >= 0 && i < slides.length; i += dir) if (!notes.isHidden(i)) return i;
    return -1;
  }

  // Hidden slides are skipped, though one opened from the overview still plays its steps.
  function next() {
    if (state.step < state.current.stops.length - 1) return show(state.index, state.step + 1, true);
    const index = visible(state.index + 1, 1);
    if (index >= 0) show(index, 0, true);
  }

  function prev() {
    if (state.step > 0) return show(state.index, state.step - 1, false);
    const index = visible(state.index - 1, -1);
    if (index >= 0) show(index, -1, false);
  }

  function fromHash() {
    const match = location.hash.match(/^#\/(\d+)(?:\/(\d+))?/);
    if (!match) return false;
    const index = Math.min(Math.max(Number(match[1]) - 1, 0), slides.length - 1);
    show(index, 0, false);
    show(index, Math.min(Number(match[2] ?? 1) - 1, state.current.stops.length - 1), false);
    return true;
  }

  addEventListener("resize", fit);
  addEventListener("hashchange", fromHash);
  // Shortcuts are configured in the options window (o key); see ACTIONS in ui.js.
  const actions = {
    next,
    prev,
    first: () => show(Math.max(0, visible(0, 1)), 0, false),
    last: () => show(Math.max(0, visible(slides.length - 1, -1)), -1, false),
    fullscreen: () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()),
    options: () => options.toggle(),
    pen: () => {
      if (review.active()) return;
      laser.toggle(false);
      pen.toggle();
    },
    penUndo: () => pen.undo(),
    penClear: () => pen.clear(),
    edit: () => {
      pen.toggle(false);
      history.toggle(false);
      review.toggle();
    },
    home: () => hasHome() && location.assign(HOME_URL),
    presenter: () => presenter.open(),
    overview: () => overview.toggle(),
    laser: () => {
      pen.toggle(false);
      laser.toggle();
    },
    bib: () => bib.toggle(),
    editor: () => editor.toggle(),
    gitView: () => {
      putToolsAway();
      return gitView.toggle();
    },
    history: () => {
      if (review.active()) review.toggle(false);
      history.toggle();
    },
  };
  // Editing interface (deck/editor.js): its menus reuse these actions.
  editor = createEditor({
    slides, numbers, names, actions,
    goto: (index, step) => show(index, step, false),
    isHidden: (index) => notes.isHidden(index),
    onHide: hideSlide,
    openExport: () => options.toggle(true, "export"),
    extraInset: inset,
    onLayout: () => fit(),
    stage,
    current: () => state.current,
    /** Builds the current slide again (its scene changed), on the same step. */
    refresh() {
      const { index, step } = state;
      state.index = -1;
      show(index, step, false);
    },
    /** Plays the current slide from its start to its end (animation preview), then `done()`. */
    play(done) {
      const { index } = state;
      state.index = -1;
      show(index, 0, false);
      const { tl } = state.current;
      state.tween = tl.tweenFromTo(0, tl.duration(), { onComplete: done });
    },
    /** A scene was saved: the presenter window loads it again. */
    onSaved() {
      presenter.reloadPeers(state.index, state.step);
      git.refresh();
    },
    rebuild,
    /** Number of edit-mode comments on a slide (badge of the film strip). */
    comments: (index) => review.api.count(index),
    /** Uncommitted Git diff status of a slide, when enabled in Options. */
    gitStatus: (index) => git.statusOf(index),
    /** Notes, hidden state and comments of a slide, which an undo gives back. */
    stateOf: (index) => ({ notes: notes.stateOf(index), review: review.stateOf(index) }),
  });

  /** Replaces the slides in every list of the deck, which its tools share. */
  function adopt(fresh) {
    allSlides = fresh.slides;
    slides.splice(0, slides.length, ...allSlides);
    numbers.splice(0, numbers.length, ...allSlides.map((_, i) => i + 1));
    names.splice(0, names.length, ...slides.map(nameOf));
    keys.splice(0, keys.length, ...noteKeys(names));
    document.documentElement.style.setProperty("--total", `"${allSlides.length}"`);
    setTotal(allSlides.length);
  }

  /**
   * slides.json changed (visual editor): the slides are read again and every list of the deck
   * is updated in place, without reloading the page. The presenter window reloads. The slide
   * now at `i` was at `origin[i]` (-1: new), so that its notes and comments follow it, and
   * `restore` gives back those of slides that come back (undo of a deletion).
   */
  async function rebuild(focus, { origin, restore = {} } = {}) {
    const before = [...keys];
    adopt(await loadManifest());
    if (origin) {
      notes.remap(origin, before);
      review.remap(origin, Object.fromEntries(Object.entries(restore).map(([i, state]) => [i, state?.review])));
      for (const [i, state] of Object.entries(restore)) if (state?.notes) notes.setState(Number(i), state.notes);
    }
    // Pen strokes are kept by slide position, which has changed.
    pen.clear(true);
    overview.rebuild();
    editor.rebuild();
    git.refresh();
    state.index = -1;
    show(Math.max(0, Math.min(focus, slides.length - 1)), 0, false);
    presenter.reloadPeers(state.index, state.step);
  }

  /**
   * Files of the presentation changed on disk (an agent, a text editor): the slides are read
   * again in place, on the same slide and step, and what changed flashes. `changed(src)` tells
   * whether a file of slides.json is among them, `shared` that another file is (helpers.js,
   * data, bibliography), which any slide may use. Returns false when the page must reload.
   */
  async function update({ changed, code, shared }) {
    const before = (currentManifest()?.entries ?? []).map((entry) => JSON.stringify(entry));
    const busy = () => editor.busy() || state.tween?.isActive();
    let fresh, seen, looked;
    await Promise.all([review.reload(), notes.reload()]);
    // Read again when the user changed or left the slide meanwhile. Nothing waits after that.
    do {
      while (busy()) await new Promise((done) => setTimeout(done, BUSY_MS));
      seen = state.index;
      looked = picture(slides[seen]);
      fresh = await loadManifest(undefined, { fresh: !fresh });
      if (shared) await loadBibliography();
    } while (busy() || seen !== state.index);
    if (JSON.stringify(fresh.footer) !== JSON.stringify(footer)) return false;
    const { entries } = fresh;
    const after = entries.map((entry) => JSON.stringify(entry));
    const listed = after.join() !== before.join();
    const edited = entries.flatMap((entry, i) => (changed(entry.src) || changed(entry.overlay) || !before.includes(after[i]) ? [i] : []));
    const index = listed ? follow(before, after, state.index) : state.index;
    const moved = before.map((entry) => JSON.parse(entry).src).join() !== entries.map((entry) => entry.src).join();
    adopt(fresh);
    // Pen strokes are kept by slide position.
    if (moved) pen.clear(true);
    overview.rebuild();
    editor.reload({ listed, edited, all: shared || code });
    editor.refreshHidden();
    git.refresh();
    // A slide in code may use any module, so only a change of other scenes leaves it alone.
    if (listed || shared || code || edited.includes(index)) {
      let looks = null;
      try {
        looks = picture(slides[index], true);
      } catch (error) {
        console.error(`${entries[index].src}`, error);
        slides[index] = errorSlide(entries[index].src, error);
      }
      const { step } = state;
      state.index = -1;
      // The other window updates itself from the same files.
      state.remote = true;
      try {
        show(index, step, false);
      } finally {
        state.remote = false;
      }
      if (edited.includes(index) || looks !== looked) flashStage(stage, slides[index].failed);
    } else presenter.redraw();
    return true;
  }

  // Hidden slides are known once notes.json is read.
  notes.ready.then(() => editor.refreshHidden());
  // The toolbar shows which tool is on (pen, laser, comments).
  const syncModes = () => {
    editor.setMode("pen", pen.active());
    editor.setMode("laser", laser.active());
    editor.setMode("edit", review.active());
    editor.setMode("history", history.active());
  };
  for (const [name, run] of Object.entries(actions)) {
    actions[name] = (...args) => {
      const result = run(...args);
      Promise.resolve(result).then(syncModes);
      return result;
    };
  }
  addEventListener("keydown", (event) => {
    if (thumbnail()) return;
    if (options.handleKey(event)) return event.preventDefault();
    if (bib.handleKey(event)) return event.preventDefault();
    if (overview.handleKey(event, actionFor(event))) return event.preventDefault();
    if (gitView.active()) {
      const action = event.key === "Escape" ? "gitView" : actionFor(event);
      if (!gitView.allows(action)) return;
      actions[action]();
      return event.preventDefault();
    }
    if (editor.handleKey(event)) return event.preventDefault();
    if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
    if (review.handleKey(event)) return event.preventDefault();
    if (event.key === "Escape" && pen.active()) return pen.toggle(false), syncModes(), event.preventDefault();
    if (event.key === "Escape" && laser.active()) return laser.toggle(false), syncModes(), event.preventDefault();
    const action = actionFor(event);
    if (!action) return;
    actions[action]();
    event.preventDefault();
  });
  fit();
  if (!fromHash()) show(0, 0, true);
  // Home page thumbnail: a still copy for the next visits (deck/thumb.js).
  if (thumbnail()) import("./thumb.js").then((thumb) => thumb.sendThumbnail(stage));
  liveReload({ update, release: (changed) => editor.release(changed) });
  if (tourPending()) import("./tour-deck.js").then((tour) => tour.startDeckTour());

  window.deck = {
    goto: (slide, step = 1) => show(slide - 1, step - 1, false),
    /**
     * Freezes the step's animation at a fraction of its duration (0 = start, 1 = end). The
     * ambient loop follows the timeline's time, plus `later` seconds (one more cycle, GIF).
     */
    frame: (slide, step, fraction, later = 0) => {
      show(slide - 1, step - 1, false);
      const { tl, stops, el } = state.current;
      const from = step === 1 ? 0 : stops[step - 2];
      tl.seek(from + (stops[step - 1] - from) * fraction);
      el.ambient?.pause(tl.time() + later);
    },
    /** Edit-mode feedback (`e` key): see tools/review.py. */
    review: review.api,
    /** `stops`: end of each step, in timeline seconds (GIF export). */
    info: () => ({
      slide: state.index + 1,
      step: state.step + 1,
      steps: state.current.stops.length,
      stops: [...state.current.stops],
      /** Repeating timelines (e.g. a welcome loop): the GIF export keeps a single cycle. */
      loops: state.current.tl
        .getChildren(false, false, true)
        .filter((child) => child.repeat() !== 0)
        .map((child) => ({ start: child.startTime(), cycle: child.duration(), end: child.endTime() })),
      /** Cycle of the ambient loop, in seconds (0 without one): the GIF export plays one. */
      ambient: state.current.el.ambient?.duration() ?? 0,
      slides: slides.length,
    }),
  };
}

/** HTML of a slide in its final state, to know whether a change shows on it. */
function picture(slide, strict = false) {
  const stage = document.createElement("div");
  stage.className = "stage";
  stage.style.visibility = "hidden";
  stage.style.pointerEvents = "none";
  document.body.appendChild(stage);
  try {
    const { el, tl } = mountSlide(slide, stage);
    tl.seek(tl.duration());
    const html = el.innerHTML;
    tl.kill();
    el.ambient?.kill();
    return html;
  } catch (error) {
    if (strict) throw error;
    return null;
  } finally {
    stage.remove();
  }
}

/** New position of the slide that was at `index`: the same entry, or the same file, nearby. */
function follow(before, after, index) {
  const src = (entry) => JSON.parse(entry).src;
  const nearest = (test) => after.flatMap((entry, i) => (test(entry) ? [i] : [])).sort((a, b) => Math.abs(a - index) - Math.abs(b - index))[0];
  const old = before[index];
  return nearest((entry) => entry === old) ?? nearest((entry) => src(entry) === src(old)) ?? Math.max(0, Math.min(index, after.length - 1));
}

/** Page number and context, which cross-fades when the part changes. */
function updateFooter(node, number, html, animate) {
  setPage(node, number);
  const context = node.querySelector(".context");
  if (context.dataset.html === html) return;
  context.dataset.html = html;
  gsap.killTweensOf(context);
  if (!animate) {
    context.innerHTML = html;
    gsap.set(context, { opacity: 1, x: 0 });
    return;
  }
  gsap.to(context, {
    opacity: 0, x: 8, duration: 0.2, ease: "power2.in",
    onComplete: () => {
      context.innerHTML = html;
      gsap.fromTo(context, { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.5, ease: "expo.out" });
    },
  });
}
