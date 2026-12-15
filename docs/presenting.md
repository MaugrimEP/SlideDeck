# Home page, presenting and export

[← Back to the README](../README.md)

## Home page

<img src="images/home.png" alt="Home page with four presentations, tags and the Upcoming view" width="100%">

Every presentation of `presentations/` and `examples/` with a live thumbnail. Search (`/`),
sort, grid or list, **stars**, **tags**, **archive**, **duplicate**, **delete** and **Edit
details…** for the title, description, date and venue of the talk. The **Upcoming** view lists
dated talks, closest first, and the **Bibliography** view manages the shared references.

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
| `i` | [editor](editor.md) | `Esc` | leave the current mode |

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
  interface and the backdrop around the slide.

## Bibliography (`b`)

The `b` window lists the shared `references.bib`.

- **Add** a work by pasting a DOI, an arXiv identifier (or their URLs) or BibTeX, several at
  once. The server fetches the BibTeX and names the key `lastname+year` (`kipf2017`).
- **Find and copy** `cite("key")`, to paste it in a slide, an edit-mode note or a message to
  your agent. Each entry shows the other presentations that cite it.

The *Bibliography* view of the home page manages the whole file, with the slides that cite each
work, the keys cited but missing from the file, BibTeX editing and renaming.
