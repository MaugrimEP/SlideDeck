/**
 * Overview (`g` key): every slide in a grid, in its final state.
 * Arrows to move, Enter or a click to go there, Esc or `g` to close.
 * The eye icon (or `h`) hides a slide: navigation skips it, the overview still opens it.
 */
import { t } from "./i18n.js";
import { freeze, miniStage } from "./mount.js";

const EYE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>`;
const EYE_OFF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-2.6 3.4M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>`;

export function createOverview({ slides, numbers, names, current, onPick, isHidden, onHide, gitStatus = () => null, onOpen }) {
  const state = { open: false, built: false, selected: 0 };
  const root = document.createElement("div");
  root.className = "ov-backdrop";
  root.style.display = "none"; // until options.css is loaded
  root.innerHTML = `<header class="ov-head"><strong>${t("overview.title")}</strong><span></span></header><div class="ov-grid"></div>`;
  document.body.appendChild(root);
  const cards = [];

  /** Cards of the slides, without their thumbnails (built when the overview opens). */
  function fill() {
    root.querySelector(".ov-head span").textContent = t("overview.help", { n: slides.length });
    root.querySelector(".ov-grid").innerHTML = slides
      .map((_, i) => `<button class="ov-card" data-index="${i}"><div class="ov-thumb"><span class="ov-eye" role="button"></span></div><span class="ov-label"><b>${numbers[i]}</b>${names[i] || ""}</span></button>`)
      .join("");
    cards.splice(0, cards.length, ...root.querySelectorAll(".ov-card"));
    state.built = false;
  }
  fill();

  root.addEventListener("click", (event) => {
    const card = event.target.closest(".ov-card");
    if (card && event.target.closest(".ov-eye")) hide(Number(card.dataset.index));
    else if (card) pick(Number(card.dataset.index));
    else if (event.target === root) toggle(false);
  });

  /** Thumbnails are built once, in small batches so the page does not freeze. */
  function build() {
    state.built = true;
    let i = 0;
    const batch = () => {
      const end = Math.min(i + 3, slides.length);
      for (; i < end; i++) {
        try {
          freeze(slides[i], miniStage(cards[i].querySelector(".ov-thumb")));
        } catch (error) {
          console.warn(`Overview: slide ${numbers[i]}`, error);
        }
      }
      if (i < slides.length) requestAnimationFrame(batch);
    };
    batch();
  }

  /** Eye icon and dimmed thumbnail of a hidden slide. */
  function paint(index) {
    const hidden = isHidden(index);
    const eye = cards[index].querySelector(".ov-eye");
    cards[index].classList.toggle("hidden-slide", hidden);
    eye.innerHTML = hidden ? EYE_OFF : EYE;
    eye.title = t(hidden ? "overview.show" : "overview.hide");
  }

  /** Coloured glow around thumbnails whose files have uncommitted Git changes. */
  function refreshGit() {
    cards.forEach((card, i) => {
      const kind = gitStatus(i);
      if (kind) {
        card.dataset.git = kind;
        card.title = t(`git.${kind}`);
      } else {
        delete card.dataset.git;
        card.removeAttribute("title");
      }
    });
  }

  function hide(index) {
    onHide(index, !isHidden(index));
    paint(index);
  }

  function select(index) {
    state.selected = Math.max(0, Math.min(slides.length - 1, index));
    cards.forEach((card, i) => card.classList.toggle("selected", i === state.selected));
    cards[state.selected].scrollIntoView({ block: "nearest" });
  }

  function pick(index) {
    toggle(false);
    onPick(index);
  }

  function toggle(on = !state.open) {
    state.open = on;
    root.classList.toggle("open", on);
    if (!on) return;
    if (!state.built) build();
    cards.forEach((card, i) => {
      card.classList.toggle("current", i === current());
      paint(i);
    });
    refreshGit();
    onOpen?.();
    select(current());
  }

  function columns() {
    const tops = cards.map((card) => card.offsetTop);
    return Math.max(1, tops.filter((top) => top === tops[0]).length);
  }

  /** Handles keys while the overview is open and returns true when the key is consumed. */
  function handleKey(event, action) {
    if (!state.open) return false;
    const moves = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns(), ArrowUp: -columns() };
    if (moves[event.key]) select(state.selected + moves[event.key]);
    else if (event.key === "Enter" || event.key === " ") pick(state.selected);
    else if (event.key === "Home") select(0);
    else if (event.key === "End") select(slides.length - 1);
    else if (event.key.toLowerCase() === "h" && !event.ctrlKey && !event.metaKey && !event.altKey) hide(state.selected);
    else if (event.key === "Escape" || action === "overview") toggle(false);
    return true;
  }

  /** The slides changed (visual editor): the cards are made again. */
  function rebuild() {
    fill();
    if (state.open) toggle(true);
  }

  return { toggle, handleKey, rebuild, refreshGit, isOpen: () => state.open };
}
