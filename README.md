<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
    <img src="docs/logo.svg" alt="SlideDeck" width="440">
  </picture>
</p>

<p align="center">
  <b>Animated scientific presentations in plain HTML, SVG and JavaScript.</b><br>
  No build step · step-by-step animations · LaTeX formulas · made to be written with an AI agent
</p>

<p align="center">
  <img src="docs/images/demo-topk.gif" alt="An animated slide: node scores are sorted and the top-k nodes are kept" width="800">
</p>

SlideDeck is a small toolkit for talks and courses where **ideas are built visually, step by
step**: graphs that contract, matrices that fill in, formulas that appear at the right moment.
Each slide is a JavaScript function that draws its content and describes its animation with
[GSAP](https://gsap.com), while formulas are rendered with [KaTeX](https://katex.org). As soon
as you save a file, the slide reloads on the same step in under a second.

It comes with everything around the slides: a home page for your presentations, a presenter
view with notes, a pen and a laser pointer for remote teaching, and HTML, PDF or GIF export.

## Contents

- [Highlights](#highlights)
- [Quick start](#quick-start)
- [Tour](#tour)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Writing slides](#writing-slides)
- [Working with an AI agent](#working-with-an-ai-agent)
- [Command-line tools](#command-line-tools)
- [Project layout](#project-layout)
- [Roadmap](#roadmap)

## Highlights

| | |
| --- | --- |
| 🎞️ **Step-by-step animation** | Every slide is a GSAP timeline in which `pause(tl)` marks where the speaker stops. Going back, direct links (`#/slide/step`) and captures are frame-exact. |
| 🗂️ **Home page** | All your presentations with live thumbnails, search, tags, stars, archive, talk date and venue, and an *Upcoming* view. |
| 🎤 **Presenter view** | A second window with the next step, editable speaker notes, a timer and the clock, synced with the projected window. |
| ✏️ **Pen & laser pointer** | Draw over the slides without any menu on screen (colour wheel on long press), or point with a red laser dot. |
| 📚 **Bibliography** | One `references.bib` shared by all your presentations, fed by pasting a DOI, an arXiv identifier or BibTeX. `cite("key")` gives [Kipf & Welling, 2017] and `references()` builds the final slide. |
| 📦 **Export** | A single offline `.html` file, a vector PDF (one page per step or per slide), or animated GIFs. |
| 🤖 **Agent-friendly** | An agent writes the slides, captures every step in a headless browser, checks its own work, and reads the feedback you draw on the slides. |
| 🌍 **English / French** | The interface is in English by default, French in one click. |
| 🌙 **Dark mode** | Home page, menus and windows in light or dark, or following the system. The slides keep their template. |

## Quick start

```bash
git clone <this repository> && cd SlideDeck
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m playwright install chromium   # captures and GIF export only

python3 tools/serve.py                            # → http://localhost:8000/
```

Open the printed address: the home page lists every presentation. Click **New presentation**
to start one from a template, or open the five-slide example in `examples/getting_started/`.

Twelve templates are available, each previewed live in the dialog: Paper (default), Madrid
(the Beamer theme from Overleaf), Metropolis, Swiss, Midnight, Aurora, Editorial, Neo-brutalist,
Blueprint, Chalkboard, Nord and Forest (research meetings, whose title page lists the agenda as
green buttons and whose red and green blocks hold what was done and what comes next). A template is a stylesheet in `deck/themes/` that restyles the
same building blocks (`title`, `cover`, `bullets`, `box` of `deck/components.js`, and the footer).

### Launch from anywhere (Linux)

`tools/slidedeck` starts the server with the `.venv` (no `source` needed) and opens the
browser. Install it once from the repository:

```bash
tools/slidedeck --install
```

This links the command into `~/.local/bin/slidedeck` and adds **SlideDeck** to the
applications menu. If `~/.local/bin` is not in your `PATH`, the command tells you the line to
add to `~/.bashrc` or `~/.zshrc`. Then, from any folder:

```bash
slidedeck                                  # home page, Ctrl+C stops the server
slidedeck presentations/2026/my_talk       # a presentation, path from the current folder
slidedeck --port 8001 --no-open            # other port, no browser
slidedeck --tray                           # no terminal, an icon in the top bar
```

The applications menu entry uses `--tray`: the server runs in the background, with no
terminal, and an icon in the top bar (system tray) offers **Open SlideDeck**, **Server log**
and **Stop the server**, in French or English after the system language. The log is written
to `~/.local/state/slidedeck/server.log`. The icon uses the system's GTK bindings, present on
Ubuntu desktops and otherwise installed with:

```bash
sudo apt install python3-gi gir1.2-ayatanaappindicator3-0.1
```

On GNOME, the *AppIndicator* extension shows the icon (enabled by default on Ubuntu). On XFCE,
the panel's *Status Tray* or *Indicator* plugin does.

Launching it again while the server runs just opens the page. The server **restarts by
itself** when its own code changes (an edit or a `git pull` in `tools/`), and the open slides
reload once it is back. New code that does not import (a syntax error) is reported in the
terminal and the running version stays up. The link points to the repository, so moving the
repository means running `--install` again.

> An internet connection is needed while presenting from the server: GSAP, KaTeX and the
> EB Garamond font come from a CDN. The HTML export embeds them and works offline.

## Tour

### Home page

<img src="docs/images/home.png" alt="Home page with three presentations, tags and the Upcoming view" width="100%">

Every presentation of `presentations/` and `examples/` with a live thumbnail. Search (`/`), sort, grid or list
view, **stars**, **tags**, **archive**, **duplicate**, **delete** (after confirmation) and **Edit details…** for the title,
description, date and venue of the talk. The **Upcoming** view lists dated talks, closest first.

On the first visit, a welcome window explains what SlideDeck is, how to use it and what it
can do, then offers a **guided tour** of the home page that continues inside a presentation.
The **?** button at the bottom left (or the `?` key) opens it again at any time.
The gear next to it (or `o`) opens the options (language, shortcuts, pen) without entering a
presentation.

### Slides

<img src="docs/images/demo-src.gif" alt="A slide explaining the SRC pooling framework, step by step" width="100%">

The visual style is the one of a paper figure: paper background, navy ink, EB Garamond, three
category colours (blue, green, red) with translucent fills. Objects keep their identity: nodes
move and merge rather than disappear and reappear. The example in
`examples/getting_started` has slides built this way.

### Editing interface (`i`)

A presentation opens in **focus mode**, with the slide alone. Press `i`, or the **Edit** button
that appears when the pointer nears the top left corner, to bring the interface around it, in
the spirit of Google Slides:

- a **menu bar** (File, Edit, View, Slide, Tools) and a **toolbar** with undo, the selection
  tool, text box, rectangle, ellipse, line, arrow, image and formula, then the formatting of
  the selected text. The overview, pen, laser, comments and bibliography keep their keys and
  stay in the View and Tools menus.
- a **vertical film strip** of the slides on the left, which uses the width of a 16:9 screen,
  where a click opens a slide and the eye icon skips it when presenting.
- a **step bar** under the slide, to jump to any step.
- an optional **slide panel** on the right, with its file, function and number of steps.

**Slides are added, duplicated, copied, pasted, deleted and moved** from the Slide menu, a
right click on a thumbnail or the keys of Google Slides. After a click in the film strip,
`Ctrl+C` / `Ctrl+X` / `Ctrl+V` copy, cut and paste the slide after the selected one, `Ctrl+D`
duplicates it, `Del` deletes it and `Ctrl+↑` / `Ctrl+↓` move it, while `Ctrl+M` adds a slide.
Slides are also dragged in the film strip to change their order. A new slide is a
scene (`pages/slide-N.json`) with the layout you pick: title and text, two columns, title only,
section header or blank. Each change rewrites `slides.json` and the page follows without
reloading, while the presenter window reloads on the same slide. `Ctrl+Z` undoes the changes
one after the other, even after a reload of the page. An older
presentation that lists its slides in `index.html` is converted from the Slide menu first.

**Elements of a visual slide are edited directly.** Click to select (Shift+click or a marquee
for several), drag to move with magnetic guides (frame, centre, 80 px margins and the other
elements), pull the handles to resize (Shift keeps the proportions, or a line at 45°), and
draw rectangles, ellipses, lines and arrows with the toolbar. Arrows nudge the selection (Shift
for 10 px), `Del` deletes it, `Ctrl+C` / `Ctrl+V` / `Ctrl+D` copy, paste and duplicate it, and
`Ctrl+↑` / `Ctrl+↓` change the stacking order (with Shift, to the front or the back), also from
a right click. While a slide is edited it is shown complete, the elements of other steps faded,
and a new shape appears at the current step. Each change is saved to its `.json` file at once,
and `Ctrl+Z` undoes it.

**Slides written in code get a layer.** The same tools draw shapes, texts, formulas and images
over a slide in code, in a layer saved next to it (`pages/<name>-overlay-N.json`, named by the
`overlay` field of its entry in `slides.json`). The code itself is not touched, and the
elements of the layer appear within its steps, without changing their timing. A duplicated or
pasted slide gets its own copy of the layer.

**Comments** of the edit mode (`e`) show as a badge on the thumbnails of the film strip, and a
click on the badge opens them on that slide.

**Text is written in place.** The Text tool adds a text box (a click, or a drag for its width),
and a double-click or `Enter` writes in a text, a list or the label of a shape. Formulas are
typed as `$…$` and drawn when the writing ends (`Esc` or a click elsewhere), and a pasted text
keeps no formatting. The formatting bar sets the font (text or heading font of the theme), the
size, bold, italic, underline, a colour of the theme, the alignment, and turns a text box into
a bulleted list (one item per line) or back (`Ctrl+Shift+8`). While writing, bold,
italic, underline, the colour, the size and the font apply to the selected words (`<b>`, `<i>`,
`<u>`, a `c-blue` class, a `fs` span with its size, a `f-display` class), and to the whole text
when every word is selected or none is. A selected element takes them whole.

Colours come from a palette, as in Google Slides, for the text and for the fills and lines of
the side panel. It shows the colours of the theme, the custom colours used most in the
presentation and the last ones chosen, and its **+** opens the system picker for any other
colour, written `#rrggbb` in the scene.

**Format options** (side panel, or a right click on an element) show the selected elements:
position and size, fill, outline (colour, thickness, dashes, corner radius), opacity, and their
animation (the step where they appear, the entrance effect, the step where they leave). The
Preview button plays the slide as it will be presented. The toolbar also adds a formula, whose
LaTeX source is typed in the panel and drawn as you type, and an image, which can also be
pasted or dropped on the page and is saved in the presentation's `assets/`.

**Tables** come from the table button, whose grid picks the number of columns and rows as the
pointer moves over it. A table takes the colours of the theme, with a header row (which the
side panel turns off) and lightly banded rows. Once it is selected, a click picks a cell, a
drag or Shift+click a range of cells, and a double-click or a letter writes in one (`Tab` goes
to the next cell, and a new row after the last one). The borders between columns and between
rows are dragged to resize them, and the frame moves the table. A right click inserts or
deletes rows and columns, and evens out the widths of the chosen columns or the heights of the
chosen rows.
The alignment buttons align the chosen cells (or the cell being written in) on their own, and
the whole table when no cell is chosen.

**Images** are cropped like in Google Slides. A double-click (or the right-click menu) shows the
whole image faded around a frame whose dark handles cut it, a drag inside slides the image
under the frame, and Enter, Esc or a click outside ends it. "Show the whole image" removes the
crop.

**Groups** (`Ctrl+Alt+G`, or the right-click menu) tie elements together, so that a click
selects and moves them as one. A second click picks one element of the group, and
`Ctrl+Alt+Shift+G` undoes the group.

Over a text the pointer becomes a text cursor, and a click writes in it right where it falls
(a drag from the text still moves it, as does its edge, and Esc after a click leaves the box
selected to format it whole). A text box aligned left is only as wide as its text (up to its width, where it wraps), so that
a click beside the words does not select it.

**Present** goes back to the slide alone, in fullscreen. The interface never shows in the
presenter view, the thumbnails or an export. It is the shell of the upcoming visual editor.

### Presenter view (`s`)

<img src="docs/images/presenter.png" alt="Presenter view: current slide, next step, notes, timer and clock" width="100%">

Opens a second window for your own screen: current slide, next step, **speaker notes**, timer
(starts at the first step forward), clock and progress. Both windows follow each other in both
directions, including the laser pointer and pen strokes, and it also works with an exported
HTML file. Drag the splitters to share the space between the current slide, the next step and
the notes. Pulled to an edge, a splitter folds the pane on that side, and a
double click restores the default sizes. The **Current**, **Next** and **Notes** buttons in the
bottom bar show or hide each pane, the others then take the free space.

Notes are typed right there, one per slide, and saved to `<presentation>/notes.json`. They are
keyed by slide function and occurrence (`planRecap#2`), so a note follows its slide when you
insert slides before it.

### Overview (`g`)

<img src="docs/images/overview.png" alt="Grid of every slide in its final state" width="100%">

Every slide in its final state. Arrows then `Enter`, or a click, jump to a slide, and the
presenter window follows.

The eye icon on a thumbnail (shown on hover), or `h` on the selected one, hides a slide: it is
dimmed in the grid and the arrows skip it, in the presenter view too, while a click in the
overview still opens it. Hidden slides are saved to `notes.json` (`hidden`, same keys as the
notes) and travel with an HTML export.

### Pen and laser pointer (`p`, `l`)

<img src="docs/images/pen.png" alt="Pen strokes over a slide and the red laser dot" width="100%">

Made for remote teaching, with nothing on screen but your strokes:

- **left click** draws and the **wheel** sets the size
- a **long press** opens a colour wheel, and releasing on a colour picks it
- **right click** erases (wheel while right-clicking: eraser size)
- `Ctrl+Z` undoes and `c` clears the slide, while drawings are kept per slide
- with the presenter view open, strokes drawn in either window appear in the other one

`l` turns the cursor into a glowing laser dot, mirrored on the projected window when the
presenter view is open. Hold the left button to leave a glowing trail, to circle or underline
something, which fades out a moment after you let go. Its colour, the trail width and how long
it lasts are set in the **Laser** tab of the options (`o`).

### Options and export (`o`)

<img src="docs/images/options.png" alt="Options window, Export tab, all slides selected" width="100%">

A floating window that groups:

- **Export**, for the slides you pick (click, shift-click, or type `1-5, 8`):
  - **HTML**: one file that works offline (slides, engine, GSAP, KaTeX, fonts, images and notes
    inlined, about 1.5 MB), built in the browser.
  - **PDF**: one page per step or per slide, through the browser's *Save as PDF*, with text and
    formulas that stay vector and selectable.
  - **GIF**: rendered frame by frame by the local server, one GIF per slide (zipped) or a single
    one, with looping slides exported as one seamless cycle.
- **Shortcuts**: rebind every key.
- **Pen**: wheel colours and default sizes.
- **Appearance**: interface language (English / French), light or dark interface (or the
  system's setting, also switched by the moon button of the home page), and the backdrop around
  the slide.

### Edit mode: feedback for the agent (`e`)

<img src="docs/images/edit.png" alt="Edit mode: a circled table cell with a numbered comment in the side panel" width="100%">

Circle what is wrong, drop numbered notes, write a general note per slide. Feedback is saved to
`<presentation>/feedback.json` with the circled elements (tag, text, LaTeX, position), so an
agent can find the code to change. See [Working with an AI agent](#working-with-an-ai-agent).

### Bibliography (`b`)

Every presentation reads the nearest `references.bib` above its folder, usually
`presentations/references.bib`, which all your talks share. The `b` window lists it:

- **Add**: paste a DOI, an arXiv identifier (or their URLs) or BibTeX, several at once. The
  server fetches the BibTeX, names the key `lastname+year` (`kipf2017`) and skips a work that is
  already there.
- **Find and copy**: search by author, title or key, filter on the works cited in this
  presentation, and copy `cite("key")` to paste it in an Edit-mode note or a message to the
  agent, which adds it to the slide. Each entry shows the other presentations that cite it.

On the **home page**, the *Bibliography* view manages the whole file: every reference with the
presentations and slide numbers citing it (a click opens the slide), filters *Cited*, *Not cited*
and *Missing* (keys cited in a slide but absent from the file), addition, BibTeX editing and
deletion. Renaming a cited key can update the `cite()` calls in the slides at the same time.

The file stays plain BibTeX, so you can edit it by hand (the slides reload) or reuse it in LaTeX.
In an exported HTML file the window is read-only and only carries the cited works.

## Keyboard shortcuts

All of them can be changed in **Options → Shortcuts**.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| `→` `Space` `PageDown` | next step | `s` | presenter view |
| `←` `PageUp` | previous step | `g` | overview |
| `Home` / `End` | first / last slide | `l` | laser pointer |
| `f` | fullscreen | `p` | pen (`Ctrl+Z` undo, `c` clear) |
| `o` | options | `e` | edit mode |
| `h` | home page | `b` | bibliography |
| `i` | editing interface (show or hide) | `Esc` | leave the current mode |

## Writing slides

A presentation is a folder in which `slides.json` gives the order of the slides and the
footer, while each slide lives in `pages/`. A slide builds its content **in its final state**,
then describes how it appears:

```js
import { gsap } from "gsap";
import { pause } from "deck/deck.js";
import { div, title } from "deck/components.js";

export default function cover(root) {            // root: an empty 1920×1080 stage
  const heading = title(root, "Pooling on graphs", 430);
  const rule = div(root, "abs", { x: 760, y: 540, w: 400, h: 3, style: { background: "var(--blue)" } });

  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(heading, { opacity: 0, y: 24, duration: 0.9 });
  pause(tl);                                      // the speaker stops here
  tl.from(rule, { scaleX: 0, duration: 0.8, ease: "power3.inOut" });
  pause(tl);
  return tl;
}
```

The state depends only on the timeline's time, which is why going back, direct links and
captures are exact. Shared building blocks (SVG, labels, KaTeX, arrows) are in
[`deck/components.js`](deck/components.js), and colours come from the theme
([`deck/theme.css`](deck/theme.css)). The full rules (structure, design, motion) are in
[`AGENTS.md`](AGENTS.md).

**The order of the slides** lives in `slides.json`, next to `index.html`, which only calls
`startDeck()`. An entry is a path, or an object for a named export, a factory or a footer context:

```json
{
  "footer": ["Ada Lovelace", "My talk", "17/12/2026"],
  "slides": [
    "pages/cover.js",
    { "src": "pages/plan.js", "export": "recap", "args": [1] },
    { "src": "pages/mpnn.js", "context": { "src": "helpers.js", "export": "where", "args": [1] } },
    "pages/objective.json"
  ]
}
```

Presentations made before this file existed list their slides in `index.html`, which still
works. `python3 tools/migrate.py <presentation>` moves that list to `slides.json`.

**Slides described as data.** A slide can also be a `pages/*.json` file, a list of elements
(text, bullets, rectangles, ellipses, lines, arrows, formulas, images) in stage pixels, each
appearing at a step with an entrance effect. This is the format of the upcoming visual editor,
and an agent can write it too. See [`deck/scene.js`](deck/scene.js) for every property:

```json
{
  "elements": [
    { "id": "t1", "type": "text", "role": "title", "html": "Objective" },
    { "id": "x1", "type": "text", "x": 160, "y": 240, "w": 1600, "h": 120, "size": 40,
      "html": "A <b>bold</b> word and a formula $e^{i\\pi} + 1 = 0$" },
    { "id": "r1", "type": "rect", "x": 160, "y": 420, "w": 480, "h": 280, "radius": 18,
      "fill": "blue-fill", "stroke": "blue", "html": "A box", "step": 2, "enter": "pop" },
    { "id": "a1", "type": "arrow", "x1": 680, "y1": 560, "x2": 940, "y2": 560, "step": 2 }
  ]
}
```

**Citations** use the author-year style. `cite()` and `citet()` return HTML to put in any text,
`footcite()` writes the source of a slide above the footer, and `references()` builds the
references slide in the look of the presentation's theme:

```js
import { cite, citet, footcite, references } from "deck/components.js";

label(root, `Message passing ${cite("kipf2017")}`, 960, 900, 28);   // [Kipf & Welling, 2017]
bullets(root, [`${citet("grattarola2024")} compare pooling methods`]); // Grattarola et al. (2024)
cite("kipf2017", "grattarola2024", { page: "p. 3" });                // several works, a page
footcite(root, "grattarola2024");  // Grattarola et al. (2024). Understanding pooling… IEEE Transactions…

export default function bibliography(root) {      // last slide: every work cited in pages/*.js
  const { heading, items } = references(root);    // shrinks to fit, { start, count } to split
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(heading, { opacity: 0, y: -16, duration: 0.7 });
  tl.from(items, { opacity: 0, y: 16, duration: 0.6, stagger: 0.05 }, "<0.2");
  return tl;
}
```

An unknown key shows as a red **[?key]** and is reported by `tools/capture.py`. Call `cite()`
inside the slide function (the bibliography is loaded when the deck starts) and write the key in
full, so that `references()` and the home page find it.

## Working with an AI agent

SlideDeck is designed to be authored with a coding agent (Claude Code, Codex…), which follows
[`AGENTS.md`](AGENTS.md). Claude Code loads it automatically through `CLAUDE.md`.

1. **Ask for a slide**: *"In my_talk, add a slide showing message passing on a small graph,
   in three steps."*
2. **The agent checks its work**: it captures every step in a headless browser and reads the
   contact sheet and the report (console errors, elements out of frame).
   ```bash
   .venv/bin/python tools/capture.py presentations/2026/my_talk
   ```
3. **You give feedback on the slides**: press `e`, circle and comment, then tell the agent
   *"read my feedback"*. It runs `tools/review.py`, which produces a summary and one annotated
   capture per step.
4. **You cite a work**: copy `cite("key")` from the `b` window and write *"add cite("kipf2017")
   after the definition on slide 3"*, in the chat or in an Edit-mode note.

## Command-line tools

| Command | What it does |
| --- | --- |
| `python3 tools/serve.py [presentation]` | Local server with live reload, home page, notes, feedback and GIF export. |
| `slidedeck [--tray] [presentation] [--port N] [--no-open]` | The same server from any folder, browser opened, `--tray` for a top bar icon instead of a terminal (`tools/slidedeck --install` once, see [Launch from anywhere](#launch-from-anywhere-linux)). |
| `python3 tools/new.py presentations/2026/my_talk --title "My talk" [--theme madrid] [--author "…"]` | New presentation from a template (also available from the home page). |
| `.venv/bin/python tools/capture.py <presentation> [--slide N] [--frames 2]` | One image per step → `.inspection/storyboard.jpg` and `report.json`. |
| `.venv/bin/python tools/review.py <presentation> [--clear]` | Edit-mode feedback → `.inspection/review/review.md` and annotated captures. |
| `.venv/bin/python tools/gif.py <presentation> [--slide 3 5] [--combined]` | Animated GIFs (`--fps`, `--width`, `--hold`, `--once`). |
| `python3 tools/bib.py <presentation> [--add DOI arXiv file.bib…]` | Shared bibliography: file used, cited keys (unknown ones flagged), additions. |
| `python3 tools/migrate.py <presentation…> [--check]` | Moves the slide list of an older `index.html` to `slides.json`. |

## Project layout

```text
deck/            the shared engine
                 deck.js (navigation), components.js, theme.css, themes/*.css (templates)
                 manifest.js (slides.json), scene.js (slides described as data),
                 editor.* (editing interface, i key), editor-slides.js (slide operations),
                 editor-canvas.js (selecting, moving, resizing and drawing elements)
                 options.*, pen.js, laser.js, presenter.js + notes.js, overview.js,
                 export.js (HTML), print.js (PDF), review.* (edit mode), home.*, i18n.js,
                 bib.js + bibliography.js (citations and the b window)
tools/           serve.py · slidedeck (launcher) · tray.py (top bar icon) · library.py · capture.py · review.py · gif.py
                 new.py · bib.py · migrate.py
templates/       starting point for new presentations
presentations/   <year>/<name>/ index.html · slides.json · pages/*.js|json · assets/ · meta.json · notes.json
                 references.bib (bibliography shared by every presentation)
                 (ignored by Git, so you can keep it in a repository of its own)
examples/        <name>/ a bundled example, shown on the home page like your presentations
docs/            logo and README images
```

## Roadmap

- **MCQ / quiz slides**: a specific slide for multiple-choice questions.
- **Shared component library**: promote the building blocks written for courses (comparison
  panels, assignment matrix, SEL → RED → CON stepper…) to `deck/components.js`, with a gallery.

## Credits

Built on [GSAP](https://gsap.com), [KaTeX](https://katex.org),
[EB Garamond](https://fonts.google.com/specimen/EB+Garamond) and
[Playwright](https://playwright.dev) (captures and GIF export).
