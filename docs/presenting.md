# Home page, presenting and export

[← Back to the README](../README.md)

## Home page

<img src="images/home.png" alt="Home page with four presentations, tags and the Upcoming view" width="100%">

Every presentation of `presentations/` and `examples/` with a live thumbnail. Search (`/`),
sort, grid or list, **stars**, **tags**, **archive**, **duplicate**, **delete** and **Edit
details…** for the title, description, date and venue of the talk. The **Upcoming** view lists
dated talks, closest first, and the **Bibliography** view manages the shared references.

### Folders and tags

**Folders** say where a presentation lives (a course, a project), and **tags** cut across them
(a topic, a language, "to redo"). A presentation sits in one folder, of any depth, and has as
many tags as needed.

- The **Folders** section of the side bar holds the folder tree. Its **+** creates a folder at
  the top level, and the **⋯** of a folder creates a subfolder, renames it, moves it or deletes
  it. Deleting a folder moves its content into the parent folder, never deleting a file.
- Opening a folder shows its subfolders as tiles, then its presentations. **Unfiled** lists the
  presentations that have no folder.
- To move a presentation, drag its card onto a folder of the side bar, a folder tile or a part
  of the folder path in the title. A closed folder opens when the card hovers it. **Move to…**
  in the card's menu does the same from a searchable list, where typing a new name creates the
  folder (`Teaching/M1` for a subfolder). Folders are dragged the same way.
- To move several presentations at once, tick their box (top left of the thumbnail), or click
  cards with Shift held for a range. While some are selected, a click on a card adds or removes
  it. Drag one of them, or use **Move to…** in the bar at the bottom of the page. `Esc` clears
  the selection.
- Every move can be undone from the message that confirms it.
- Tags combine. Picking several keeps the presentations that have all of them, and the side bar
  only shows the tags of the current folder or view, with what each one would leave. Inside a
  folder, a search or a tag also looks into the subfolders, and each card then shows its folder.
- A new presentation created while a folder is open goes into that folder.

Folders are virtual and the files never move. The folder of a presentation is written in its
`meta.json` (`"folder": "Teaching/M1 Graphs"`), and `presentations/folders.json` keeps the
folders you created, empty ones included.

On the first visit, a welcome window presents SlideDeck and its editor, then offers a **guided
tour** of the home page that continues inside a presentation. The **?** button at the bottom
left (or the `?` key) opens it again. The moon switches the interface between light and dark,
and the gear (or `o`) opens the options.

## Keys

All of them can be changed in **Options → Shortcuts**.

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| `→` `Space` `PageDown` | next step | `s` | presenter view |
| `←` `PageUp` | previous step | `g` | overview |
| `Home` / `End` | first / last slide | `l` | laser pointer |
| `f` | fullscreen | `p` | pen (`Ctrl+Z` undo, `c` clear) |
| `o` | options | `e` | edit mode (feedback) |
| `h` | home page | `b` | bibliography |
| `i` | [editor](editor.md) | `d` | [last commit](#compare-with-the-last-commit-d) or current version |
| `t` | [history](#history-t) | `Esc` | leave the current mode |

## Presenter view (`s`)

<img src="images/presenter.png" alt="Presenter view: current slide, next step, notes, timer and clock" width="100%">

A second window for your own screen, with the current slide, the next step, **speaker notes**,
a timer (it starts at the first step forward), the clock and the progress. Both windows follow
each other in both directions, including the laser pointer and the pen, and it also works with
an exported HTML file. The splitters share the space between the panes, and the **Current**,
**Next** and **Notes** buttons show or hide each of them.

Notes are typed right there and saved to `<presentation>/notes.json`. They are keyed by slide
and occurrence (`planRecap#2`), so a note follows its slide when slides are inserted before it.

## Overview (`g`)

<img src="images/overview.png" alt="Grid of every slide in its final state" width="100%">

Every slide in its final state. Arrows then `Enter`, or a click, jump to a slide. The eye icon,
or `h` on the selected slide, hides it, and the arrows then skip it during the talk.

## Pen and laser pointer (`p`, `l`)

<img src="images/pen.png" alt="Pen strokes over a slide and the red laser dot" width="100%">

Made for remote teaching, with nothing on screen but your strokes.

- **left click** draws and the **wheel** sets the size
- a **long press** opens a colour wheel, and releasing on a colour picks it
- **right click** erases
- `Ctrl+Z` undoes and `c` clears the slide, while drawings are kept per slide

`l` turns the cursor into a glowing laser dot, mirrored on the projected window. Holding the
left button leaves a trail that fades out, to circle or underline something.

## Compare with the last commit (`d`)

`d`, or the commit button at the top right of the editor, shows the slide as it is in the last
Git commit, on the same step. An orange frame marks it, and `d`, `Esc` or a click on the label
goes back to the current version. The arrows and the overview still work, so the whole
presentation can be compared.

- It is **read-only and moves no file**. The server reads the commit from the Git objects, so
  your changes and those of an agent at work stay where they are. Using an editing tool goes
  back to the current version first.
- A slide is found by its file, even when it moved. A new slide says that it is not in the last
  commit, while a deleted slide is not shown.
- Only the presentation goes back in time. The engine (`deck/`) stays the current one.
- The button appears when the presentation is in a Git repository and was committed once.

## History (`t`)

`t`, or the tree button at the top right of the editor, opens a panel with every version of the
presentation. The large dots are your Git commits, and the small ones are the copies made between
them, named after the slides that changed. A click shows a version over the current slide, as the
Git view does, and **Current version** comes back to the files.

- A copy is made a few seconds after a save, from the editor, a text editor or an agent. Saves
  close to each other share one copy, and so do changes made by two agents at the same time.
- Copies are made while the server runs, for the presentations of `presentations/`. The ones
  older than a day are thinned to one per hour, with 300 at most.
- They are kept in `.cache/history/`, away from your files and your Git repository, which are
  only read. Files ignored by the presentation's `.gitignore`, notes and feedback are left out.
  Deleting that folder erases the copies, and a renamed presentation starts a new history.
- Nothing can be restored from the panel yet.

## Options and export (`o`)

<img src="images/options.png" alt="Options window, Export tab, all slides selected" width="100%">

- **Export** the slides you pick (click, Shift+click, or type `1-5, 8`).
  - **HTML** is one file that works offline, with the engine, GSAP, KaTeX, fonts, images and
    notes inlined.
  - **PDF** has one page per step or per slide, through the browser's *Save as PDF*, with text
    and formulas that stay vector.
  - **GIF** is rendered frame by frame by the local server, one per slide or a single one.
- **Shortcuts**, **Pen** and **Laser** settings.
- **Appearance**, with the interface language (English or French), the light or dark
  interface, the backdrop around the slide and an optional Git-status glow on modified slide
  thumbnails (on by default, green for additions, red for deletions and orange for updates).

## Bibliography (`b`)

The `b` window lists the shared `references.bib`.

- **Add** a work by pasting a DOI, an arXiv identifier (or their URLs) or BibTeX, several at
  once. The server fetches the BibTeX and names the key `lastname+year` (`kipf2017`).
- **Find and copy** `cite("key")`, to paste it in a slide, an edit-mode note or a message to
  your agent. Each entry shows the other presentations that cite it.

The *Bibliography* view of the home page manages the whole file, with the slides that cite each
work, the keys cited but missing from the file, BibTeX editing and renaming.
