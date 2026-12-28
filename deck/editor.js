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
import { SHAPE_TOOLS, TEXT_COLORS, createCanvas } from "./editor-canvas.js";
import { isHex, palette, rememberColor, usedColors } from "./editor-colors.js";
import { DEFAULT_LAYOUT, LAYOUTS, createSlideOps } from "./editor-slides.js";
import { flashFrame } from "./live.js";
import { currentManifest } from "./manifest.js";
import { freeze, miniStage } from "./mount.js";
import { HOME_URL, exported, hasHome, loadStyle, settings, thumbnail } from "./ui.js";

const ACTIVE_KEY = "deck-editor-active";
const PANEL_KEY = "deck-editor-panel";
/** Heights and widths of the interface, in CSS px (mirrored in editor.css). */
const SIZE = { top: 100, film: 208, steps: 52, panel: 300, gap: 32 };
const REVEAL_ZONE = { x: 320, y: 72 };

/** Largest table the size picker offers. */
const TABLE_PICK = { rows: 8, cols: 10 };

const ICONS = {
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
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
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  select: '<path d="M5 3l14 8-6 2-3 6z"/>',
  text: '<path d="M5 6V4h14v2"/><path d="M12 4v16"/><path d="M9 20h6"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 8"/>',
  formula: '<path d="M18 5H7l6 7-6 7h11"/>',
  comment: '<path d="M4 5h16v11H9l-5 4z"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 14.8h18M9 4v16M15 4v16"/>',
  list: '<circle cx="5" cy="7" r="1.2"/><circle cx="5" cy="12" r="1.2"/><circle cx="5" cy="17" r="1.2"/><path d="M10 7h10M10 12h10M10 17h10"/>',
  alignLeft: '<path d="M4 6h16M4 10h10M4 14h16M4 18h10"/>',
  alignCenter: '<path d="M4 6h16M7 10h10M4 14h16M7 18h10"/>',
  alignRight: '<path d="M4 6h16M10 10h10M4 14h16M10 18h10"/>',
  alignTop: '<path d="M4 4h16"/><path d="M9 8h6v8H9z"/>',
  alignMiddle: '<path d="M4 12h3M17 12h3"/><path d="M9 7h6v10H9z"/>',
  alignBottom: '<path d="M4 20h16"/><path d="M9 8h6v8H9z"/>',
  rect: '<rect x="4" y="6" width="16" height="12" rx="2"/>',
  ellipse: '<ellipse cx="12" cy="12" rx="9" ry="7"/>',
  line: '<path d="M5 19L19 5"/>',
  arrow: '<path d="M5 19L19 5"/><path d="M10 5h9v9"/>',
  git: '<circle cx="12" cy="12" r="3.5"/><path d="M12 3v5.5M12 15.5V21"/>',
  history: '<circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="9" r="2.2"/><path d="M6 7.2v9.6M18 11.2c0 4-6 3-10.5 6"/>',
  arrowUp: '<path d="M12 19V5"/><path d="M6 11l6-6 6 6"/>',
  arrowDown: '<path d="M12 5v14"/><path d="M6 13l6 6 6-6"/>',
};
const DRAG_THRESHOLD = 6;
const TOAST_MS = 6000;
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
    "ed.kindHelp.code": "Written in code by you or an agent, who changes the code itself. The shapes and texts you add go in a layer drawn over it, in its steps.",
    "ed.kindHelp.scene": "Described as data in a .json file, which the editor changes directly. Select an element to see its format options.",
    "ed.source": "File",
    "ed.function": "Function",
    "ed.steps": "Steps",
    "ed.elements": "Elements",
    "ed.hidden": "Skipped when presenting",
    "ed.panelClose": "Close the panel",
    "ed.edit": "Edit",
    "ed.undo": "Undo",
    "ed.new": "New slide",
    "ed.newLayout": "New slide with a layout…",
    "ed.duplicate": "Duplicate slide",
    "ed.delete": "Delete slide",
    "ed.moveUp": "Move slide up",
    "ed.moveDown": "Move slide down",
    "ed.layout.title-text": "Title and text",
    "ed.layout.two-columns": "Two columns",
    "ed.layout.title": "Title only",
    "ed.layout.section": "Section header",
    "ed.layout.blank": "Blank",
    "ed.toast.added": "Slide added",
    "ed.toast.duplicated": "Slide duplicated",
    "ed.toast.deleted": "Slide deleted",
    "ed.toast.moved": "Slide moved",
    "ed.toast.undone": "Change undone",
    "ed.error": "Could not save the change ({error})",
    "ed.tool.select": "Select",
    "ed.tool.text": "Text box",
    "ed.insert.image": "Image",
    "ed.insert.formula": "Formula",
    "ed.insert.table": "Table",
    "ed.group": "Group",
    "ed.ungroup": "Ungroup",
    "ed.crop": "Crop the image",
    "ed.cropReset": "Show the whole image",
    "ed.type.table": "Table",
    "ed.p.table": "Table",
    "ed.p.header": "Header row",
    "ed.p.accent": "Colour",
    "ed.table.rowAbove": "Insert a row above",
    "ed.table.rowBelow": "Insert a row below",
    "ed.table.colLeft": "Insert a column on the left",
    "ed.table.colRight": "Insert a column on the right",
    "ed.table.deleteRow": "Delete the row",
    "ed.table.deleteRows": "Delete the rows",
    "ed.table.deleteCol": "Delete the column",
    "ed.table.deleteCols": "Delete the columns",
    "ed.table.evenCols": "Even out the columns",
    "ed.table.evenRows": "Even out the rows",
    "ed.formatOptions": "Format options",
    "ed.multiple": "{n} elements",
    "ed.type.text": "Text",
    "ed.type.bullets": "List",
    "ed.type.rect": "Rectangle",
    "ed.type.ellipse": "Ellipse",
    "ed.type.line": "Line",
    "ed.type.arrow": "Arrow",
    "ed.type.tex": "Formula",
    "ed.type.image": "Image",
    "ed.p.geometry": "Position and size",
    "ed.p.fill": "Fill",
    "ed.p.line": "Outline",
    "ed.p.none": "None",
    "ed.p.width": "Thickness",
    "ed.p.dash": "Dashes",
    "ed.p.dash.solid": "Solid",
    "ed.p.dash.dashed": "Dashed",
    "ed.p.dash.dotted": "Dotted",
    "ed.p.radius": "Corner radius",
    "ed.p.opacity": "Opacity",
    "ed.p.formula": "LaTeX source",
    "ed.p.display": "Display style (large operators)",
    "ed.p.fit": "Fit",
    "ed.p.fit.contain": "Whole image",
    "ed.p.fit.cover": "Fill the box",
    "ed.p.alt": "Description (alt)",
    "ed.p.animation": "Animation",
    "ed.preview": "Preview the animation",
    "ed.p.step": "Appears at step",
    "ed.p.enter": "Entrance",
    "ed.p.exit": "Leaves at step",
    "ed.p.never": "never",
    "ed.enter.rise": "Rise",
    "ed.enter.fade": "Fade",
    "ed.enter.pop": "Pop",
    "ed.enter.slide": "Slide in",
    "ed.enter.draw": "Draw",
    "ed.enter.none": "Instant",
    "ed.enter.default": "Default",
    "ed.imageError": "The image could not be added ({error})",
    "ed.font": "Font",
    "ed.font.serif": "Text font",
    "ed.font.display": "Heading font",
    "ed.size": "Font size",
    "ed.smaller": "Smaller",
    "ed.larger": "Larger",
    "ed.bold": "Bold",
    "ed.italic": "Italic",
    "ed.underline": "Underline",
    "ed.list": "Bulleted list",
    "ed.comments": "{n} comments, click to open them (e)",
    "ed.color": "Text colour",
    "ed.colorTheme": "Theme",
    "ed.colorUsed": "Used most",
    "ed.colorRecent": "Recent",
    "ed.colorCustom": "Another colour",
    "ed.color.ink": "Ink",
    "ed.color.ink-soft": "Grey",
    "ed.color.blue": "Blue",
    "ed.color.green": "Green",
    "ed.color.red": "Red",
    "ed.align": "Alignment",
    "ed.align.left": "Left",
    "ed.align.center": "Centre",
    "ed.align.right": "Right",
    "ed.align.top": "Top",
    "ed.align.middle": "Middle",
    "ed.align.bottom": "Bottom",
    "ed.tool.rect": "Rectangle",
    "ed.tool.ellipse": "Ellipse",
    "ed.tool.line": "Line",
    "ed.tool.arrow": "Arrow",
    "ed.visualOnly": "To draw on these slides, first choose « Allow adding and moving slides » in the Slide menu",
    "ed.cut": "Cut",
    "ed.copy": "Copy",
    "ed.paste": "Paste",
    "ed.duplicateEl": "Duplicate",
    "ed.deleteEl": "Delete",
    "ed.front": "Bring to front",
    "ed.forward": "Bring forward",
    "ed.backward": "Send backward",
    "ed.back": "Send to back",
    "ed.selectAll": "Select all",
    "ed.copySlide": "Copy slide",
    "ed.cutSlide": "Cut slide",
    "ed.pasteSlide": "Paste slide",
    "ed.toast.pasted": "Slide pasted",
    "ed.toast.copied": "Slide copied",
    "ed.codeElsewhere": "A slide written in code can only be pasted in its own presentation",
    "ed.locateUp": "Current slide ({n}) is above",
    "ed.locateDown": "Current slide ({n}) is below",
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
    "ed.kindHelp.code": "Écrite en code, par vous ou un agent, qui modifie le code lui-même. Les formes et les textes que vous ajoutez vont dans un calque posé dessus, dans ses étapes.",
    "ed.kindHelp.scene": "Décrite en données dans un fichier .json, que l'éditeur modifie directement. Sélectionnez un élément pour voir ses options de format.",
    "ed.source": "Fichier",
    "ed.function": "Fonction",
    "ed.steps": "Étapes",
    "ed.elements": "Éléments",
    "ed.hidden": "Passée en présentation",
    "ed.panelClose": "Fermer le panneau",
    "ed.edit": "Édition",
    "ed.undo": "Annuler",
    "ed.new": "Nouvelle slide",
    "ed.newLayout": "Nouvelle slide avec une mise en page…",
    "ed.duplicate": "Dupliquer la slide",
    "ed.delete": "Supprimer la slide",
    "ed.moveUp": "Monter la slide",
    "ed.moveDown": "Descendre la slide",
    "ed.layout.title-text": "Titre et texte",
    "ed.layout.two-columns": "Deux colonnes",
    "ed.layout.title": "Titre seul",
    "ed.layout.section": "Titre de partie",
    "ed.layout.blank": "Vide",
    "ed.toast.added": "Slide ajoutée",
    "ed.toast.duplicated": "Slide dupliquée",
    "ed.toast.deleted": "Slide supprimée",
    "ed.toast.moved": "Slide déplacée",
    "ed.toast.undone": "Modification annulée",
    "ed.error": "La modification n'a pas pu être enregistrée ({error})",
    "ed.tool.select": "Sélectionner",
    "ed.tool.text": "Zone de texte",
    "ed.insert.image": "Image",
    "ed.insert.formula": "Formule",
    "ed.insert.table": "Tableau",
    "ed.group": "Grouper",
    "ed.ungroup": "Dissocier",
    "ed.crop": "Recadrer l'image",
    "ed.cropReset": "Afficher toute l'image",
    "ed.type.table": "Tableau",
    "ed.p.table": "Tableau",
    "ed.p.header": "Ligne d'en-tête",
    "ed.p.accent": "Couleur",
    "ed.table.rowAbove": "Insérer une ligne au-dessus",
    "ed.table.rowBelow": "Insérer une ligne en dessous",
    "ed.table.colLeft": "Insérer une colonne à gauche",
    "ed.table.colRight": "Insérer une colonne à droite",
    "ed.table.deleteRow": "Supprimer la ligne",
    "ed.table.deleteRows": "Supprimer les lignes",
    "ed.table.deleteCol": "Supprimer la colonne",
    "ed.table.deleteCols": "Supprimer les colonnes",
    "ed.table.evenCols": "Répartir les colonnes uniformément",
    "ed.table.evenRows": "Répartir les lignes uniformément",
    "ed.formatOptions": "Options de format",
    "ed.multiple": "{n} éléments",
    "ed.type.text": "Texte",
    "ed.type.bullets": "Liste",
    "ed.type.rect": "Rectangle",
    "ed.type.ellipse": "Ellipse",
    "ed.type.line": "Trait",
    "ed.type.arrow": "Flèche",
    "ed.type.tex": "Formule",
    "ed.type.image": "Image",
    "ed.p.geometry": "Position et taille",
    "ed.p.fill": "Remplissage",
    "ed.p.line": "Contour",
    "ed.p.none": "Aucun",
    "ed.p.width": "Épaisseur",
    "ed.p.dash": "Tirets",
    "ed.p.dash.solid": "Plein",
    "ed.p.dash.dashed": "Tirets",
    "ed.p.dash.dotted": "Pointillés",
    "ed.p.radius": "Arrondi des coins",
    "ed.p.opacity": "Opacité",
    "ed.p.formula": "Source LaTeX",
    "ed.p.display": "Style display (grands opérateurs)",
    "ed.p.fit": "Ajustement",
    "ed.p.fit.contain": "Image entière",
    "ed.p.fit.cover": "Remplir le cadre",
    "ed.p.alt": "Description (alt)",
    "ed.p.animation": "Animation",
    "ed.preview": "Voir l'animation",
    "ed.p.step": "Apparaît à l'étape",
    "ed.p.enter": "Entrée",
    "ed.p.exit": "Disparaît à l'étape",
    "ed.p.never": "jamais",
    "ed.enter.rise": "Montée",
    "ed.enter.fade": "Fondu",
    "ed.enter.pop": "Rebond",
    "ed.enter.slide": "Glissé",
    "ed.enter.draw": "Tracé",
    "ed.enter.none": "Immédiate",
    "ed.enter.default": "Par défaut",
    "ed.imageError": "L'image n'a pas pu être ajoutée ({error})",
    "ed.font": "Police",
    "ed.font.serif": "Police du texte",
    "ed.font.display": "Police des titres",
    "ed.size": "Taille de police",
    "ed.smaller": "Plus petit",
    "ed.larger": "Plus grand",
    "ed.bold": "Gras",
    "ed.italic": "Italique",
    "ed.underline": "Souligné",
    "ed.list": "Liste à puces",
    "ed.comments": "{n} commentaires, cliquer pour les ouvrir (e)",
    "ed.color": "Couleur du texte",
    "ed.colorTheme": "Thème",
    "ed.colorUsed": "Les plus utilisées",
    "ed.colorRecent": "Récentes",
    "ed.colorCustom": "Autre couleur",
    "ed.color.ink": "Encre",
    "ed.color.ink-soft": "Gris",
    "ed.color.blue": "Bleu",
    "ed.color.green": "Vert",
    "ed.color.red": "Rouge",
    "ed.align": "Alignement",
    "ed.align.left": "À gauche",
    "ed.align.center": "Centré",
    "ed.align.right": "À droite",
    "ed.align.top": "En haut",
    "ed.align.middle": "Au milieu",
    "ed.align.bottom": "En bas",
    "ed.tool.rect": "Rectangle",
    "ed.tool.ellipse": "Ellipse",
    "ed.tool.line": "Trait",
    "ed.tool.arrow": "Flèche",
    "ed.visualOnly": "Pour dessiner sur ces slides, choisissez d'abord « Permettre d'ajouter et de déplacer les slides » dans le menu Diapositive",
    "ed.cut": "Couper",
    "ed.copy": "Copier",
    "ed.paste": "Coller",
    "ed.duplicateEl": "Dupliquer",
    "ed.deleteEl": "Supprimer",
    "ed.front": "Mettre au premier plan",
    "ed.forward": "Avancer",
    "ed.backward": "Reculer",
    "ed.back": "Mettre à l'arrière-plan",
    "ed.selectAll": "Tout sélectionner",
    "ed.copySlide": "Copier la slide",
    "ed.cutSlide": "Couper la slide",
    "ed.pasteSlide": "Coller la slide",
    "ed.toast.pasted": "Slide collée",
    "ed.toast.copied": "Slide copiée",
    "ed.codeElsewhere": "Une slide écrite en code ne se colle que dans sa propre présentation",
    "ed.locateUp": "La slide actuelle ({n}) est au-dessus",
    "ed.locateDown": "La slide actuelle ({n}) est en dessous",
  },
});

/** True where the interface may appear: a page served by tools/serve.py, in its own tab. */
export function editorAvailable() {
  const query = new URLSearchParams(location.search);
  return hasHome() && !exported() && !thumbnail() && !query.has("presenter") && window.top === window;
}

const STUB = { area: () => null, active: () => false, editing: () => false, toggle() {}, update() {}, refreshHidden() {}, refreshComments() {}, refreshGit() {}, rebuild() {}, busy: () => false, release() {}, reload() {}, handleKey: () => false, setMode() {}, setGitView() {}, relayout() {} };

/**
 * `slides`, `numbers`, `names`: the deck's slides. `actions`: the deck's keyboard actions,
 * reused by the menus. `goto(index, step)` jumps without animation. `isHidden` / `onHide`:
 * slides skipped when presenting. `extraInset()`: width taken on the right by another panel
 * (edit-mode comments). `onLayout()`: the stage must be fitted again.
 */
export function createEditor({ slides, numbers, names, actions, goto, isHidden, onHide, openExport, extraInset = () => 0, onLayout, stage, current, refresh, onSaved, rebuild, stateOf, play, comments = () => 0, gitStatus = () => null }) {
  if (!editorAvailable()) return STUB;
  loadStyle("editor.css");
  // A deck opened from the home page (`?edit`) starts with the interface open.
  if (openedFromHome()) remember(ACTIVE_KEY, true);
  const state = { active: remembered(ACTIVE_KEY, false), panel: remembered(PANEL_KEY, false), index: 0, step: 0, steps: 1, menu: null };
  // Updated in place when slides.json is read again (`rebuild`).
  const entries = [...(currentManifest()?.entries ?? [])];
  const ops = createSlideOps({ onChange: rebuild, stateOf });
  /** The film strip has the keyboard focus (Delete removes the current slide), as in Google Slides. */
  let filmFocus = false;
  const canvas = createCanvas({
    stage, slides, entries, current, refresh,
    position: () => ({ index: state.index, step: state.step }),
    onSaved(index) {
      refreshThumb(index);
      onSaved();
    },
    onTool: () => render(),
    onContext: (at) => openMenu("element", at),
    onFormula: () => setPanel(true, ".ed-formula"),
    onOverlay: (index, src) => ops.setOverlay(index, src),
    onError: (message) => showToast(t("ed.error", { error: message })),
  });

  const root = document.createElement("div");
  root.className = "ed-root";
  root.style.display = "none"; // until editor.css is loaded
  root.innerHTML = `
    <header class="ed-top">
      <div class="ed-titlebar">
        <a class="ed-logo" href="${HOME_URL}" title="${t("ed.home")}">${icon("home")}</a>
        <div class="ed-heading">
          <div class="ed-name">${escape(document.title)}</div>
          <nav class="ed-menus">${["file", "edit", "view", "slide", "tools"].map((id) => `<button class="ed-menu-button" data-menu="${id}">${t(`ed.${id}`)}</button>`).join("")}</nav>
        </div>
        <div class="ed-actions">
          <button class="ed-icon" data-act="gitView" data-mode="git" title="${hint("gitView.button", "gitView")}" hidden>${icon("git")}</button>
          <button class="ed-icon" data-act="history" data-mode="history" title="${hint("history.title", "history")}">${icon("history")}</button>
          <button class="ed-icon" data-act="presenter" title="${hint("ed.presenter", "presenter")}">${icon("presenter")}</button>
          <button class="ed-icon" data-act="options" title="${hint("ed.options", "options")}">${icon("gear")}</button>
          <button class="ed-present" data-act="present">${icon("play")}<span>${t("ed.present")}</span></button>
        </div>
      </div>
      <div class="ed-toolbar">
        <button class="ed-tool" data-act="undo" title="${t("ed.undo")} (Ctrl + Z)">${icon("undo")}</button>
        <span class="ed-sep"></span>
        ${["select", ...SHAPE_TOOLS].map((tool) => `<button class="ed-tool" data-tool="${tool}" title="${t(`ed.tool.${tool}`)}">${icon(tool)}</button>`).join("")}
        <button class="ed-tool" data-insert="image" title="${t("ed.insert.image")}">${icon("image")}</button>
        <button class="ed-tool" data-insert="formula" title="${t("ed.insert.formula")}">${icon("formula")}</button>
        <span class="ed-pop-anchor">
          <button class="ed-tool" data-pop="table" title="${t("ed.insert.table")}">${icon("table")}</button>
          <div class="ed-pop ed-table-pick" data-for="table" hidden>
            <div class="ed-table-grid">${Array.from({ length: TABLE_PICK.rows * TABLE_PICK.cols }, (_, k) => `<i data-r="${Math.floor(k / TABLE_PICK.cols) + 1}" data-c="${(k % TABLE_PICK.cols) + 1}"></i>`).join("")}</div>
            <span class="ed-table-size">1 × 1</span>
          </div>
        </span>
        <input type="file" accept="image/*" class="ed-file" hidden />
        <span class="ed-sep"></span>
        <div class="ed-format" hidden>
          <select class="ed-select" data-format="font" title="${t("ed.font")}">
            ${["serif", "display"].map((font) => `<option value="${font}">${t(`ed.font.${font}`)}</option>`).join("")}
          </select>
          <span class="ed-sep"></span>
          <button class="ed-tool narrow" data-format="smaller" title="${t("ed.smaller")}">−</button>
          <input class="ed-size" data-format="size" type="number" min="8" max="400" title="${t("ed.size")}" />
          <button class="ed-tool narrow" data-format="larger" title="${t("ed.larger")}">+</button>
          <span class="ed-sep"></span>
          <button class="ed-tool" data-format="bold" title="${t("ed.bold")} (Ctrl + B)"><b>B</b></button>
          <button class="ed-tool" data-format="italic" title="${t("ed.italic")} (Ctrl + I)"><i>I</i></button>
          <button class="ed-tool" data-format="underline" title="${t("ed.underline")} (Ctrl + U)"><u>U</u></button>
          <button class="ed-tool" data-format="list" title="${t("ed.list")} (Ctrl + Shift + 8)">${icon("list")}</button>
          <span class="ed-pop-anchor">
            <button class="ed-tool" data-pop="color" title="${t("ed.color")}"><span class="ed-color-a">A<i></i></span></button>
            <div class="ed-pop ed-color-pop" data-for="color" hidden></div>
          </span>
          <span class="ed-pop-anchor">
            <button class="ed-tool" data-pop="align" title="${t("ed.align")}">${icon("alignLeft")}</button>
            <div class="ed-pop" data-for="align" hidden>
              ${["left", "center", "right"].map((a) => `<button class="ed-tool" data-align="${a}" title="${t(`ed.align.${a}`)}">${icon(`align${a[0].toUpperCase()}${a.slice(1)}`)}</button>`).join("")}
              <span class="ed-sep"></span>
              ${["top", "middle", "bottom"].map((a) => `<button class="ed-tool" data-valign="${a}" title="${t(`ed.align.${a}`)}">${icon(`align${a[0].toUpperCase()}${a.slice(1)}`)}</button>`).join("")}
            </div>
          </span>
        </div>
        <span class="ed-spring"></span>
        <button class="ed-tool" data-act="panel" data-mode="panel" title="${t("ed.panel")}">${icon("panel")}</button>
        <button class="ed-tool" data-act="fold" title="${hint("ed.fold", "editor")}">${icon("fold")}</button>
      </div>
    </header>
    <div class="ed-dropdown" hidden></div>
    <div class="ed-film-wrap">
      <nav class="ed-film"></nav>
      <button class="ed-film-hint up" data-act="locate" aria-hidden="true" tabindex="-1">${icon("arrowUp")}</button>
      <button class="ed-film-hint down" data-act="locate" aria-hidden="true" tabindex="-1">${icon("arrowDown")}</button>
    </div>
    <div class="ed-steps"></div>
    <aside class="ed-panel"></aside>
    <div class="ed-toast" hidden></div>`;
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
  const hintUp = root.querySelector(".ed-film-hint.up");
  const hintDown = root.querySelector(".ed-film-hint.down");
  const frames = [];
  const dropdown = root.querySelector(".ed-dropdown");
  /** Slide index last auto-scrolled into view, so manual scrolling stays put on the same slide. */
  let pinnedIndex = -1;

  /** Shows a round arrow at the top or bottom of the film strip when the current slide is out of view. */
  function updateFilmHint() {
    const setHint = (button, on, key) => {
      button.classList.toggle("on", on);
      button.setAttribute("aria-hidden", String(!on));
      button.tabIndex = on ? 0 : -1;
      if (on) {
        const label = t(key, { n: numbers[state.index] });
        button.title = label;
        button.setAttribute("aria-label", label);
      }
    };
    const thumb = state.active ? frames[state.index]?.querySelector(".ed-thumb") : null;
    const box = thumb ? film.getBoundingClientRect() : null;
    if (!box || !box.height) {
      setHint(hintUp, false);
      setHint(hintDown, false);
      return;
    }
    const rect = thumb.getBoundingClientRect();
    const above = rect.bottom <= box.top + 6;
    const below = !above && rect.top >= box.bottom - 6;
    setHint(hintUp, above, "ed.locateUp");
    setHint(hintDown, below, "ed.locateDown");
  }

  /** Brings the current slide back into the visible area of the film strip. */
  function scrollCurrent(block = "nearest", smooth = false) {
    if (!state.active || !film.clientHeight) return;
    const behavior = smooth && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto";
    frames[state.index]?.scrollIntoView({ block, behavior });
    pinnedIndex = state.index;
  }

  film.addEventListener("scroll", updateFilmHint, { passive: true });
  new ResizeObserver(() => {
    if (state.active && pinnedIndex !== state.index) scrollCurrent();
    updateFilmHint();
  }).observe(film);

  // ---------- thumbnails, built when they scroll into view ----------

  const built = new Set();
  const queue = [];
  let observed = false;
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
    for (const i of queue.splice(0, 2)) refreshThumb(i);
    if (queue.length) requestAnimationFrame(drain);
  }

  /**
   * Frames of the film strip. When the slides change, a slide that is still there keeps its
   * thumbnail (same manifest entry), so that only the new ones are drawn.
   */
  function fillFilm() {
    const kept = new Map();
    frames.forEach((frame, i) => {
      const mini = built.has(i) && frame.querySelector(".stage.mini");
      const key = JSON.stringify(entries[i] ?? i);
      if (mini && !kept.has(key)) kept.set(key, mini);
    });
    observer.disconnect();
    queue.length = 0;
    built.clear();
    entries.splice(0, entries.length, ...(currentManifest()?.entries ?? []));
    film.innerHTML = slides
      .map((slide, i) => `
      <div class="ed-frame" data-index="${i}">
        <span class="ed-number">${numbers[i]}</span>
        <button class="ed-thumb" data-goto="${i}" title="${escape(names[i] || t("ed.slideTitle", { n: numbers[i] }))}">
          <span class="ed-eye" data-hide="${i}" role="button"></span>
          <span class="ed-comments" data-comments="${i}" role="button" hidden></span>
          ${slide.scene ? "" : '<span class="ed-code" aria-hidden="true">&lt;/&gt;</span>'}
        </button>
      </div>`)
      .join("");
    frames.splice(0, frames.length, ...film.querySelectorAll(".ed-frame"));
    frames.forEach((frame, i) => {
      const key = JSON.stringify(entries[i] ?? i);
      const old = kept.get(key);
      if (!old) return;
      // A new mini stage, fitted to its frame, takes the drawing. A slide that appears twice
      // gets a copy for the second frame.
      const mini = miniStage(frame.querySelector(".ed-thumb"));
      if (old.used) mini.append(...[...old.used.childNodes].map((node) => node.cloneNode(true)));
      else {
        mini.append(...old.childNodes);
        old.used = mini;
      }
      built.add(i);
    });
    observed = false;
    pinnedIndex = -1;
  }

  /** Draws a thumbnail, again when its slide changed. */
  function refreshThumb(i) {
    if (!built.has(i)) return;
    const thumb = frames[i].querySelector(".ed-thumb");
    thumb.querySelector(".stage.mini")?.remove();
    try {
      freeze(slides[i], miniStage(thumb));
    } catch (error) {
      console.warn(`Film strip: slide ${numbers[i]}`, error);
    }
  }

  // ---------- menus ----------

  const last = () => slides.length - 1;
  const MENUS = {
    file: () => [
      { label: "ed.home", run: () => location.assign(HOME_URL) },
      { label: "ed.export", run: () => openExport() },
      { label: "ed.options", key: "options", run: actions.options },
    ],
    edit: () => [{ label: "ed.undo", shortcut: "Ctrl+z", run: undo, disabled: !ops.canUndo() && !canvas.hasHistory() }, "-", ...canvas.menuItems().map((item) => (canvas.editable(state.index) ? item : item === "-" ? item : { ...item, disabled: true }))],
    view: () => [
      { label: "ed.focus", key: "editor", run: () => toggle(false) },
      { label: "ed.present", run: present },
      { label: "ed.presenter", key: "presenter", run: actions.presenter },
      { label: "ed.overview", key: "overview", run: actions.overview },
      { label: "ed.panel", run: () => setPanel(!state.panel), checked: state.panel },
      { label: "ed.preview", run: preview, disabled: !canvas.editable(state.index) },
      { label: "ed.fullscreen", key: "fullscreen", run: actions.fullscreen },
    ],
    slide: () => [
      ...slideItems(state.index),
      "-",
      { label: "ed.prevSlide", run: () => step(-1) },
      { label: "ed.nextSlide", run: () => step(1) },
      { label: "ed.first", key: "first", run: actions.first },
      { label: "ed.last", key: "last", run: actions.last },
    ],
    tools: () => [
      { label: "ed.pen", key: "pen", run: actions.pen, checked: document.body.classList.contains("ed-mode-pen") },
      { label: "ed.laser", key: "laser", run: actions.laser, checked: document.body.classList.contains("ed-mode-laser") },
      { label: "ed.comments", key: "edit", run: actions.edit, checked: document.body.classList.contains("reviewing") },
      { label: "ed.bib", key: "bib", run: actions.bib },
    ],
    // Right click on the slide being edited.
    element: () => [...canvas.menuItems(), "-", { label: "ed.formatOptions", run: () => setPanel(true) }],
    // Right click on a thumbnail.
    context: () => slideItems(state.index),
  };

  /** Operations on the slide at `i`, shared by the Slide menu and the right click. */
  function slideItems(i) {
    return [
      { label: "ed.new", shortcut: "Ctrl+m", run: () => run(() => ops.add(DEFAULT_LAYOUT, i + 1)) },
      { label: "ed.newLayout", run: (at) => openMenu("layouts", at) },
      { label: "ed.duplicate", shortcut: "Ctrl+d", run: () => run(() => ops.duplicate(i)) },
      { label: "ed.cutSlide", shortcut: "Ctrl+x", run: () => run(() => ops.cut(i)), disabled: slides.length < 2 },
      { label: "ed.copySlide", shortcut: "Ctrl+c", run: () => copySlide(i) },
      { label: "ed.pasteSlide", shortcut: "Ctrl+v", run: () => pasteSlide(i + 1), disabled: !ops.canPaste() },
      { label: "ed.delete", shortcut: "Delete", run: () => run(() => ops.remove(i)), disabled: slides.length < 2 },
      "-",
      { label: "ed.moveUp", shortcut: "Ctrl+ArrowUp", run: () => run(() => ops.move(i, i - 1)), disabled: i === 0 },
      { label: "ed.moveDown", shortcut: "Ctrl+ArrowDown", run: () => run(() => ops.move(i, i + 1)), disabled: i === last() },
      "-",
      { label: isHidden(i) ? "ed.show" : "ed.hide", run: () => hide(i) },
    ];
  }
  let items = [];

  /** Opens a menu under its title, under `anchor` (an element) or at a point (right click). */
  function openMenu(id, anchor = null) {
    state.menu = id;
    root.querySelectorAll("[data-menu]").forEach((b) => b.classList.toggle("on", b.dataset.menu === id));
    if (!id) return (dropdown.hidden = true);
    dropdown.classList.toggle("layouts", id === "layouts");
    if (id === "layouts") {
      items = ops.layouts.map((layout) => ({ run: () => run(() => ops.add(layout, state.index + 1)) }));
      dropdown.innerHTML = ops.layouts.map((layout, i) => `<button data-item="${i}" class="ed-layout">${layoutPreview(layout)}<span>${t(`ed.layout.${layout}`)}</span></button>`).join("");
    } else {
      items = MENUS[id]();
      dropdown.innerHTML = items
        .map((item, i) => {
          if (item === "-") return "<hr />";
          const key = item.shortcut ?? (item.key ? settings.shortcuts[item.key]?.[0] : "");
          return `<button data-item="${i}" class="${item.checked ? "checked" : ""}" ${item.disabled ? "disabled" : ""}><span>${t(item.label)}</span><kbd>${key ? keyLabel(key) : ""}</kbd></button>`;
        })
        .join("");
    }
    const box = anchor?.getBoundingClientRect?.() ?? (anchor ? { left: anchor.x, bottom: anchor.y } : root.querySelector(`[data-menu="${id}"]`).getBoundingClientRect());
    dropdown.hidden = false;
    // Kept inside the window.
    const left = Math.min(box.left, innerWidth - dropdown.offsetWidth - 8);
    const top = Math.min(box.bottom + 4, innerHeight - dropdown.offsetHeight - 8);
    Object.assign(dropdown.style, { left: `${Math.max(8, left)}px`, top: `${Math.max(8, top)}px` });
  }

  root.addEventListener("click", (event) => {
    const target = event.target.closest("button, [data-hide], [data-comments]");
    if (!target) return;
    if (target.dataset.menu) return openMenu(state.menu === target.dataset.menu ? null : target.dataset.menu);
    if (target.dataset.item !== undefined) {
      const item = items[Number(target.dataset.item)];
      if (item.disabled) return;
      // A menu item that opens another menu (layouts) places it where this one was.
      const box = dropdown.getBoundingClientRect();
      openMenu(null);
      return item.run({ x: box.left, y: box.top - 4 });
    }
    if (target.dataset.tool) return canvas.editable(state.index) ? canvas.setTool(target.dataset.tool) : showToast(t("ed.visualOnly"));
    if (target.dataset.pop === "table" && !canvas.editable(state.index)) return showToast(t("ed.visualOnly"));
    if (target.dataset.pop === "color") renderColorPop();
    if (target.dataset.pop) return togglePop(target.dataset.pop);
    if (target.dataset.insert) {
      if (!canvas.editable(state.index)) return showToast(t("ed.visualOnly"));
      if (target.dataset.insert === "formula") return canvas.insertFormula(), setPanel(true, ".ed-formula");
      return root.querySelector(".ed-file").click();
    }
    if (target.dataset.color) return togglePop(null), rememberColor(target.dataset.color), canvas.format("color", target.dataset.color === "ink" ? undefined : target.dataset.color);
    if (target.dataset.align) return togglePop(null), canvas.format("align", target.dataset.align);
    if (target.dataset.valign) return togglePop(null), canvas.format("valign", target.dataset.valign === "top" ? undefined : target.dataset.valign);
    if (target.dataset.format) return formatButton(target.dataset.format);
    if (target.dataset.hide !== undefined) return event.stopPropagation(), hide(Number(target.dataset.hide));
    if (target.dataset.comments !== undefined) return event.stopPropagation(), openComments(Number(target.dataset.comments));
    if (target.dataset.goto !== undefined) {
      if (dragged) return (dragged = false);
      return goto(Number(target.dataset.goto), 0);
    }
    if (target.dataset.step !== undefined) return goto(state.index, Number(target.dataset.step));
    const act = target.dataset.act;
    if (act === "present") present();
    else if (act === "panel") setPanel(!state.panel);
    else if (act === "preview") preview();
    else if (act === "crop") canvas.startCrop();
    else if (act === "cropReset") canvas.resetCrop();
    else if (act === "fold") toggle(false);
    else if (act === "locate") scrollCurrent("center", true);
    else if (act === "undo") undo();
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
    filmFocus = Boolean(event.target.closest?.(".ed-film"));
  });
  film.addEventListener("contextmenu", (event) => {
    const frame = event.target.closest(".ed-frame");
    if (!frame) return;
    event.preventDefault();
    const i = Number(frame.dataset.index);
    if (i !== state.index) goto(i, 0);
    openMenu("context", { x: event.clientX, y: event.clientY });
  });

  // ---------- drag and drop in the film strip ----------

  let drag = null;
  let dragged = false;
  const marker = document.createElement("div");
  marker.className = "ed-drop";
  film.addEventListener("pointerdown", (event) => {
    const frame = event.target.closest(".ed-frame");
    if (!frame || event.button !== 0 || event.target.closest(".ed-eye")) return;
    drag = { from: Number(frame.dataset.index), x: event.clientX, y: event.clientY, on: false, to: null };
  });
  addEventListener("pointermove", (event) => {
    if (!drag) return;
    if (!drag.on && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_THRESHOLD) return;
    drag.on = true;
    document.body.classList.add("ed-dragging");
    frames[drag.from].classList.add("dragged");
    // Insertion point: before the first frame whose middle is below the pointer.
    const box = film.getBoundingClientRect();
    if (event.clientY < box.top + 40) film.scrollTop -= 12;
    else if (event.clientY > box.bottom - 40) film.scrollTop += 12;
    let to = frames.findIndex((frame) => {
      const rect = frame.getBoundingClientRect();
      return event.clientY < rect.top + rect.height / 2;
    });
    if (to < 0) to = frames.length;
    drag.to = to;
    const ref = frames[to] ?? frames.at(-1);
    const rect = ref.getBoundingClientRect();
    const y = (to < frames.length ? rect.top : rect.bottom) - box.top + film.scrollTop;
    marker.style.top = `${y}px`;
    if (!marker.isConnected) film.appendChild(marker);
  });
  addEventListener("pointerup", () => {
    if (!drag) return;
    const { from, to, on } = drag;
    drag = null;
    marker.remove();
    document.body.classList.remove("ed-dragging");
    frames[from].classList.remove("dragged");
    if (!on || to === null) return;
    dragged = true;
    setTimeout(() => (dragged = false), 0);
    // Dropping right above or below itself changes nothing.
    const target = to > from ? to - 1 : to;
    if (target !== from) run(() => ops.move(from, target));
  });
  // Buttons keep the keyboard on the slide (arrows still navigate after a click).
  root.addEventListener("mousedown", (event) => event.target.closest("button") && event.preventDefault());

  // ---------- actions ----------

  /** Slide operations in progress. */
  let running = 0;
  /** Runs a slide operation and says what it did, with Undo, or shows its error. */
  async function run(operation) {
    openMenu(null);
    running += 1;
    document.body.classList.add("ed-saving");
    try {
      // The element changes still waiting are written first: the slides are read again.
      await canvas.flush();
      const message = await operation();
      if (message) showToast(t(`ed.toast.${message}`), message !== "undone" && ops.canUndo());
    } catch (error) {
      showToast(error.message === "code-elsewhere" ? t("ed.codeElsewhere") : t("ed.error", { error: error.message }));
    } finally {
      running -= 1;
      document.body.classList.remove("ed-saving");
    }
  }

  // ---------- text formatting ----------

  const formatBar = root.querySelector(".ed-format");

  function formatButton(name) {
    const style = canvas.textState();
    if (!style) return;
    if (name === "list") return canvas.toggleList();
    if (name === "smaller" || name === "larger") return canvas.format("size", Math.max(8, style.size + (name === "larger" ? 4 : -4)));
    canvas.format(name, style.writing || !style[name] || undefined);
  }

  formatBar.querySelector("[data-format=font]").addEventListener("change", (event) => canvas.format("font", event.target.value === "serif" ? undefined : event.target.value));
  formatBar.querySelector("[data-format=size]").addEventListener("change", (event) => {
    const size = Math.round(Number(event.target.value));
    if (size >= 8) canvas.format("size", size);
  });

  /** The custom colours used most in the presentation, its slides and their layers. */
  function presentationColors() {
    return usedColors(slides.map((slide) => slide.scene ?? slide.overlay));
  }

  /** Fills the text colour picker as it opens: the frequent and recent colours change. */
  function renderColorPop() {
    const value = canvas.textState()?.color ?? "ink";
    root.querySelector(".ed-color-pop").innerHTML = palette({
      tokens: TEXT_COLORS,
      value,
      attrs: (colour) => `data-color="${colour}"`,
      custom: "text",
      used: presentationColors(),
      title: (token) => t(`ed.color.${token}`),
    });
  }

  // A colour of the system picker, for the text or for a fill or a line of the panel.
  root.addEventListener("change", (event) => {
    const field = event.target.closest?.("[data-custom]");
    if (!field) return;
    rememberColor(field.value);
    // The panel, which keeps the fields typed in, then shows the colour among the recent ones.
    field.blur();
    if (field.dataset.custom === "text") return togglePop(null), canvas.format("color", field.value);
    canvas.update({ [field.dataset.custom]: field.value });
  });

  function togglePop(name) {
    root.querySelectorAll(".ed-toolbar .ed-pop").forEach((pop) => (pop.hidden = pop.dataset.for !== name || !pop.hidden));
  }

  // Table size picker: the pointer spans the rows and columns, a click inserts the table.
  const tablePick = root.querySelector(".ed-table-pick");
  const pickAt = (cell) => {
    const r = Number(cell?.dataset.r ?? 0);
    const c = Number(cell?.dataset.c ?? 0);
    tablePick.querySelectorAll("i").forEach((i) => i.classList.toggle("on", Number(i.dataset.r) <= r && Number(i.dataset.c) <= c));
    tablePick.querySelector(".ed-table-size").textContent = `${Math.max(1, c)} × ${Math.max(1, r)}`;
    return { r, c };
  };
  tablePick.addEventListener("pointerover", (event) => event.target.matches("i") && pickAt(event.target));
  tablePick.addEventListener("click", (event) => {
    if (!event.target.matches("i")) return;
    const { r, c } = pickAt(event.target);
    togglePop(null);
    pickAt(null);
    canvas.insertTable(r, c);
  });
  // A click elsewhere closes an open picker.
  addEventListener("pointerdown", (event) => {
    if (!event.target.closest?.(".ed-pop-anchor")) togglePop(null);
  });

  /** The formatting bar shows the style of the text being written or selected. */
  function renderFormat(editable) {
    const style = editable ? canvas.textState() : null;
    formatBar.hidden = !style;
    if (!style) return togglePop(null);
    formatBar.querySelector("[data-format=font]").value = style.font === "display" ? "display" : "serif";
    const size = formatBar.querySelector("[data-format=size]");
    if (document.activeElement !== size) size.value = style.size;
    for (const name of ["bold", "italic", "underline"]) formatBar.querySelector(`[data-format=${name}]`).classList.toggle("on", style[name]);
    const list = formatBar.querySelector("[data-format=list]");
    list.classList.toggle("on", style.type === "bullets");
    // Only a text box becomes a list (not a shape, a formula or the title).
    list.disabled = !style.listable;
    formatBar.querySelector(".ed-color-a i").style.background = isHex(style.color) ? style.color : `var(--${style.color})`;
    formatBar.querySelector('[data-pop="align"]').innerHTML = icon(`align${style.align[0].toUpperCase()}${style.align.slice(1)}`);
    formatBar.querySelectorAll("[data-align]").forEach((button) => button.classList.toggle("on", button.dataset.align === style.align));
    formatBar.querySelectorAll("[data-valign]").forEach((button) => {
      button.classList.toggle("on", button.dataset.valign === style.valign);
      // Lists and titles follow their content: no vertical alignment.
      button.disabled = style.type === "bullets" || style.writing;
    });
  }
  // While writing, the bar follows the caret (bold where the caret is…).
  document.addEventListener("selectionchange", () => canvas.writing() && renderFormat(true));

  /** Undoes the last change: an element change of this slide first, then a slide operation. */
  function undo() {
    if (canvas.undo()) return;
    if (ops.canUndo()) run(() => ops.undo());
  }

  async function copySlide(i) {
    await ops.copy(i);
    showToast(t("ed.toast.copied"));
  }

  function pasteSlide(at) {
    if (!ops.canPaste()) return showToast(t("ed.codeElsewhere"));
    run(() => ops.paste(at));
  }

  function showToast(message, withUndo = false) {
    const toast = root.querySelector(".ed-toast");
    toast.innerHTML = `<span>${escape(message)}</span>${withUndo ? `<button data-act="undo">${t("ed.undo")}</button>` : ""}`;
    toast.hidden = false;
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(() => (toast.hidden = true), TOAST_MS);
  }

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

  /**
   * Plays the slide as it will be presented, without the editing layer, then goes back to
   * editing. A click or a key stops it.
   */
  let previewing = false;
  function preview() {
    if (previewing) return;
    previewing = true;
    const stop = () => {
      if (!previewing) return;
      previewing = false;
      removeEventListener("pointerdown", stop, true);
      removeEventListener("keydown", stop, true);
      refresh();
    };
    // Listened after this click, which started the preview.
    setTimeout(() => {
      addEventListener("pointerdown", stop, true);
      addEventListener("keydown", stop, true);
    });
    play(stop);
  }

  /** Opens or closes the side panel, and puts the cursor in `focus` (a field) when given. */
  function setPanel(on, focus = null) {
    state.panel = on;
    remember(PANEL_KEY, on);
    render();
    layout();
    if (focus) root.querySelector(`.ed-panel ${focus}`)?.focus();
  }

  function toggle(on = !state.active) {
    if (on === state.active) return;
    state.active = on;
    remember(ACTIVE_KEY, on);
    openMenu(null);
    document.body.classList.remove("ed-near");
    // The slide is built again: still and complete while it is edited, on its step otherwise.
    refresh();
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
    root.querySelector('[data-act="undo"]').disabled = !ops.canUndo() && !canvas.hasHistory();
    const editable = state.active && canvas.editable(state.index);
    root.querySelectorAll("[data-tool]").forEach((button) => {
      button.classList.toggle("on", editable && button.dataset.tool === canvas.tool());
      button.classList.toggle("muted", !editable);
    });
    canvas.sync(state.active && !previewing);
    renderFormat(editable);
    if (!state.active) {
      pinnedIndex = -1;
      updateFilmHint();
      return;
    }
    frames.forEach((frame, i) => frame.classList.toggle("current", i === state.index));
    if (!observed) frames.forEach((frame) => observer.observe(frame)), (observed = true);
    if (pinnedIndex !== state.index) scrollCurrent();
    updateFilmHint();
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
    const chosen = canvas.selection();
    // The fields being typed in are not drawn again under the cursor.
    const signature = `${state.index}:${chosen.map((element) => element.id).join()}`;
    if (panel.contains(document.activeElement) && panel.dataset.signature === signature) return;
    panel.dataset.signature = signature;
    if (chosen.length) return renderOptions(panel, chosen);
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
      <label class="ed-check"><input type="checkbox" ${isHidden(i) ? "checked" : ""} data-hide-box /> ${t("ed.hidden")}</label>
      ${scene ? `<button class="ed-wide" data-act="preview">${icon("play")} ${t("ed.preview")}</button>` : ""}`;
    panel.querySelector("[data-hide-box]").addEventListener("change", () => hide(i));
  }

  // ---------- format options of the selected elements ----------

  const FILLS = ["none", "paper", "panel", "blue-fill", "green-fill", "red-fill", "blue", "green", "red", "ink"];
  const STROKES = ["none", "ink", "ink-soft", "blue", "green", "red"];
  const TABLE_ACCENTS = ["blue", "green", "red", "ink"];
  const ENTERS = ["rise", "fade", "pop", "slide", "draw", "none"];
  const GEOMETRY = { line: ["x1", "y1", "x2", "y2"], box: ["x", "y", "w", "h"] };

  /** Side panel of the selected elements: the values shown are those of the first one. */
  function renderOptions(panel, chosen) {
    const [first] = chosen;
    const types = new Set(chosen.map((element) => element.type));
    const has = (...list) => list.some((type) => types.has(type));
    const only = (...list) => [...types].every((type) => list.includes(type));
    const line = only("line", "arrow");
    const title = chosen.length > 1 ? t("ed.multiple", { n: chosen.length }) : t(`ed.type.${first.type}`);
    const number = (name, value, attrs = "") => `<input type="number" data-prop="${name}" value="${value ?? ""}" ${attrs} />`;
    const swatches = (name, list, value) =>
      `<div class="ed-swatches">${list
        .map((token) => `<button class="ed-swatch${token === "none" ? " none" : ""}${(value ?? "none") === token ? " on" : ""}" data-set="${name}" data-value="${token}" title="${token === "none" ? t("ed.p.none") : token}" style="--swatch: ${token === "none" ? "transparent" : `var(--${token})`}"></button>`)
        .join("")}</div>`;
    const section = (heading, body, extra = "") => `<section class="ed-section ${extra}"><h4>${heading}</h4>${body}</section>`;
    const parts = [];
    if (chosen.length === 1) {
      const box = canvas.bounds(first);
      const keys = line ? GEOMETRY.line : GEOMETRY.box;
      const value = (key) => Math.round(first[key] ?? { x: box.x, y: box.y, w: box.w, h: box.h }[key] ?? 0);
      parts.push(section(t("ed.p.geometry"), `<div class="ed-grid4">${keys.map((key) => `<label><span>${key.toUpperCase()}</span>${number(key, value(key))}</label>`).join("")}</div>`));
    }
    if (first.type === "tex" && chosen.length === 1) {
      parts.push(section(t("ed.p.formula"), `<textarea class="ed-formula" data-prop="tex" rows="3" spellcheck="false">${escape(first.tex ?? "")}</textarea>
        <label class="ed-check"><input type="checkbox" data-flag="display" ${first.display !== false ? "checked" : ""} /> ${t("ed.p.display")}</label>`));
    }
    // Fills and lines take any colour: the theme, the colours used most, the recent ones.
    const used = presentationColors();
    const colors = (name, tokens, value) => palette({ tokens, value, attrs: (colour) => `data-set="${name}" data-value="${colour}"`, custom: name, used, title: (token) => (token === "none" ? t("ed.p.none") : token) });
    if (has("rect", "ellipse")) parts.push(section(t("ed.p.fill"), colors("fill", FILLS, first.fill)));
    if (has("rect", "ellipse", "line", "arrow")) {
      const dash = `<select data-prop="dash">${["solid", "dashed", "dotted"].map((d) => `<option value="${d}" ${(first.dash ?? "solid") === d ? "selected" : ""}>${t(`ed.p.dash.${d}`)}</option>`).join("")}</select>`;
      const rows = [
        line ? colors("stroke", STROKES.slice(1), first.stroke ?? "ink") : colors("stroke", STROKES, first.stroke ?? "none"),
        `<div class="ed-row"><label><span>${t("ed.p.width")}</span>${number("strokeWidth", first.strokeWidth ?? 3, 'min="0" max="40" step="0.5"')}</label><label><span>${t("ed.p.dash")}</span>${dash}</label></div>`,
        only("rect") ? `<div class="ed-row"><label><span>${t("ed.p.radius")}</span>${number("radius", first.radius ?? 0, 'min="0" max="400"')}</label></div>` : "",
      ];
      parts.push(section(t("ed.p.line"), rows.join("")));
    }
    if (only("table")) {
      parts.push(section(t("ed.p.table"), `<label class="ed-check"><input type="checkbox" data-flag="header" ${first.header !== false ? "checked" : ""} /> ${t("ed.p.header")}</label>
        <div class="ed-sub">${t("ed.p.accent")}</div>${swatches("accent", TABLE_ACCENTS, first.accent ?? "blue")}`));
    }
    if (only("image") && chosen.length === 1) {
      const fit = `<select data-prop="fit">${["contain", "cover"].map((f) => `<option value="${f}" ${(first.fit ?? "contain") === f ? "selected" : ""}>${t(`ed.p.fit.${f}`)}</option>`).join("")}</select>`;
      parts.push(section(t("ed.type.image"), `<div class="ed-row"><label><span>${t("ed.p.fit")}</span>${fit}</label></div>
        <div class="ed-row"><button class="ed-wide" data-act="crop">${t("ed.crop")}</button>${first.crop ? `<button class="ed-wide" data-act="cropReset">${t("ed.cropReset")}</button>` : ""}</div>
        <label class="ed-field"><span>${t("ed.p.alt")}</span><input type="text" data-prop="alt" value="${escape(first.alt ?? "")}" /></label>`));
    }
    const opacity = Math.round((first.opacity ?? 1) * 100);
    parts.push(section(t("ed.p.opacity"), `<div class="ed-row"><input type="range" min="0" max="100" data-prop="opacity" value="${opacity}" /><output>${opacity} %</output></div>`));
    const enter = `<select data-prop="enter"><option value="">${t("ed.enter.default")}</option>${ENTERS.map((e) => `<option value="${e}" ${first.enter === e ? "selected" : ""}>${t(`ed.enter.${e}`)}</option>`).join("")}</select>`;
    parts.push(
      section(
        t("ed.p.animation"),
        `<div class="ed-row"><label><span>${t("ed.p.step")}</span>${number("step", first.step ?? 1, 'min="1" max="50"')}</label><label><span>${t("ed.p.enter")}</span>${enter}</label></div>
         <div class="ed-row"><label><span>${t("ed.p.exit")}</span>${number("exit", first.exit ?? "", `min="2" max="50" placeholder="${t("ed.p.never")}"`)}</label></div>
         <button class="ed-wide" data-act="preview">${icon("play")} ${t("ed.preview")}</button>`,
      ),
    );
    panel.innerHTML = `
      <header><strong>${title}</strong><button class="ed-icon small" data-act="panel" title="${t("ed.panelClose")}">×</button></header>
      ${parts.join("")}`;
  }

  /** Value of a field of the panel, as it goes in the scene. */
  function fieldValue(input) {
    const name = input.dataset.prop;
    if (name === "opacity") return Number(input.value) >= 100 ? undefined : Number(input.value) / 100;
    if (input.type === "number") return input.value === "" ? undefined : Number(input.value);
    if (name === "dash") return input.value === "solid" ? undefined : input.value;
    if (name === "fit") return input.value === "contain" ? undefined : input.value;
    return input.value;
  }

  /** A position or a size: an element placed by the theme (title) gets its whole box. */
  function patchOf(input) {
    const name = input.dataset.prop;
    let value = fieldValue(input);
    if (name === "step") value = Math.max(1, Math.round(Number(input.value) || 1)) > 1 ? Math.round(Number(input.value)) : undefined;
    const [element] = canvas.selection();
    if (!GEOMETRY.box.includes(name) || canvas.selection().length !== 1 || ["line", "arrow"].includes(element.type)) return { [name]: value };
    const box = canvas.bounds(element);
    const patch = { x: element.x ?? Math.round(box.x), y: element.y ?? Math.round(box.y), w: element.w ?? Math.round(box.w) };
    if (element.h !== undefined || name === "h") patch.h = element.h ?? Math.round(box.h);
    patch[name] = value ?? patch[name];
    return patch;
  }

  const panelNode = root.querySelector(".ed-panel");
  // Sliders and the formula change as they move, the other fields when they are left.
  panelNode.addEventListener("input", (event) => {
    const input = event.target;
    if (!input.dataset.prop || !["range", "textarea"].includes(input.type)) return;
    if (input.type === "range") input.nextElementSibling.textContent = `${input.value} %`;
    canvas.update(patchOf(input), { merge: true });
  });
  panelNode.addEventListener("change", (event) => {
    const input = event.target;
    if (input.dataset.flag === "display") return canvas.update({ display: input.checked ? undefined : false });
    if (input.dataset.flag === "header") return canvas.update({ header: input.checked ? undefined : false });
    if (!input.dataset.prop || input.type === "range" || input.type === "textarea") return;
    canvas.update(patchOf(input));
  });
  panelNode.addEventListener("keydown", (event) => {
    // Enter applies a number at once, Esc gives the keyboard back to the slide.
    if (event.key === "Enter" && event.target.type === "number") event.target.dispatchEvent(new Event("change", { bubbles: true }));
    if (event.key === "Escape") event.target.blur();
    event.stopPropagation();
  });
  panelNode.addEventListener("click", (event) => {
    const swatch = event.target.closest("[data-set]");
    if (!swatch) return;
    rememberColor(swatch.dataset.value);
    canvas.update({ [swatch.dataset.set]: swatch.dataset.value });
  });

  // ---------- images: button, paste or drop ----------

  async function addImage(file) {
    if (!file?.type.startsWith("image/") || !canvas.editable(state.index)) return;
    document.body.classList.add("ed-saving");
    try {
      await canvas.insertImage(file);
    } catch (error) {
      showToast(t("ed.imageError", { error: error.message }));
    } finally {
      document.body.classList.remove("ed-saving");
    }
  }
  root.querySelector(".ed-file").addEventListener("change", (event) => {
    addImage(event.target.files[0]);
    event.target.value = "";
  });
  document.addEventListener("paste", (event) => {
    if (!state.active || canvas.writing() || event.target.closest?.("input, textarea, [contenteditable]")) return;
    const file = [...(event.clipboardData?.files ?? [])].find((item) => item.type.startsWith("image/"));
    if (file) event.preventDefault(), addImage(file);
  });
  addEventListener("dragover", (event) => state.active && event.dataTransfer?.types.includes("Files") && event.preventDefault());
  addEventListener("drop", (event) => {
    if (!state.active || !event.dataTransfer?.files.length) return;
    event.preventDefault();
    addImage([...event.dataTransfer.files].find((item) => item.type.startsWith("image/")));
  });

  /** Badge of the slides that carry edit-mode comments (`e` key). */
  function refreshComments() {
    frames.forEach((frame, i) => {
      const badge = frame.querySelector(".ed-comments");
      const n = comments(i);
      badge.hidden = !n;
      badge.innerHTML = `${icon("comment")}<b>${n}</b>`;
      badge.title = t("ed.comments", { n });
    });
  }

  /** Opens the comments of a slide (edit mode, `e` key). */
  function openComments(i) {
    goto(i, 0);
    if (!document.body.classList.contains("reviewing")) actions.edit();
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

  /** Coloured glow around thumbnails whose files have uncommitted Git changes. */
  function refreshGit() {
    frames.forEach((frame, i) => {
      const kind = gitStatus(i);
      const thumb = frame.querySelector(".ed-thumb");
      const base = names[i] || t("ed.slideTitle", { n: numbers[i] });
      if (kind) {
        frame.dataset.git = kind;
        thumb.title = `${base} · ${t(`git.${kind}`)}`;
      } else {
        delete frame.dataset.git;
        thumb.title = base;
      }
    });
  }

  fillFilm();
  refreshHidden();
  refreshComments();
  refreshGit();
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
    /**
     * Escape closes an open menu, and the slide operations have the keys of Google Slides.
     * Returns true when the key is consumed.
     */
    handleKey(event) {
      if (state.menu && event.key === "Escape") return openMenu(null), true;
      if (!state.active || event.target.closest?.("input, textarea, select, [contenteditable]")) return false;
      const ctrl = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      const i = state.index;
      // The pen and the comments have their own Ctrl+Z and keys.
      const busy = document.body.classList.contains("ed-mode-pen") || document.body.classList.contains("reviewing");
      if (busy) return false;
      if (ctrl && key === "z" && !event.shiftKey) return undo(), true;
      // After a click in the film strip, the keys act on slides, as in Google Slides.
      if (filmFocus) {
        if (ctrl && key === "c") return copySlide(i), true;
        if (ctrl && key === "x" && slides.length > 1) return run(() => ops.cut(i)), true;
        if (ctrl && key === "v") return pasteSlide(i + 1), true;
        if (ctrl && key === "d") return run(() => ops.duplicate(i)), true;
        if (ctrl && event.key === "ArrowUp" && i > 0) return run(() => ops.move(i, i - 1)), true;
        if (ctrl && event.key === "ArrowDown" && i < last()) return run(() => ops.move(i, i + 1)), true;
        if ((event.key === "Delete" || event.key === "Backspace") && slides.length > 1) return run(() => ops.remove(i)), true;
      } else if (canvas.handleKey(event)) {
        render();
        return true;
      }
      // Ctrl+A never selects the text of the page around the slides.
      if (ctrl && key === "a") return true;
      if (ctrl && key === "m") return run(() => ops.add(DEFAULT_LAYOUT, i + 1)), true;
      // A slide on the clipboard is pasted after the current one, wherever the focus is.
      if (ctrl && key === "v" && ops.canPaste()) return pasteSlide(i + 1), true;
      return false;
    },
    /** True while the slide at `index` is edited: deck.js shows it still. */
    editing: (index) => state.active && !previewing && canvas.editable(index),
    /** Pen, laser or comments active: their toolbar button is highlighted. */
    setMode(mode, on) {
      document.body.classList.toggle(`ed-mode-${mode}`, on);
      root.querySelector(`[data-mode="${mode}"]`)?.classList.toggle("on", on);
    },
    /** Git view: its button shows only when the presentation has a committed version. */
    setGitView(available, on) {
      root.querySelector('[data-act="gitView"]').hidden = !available;
      this.setMode("git", on);
    },
    /** Another panel took the right side (or left it): the layout follows. */
    /** The slides were read again from slides.json: the film strip follows. */
    refreshComments,
    refreshGit,
    rebuild() {
      fillFilm();
      refreshHidden();
      refreshComments();
      refreshGit();
      canvas.rebuild();
    },
    /** True while the user changes something, which an update from the disk must not interrupt. */
    busy: () => canvas.busy() || previewing || running > 0,
    release: canvas.release,
    /**
     * Files changed on disk and the slides were read again. `listed`: slides.json changed.
     * `edited`: slides whose own files changed, which flash. `all`: any slide may look different.
     */
    reload({ listed, edited, all }) {
      if (listed) this.rebuild();
      else entries.splice(0, entries.length, ...(currentManifest()?.entries ?? []));
      const stale = (all ? slides.map((_, i) => i) : edited).filter((i) => built.has(i) && !queue.includes(i));
      if (stale.length) queue.push(...stale), requestAnimationFrame(drain);
      if (state.active) for (const i of edited) flashFrame(frames[i].querySelector(".ed-thumb"), slides[i].failed);
    },
    relayout() {
      render();
      layout();
      requestAnimationFrame(() => canvas.relayout());
    },
  };
}

/** Miniature of a layout: its elements as boxes in a 16:9 frame. */
function layoutPreview(layout) {
  const boxes = LAYOUTS[layout]({ title: "", text: "", left: "", right: "", section: "" }).map((element) => {
    const { x, y, w, h } = element.role === "title" ? { x: 160, y: 70, w: 1600, h: 110 } : element;
    const pct = (value, total) => `${(value / total) * 100}%`;
    return `<i class="${element.role === "title" ? "title" : ""}" style="left:${pct(x, 1920)};top:${pct(y, 1080)};width:${pct(w, 1920)};height:${pct(h, 1080)}"></i>`;
  });
  return `<span class="ed-layout-box">${boxes.join("")}</span>`;
}

function hint(label, action) {
  const key = settings.shortcuts[action]?.[0];
  return key ? `${t(label)} (${keyLabel(key)})` : t(label);
}

/** True once when the URL carries `?edit`, which is then removed so that a reload keeps the user's choice. */
function openedFromHome() {
  try {
    const url = new URL(location.href);
    if (!url.searchParams.has("edit")) return false;
    url.searchParams.delete("edit");
    history.replaceState(history.state, "", url);
    return true;
  } catch {
    return false;
  }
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
