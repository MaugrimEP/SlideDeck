# The visual editor

[← Back to the README](../README.md)

<img src="images/editor.png" alt="The editor: film strip on the left, toolbar above, a selected ellipse and its format panel on the right" width="100%">

A presentation opened from the home page shows the editor around the slide, in the spirit of
Google Slides. Opened directly by its address, it starts in **focus mode**, with the slide alone.
Press `i`, or the **Edit** button that appears when the pointer nears the top left corner, to
switch between the two. **Present** goes back to the slide alone, in fullscreen. The editor
never shows in the presenter view, the thumbnails or an export.

- The **menu bar** (File, Edit, View, Slide, Tools) and the **toolbar** with undo, selection,
  text, rectangle, ellipse, line, arrow, image, formula and table, then the text formatting.
- The **film strip** of the slides on the left. A click opens a slide, a drag moves it, and the
  eye icon skips it when presenting. A badge shows the comments of the edit mode (`e`). The
  current slide is highlighted across the full width of the strip, and when it is scrolled out of
  view a round arrow button at the top or bottom points to it and scrolls back to it on click.
  When **Uncommitted Git changes** is enabled in **Options → Appearance**, slides inside a Git
  repository glow green for additions only, red for deletions only and orange for updates.
  Their slide number takes the same colour.
- The **commit button** at the top right shows the slides as they are in the last commit, to
  [compare them](presenting.md#compare-with-the-last-commit-d) with the current version.
- The **tree button** next to it opens the [history](presenting.md#history-t) of the versions.
- The **step bar** under the slide, to jump to any step.
- The **format panel** on the right, for the selected elements.

Every change is saved at once, to `slides.json` or to the slide's `.json` file, and `Ctrl+Z`
undoes the changes one after the other, even after a reload of the page.

## Two kinds of slides

- A **scene** (`pages/*.json`) is a list of elements that the editor changes freely. Every
  slide created in the editor is one.
- A **slide in code** (`pages/*.js`) is never rewritten by the editor. The same tools draw
  shapes, texts, formulas and images over it, in a **layer** saved next to it
  (`pages/<name>-overlay-N.json`, named by the `overlay` field of its entry in `slides.json`).
  The elements of the layer appear within the steps of the code without changing their timing.
  A drag that starts on the text drawn by the code selects that text, to copy it with Ctrl+C.

## Slides

Slides are added, duplicated, copied, pasted, deleted and moved from the Slide menu, a right
click on a thumbnail or the keyboard. A new slide gets the layout you pick (title and text, two
columns, title only, section header or blank). The page follows without reloading, while the
presenter window reloads on the same slide.

## Changes made outside the editor

When an agent or a text editor saves a file of the presentation, the slides are updated in
place, on the same slide and step, and the interface does not move. A **green ring** flashes
around the slide when it changed, and around the thumbnail of each edited slide. The ring is
**red** when the slide fails, with the error shown in its place.

The update waits until you finish writing or moving an element. If the file you are changing is
the one that was saved outside, its new content replaces your unsaved change.

The page still reloads when `index.html`, the footer of `slides.json`, an image already shown or
the code of the tool (`deck/`) changes.

## Elements

- **Select** with a click, Shift+click or a marquee, and **move** with magnetic guides (frame,
  centre, 80 px margins and the other elements). The handles **resize**, with Shift to keep the
  proportions or draw a line at 45°.
- While a slide is edited it is shown complete, the elements of other steps faded, and a new
  element appears at the current step.
- **Groups** (`Ctrl+Alt+G`) tie elements together. A click selects the group and a second click
  one of its elements.

## Text and formulas

The Text tool adds a text box (a click, or a drag for its width). A click in a text writes right
where it falls, and a double-click or `Enter` writes in a list or in the label of a shape.
Formulas are typed between `$…$` and drawn when the writing ends. The formatting bar sets the
font of the theme, the size, bold, italic, underline, the colour and the alignment, and turns a
text into a bulleted list. These apply to the selected words, or to the whole text when no word
is selected.

Colours come from a palette with the colours of the theme, the colours used most in the
presentation and the recent ones. Its **+** opens the system picker for any other colour.

## Format panel

The panel (or a right click, *Format options*) shows the position and size, the fill, the
outline (colour, thickness, dashes, corner radius), the opacity and the **animation** of the
selected elements, which is the step where they appear, their entrance effect and the step
where they leave. **Preview** plays the slide as it will be presented.

## Images, formulas and tables

- An **image** comes from the toolbar, a paste or a drop on the page, and is saved in the
  presentation's `assets/`. A double-click **crops** it, with dark handles that cut the image
  and a drag that slides it under the frame.
- A **formula** element has its LaTeX source typed in the panel, drawn as you type.
- A **table** comes with the size picked in the grid of its button, in the colours of the theme.
  A click picks a cell, a drag a range, and a double-click or a letter writes in it (`Tab` goes to
  the next cell). The borders are dragged to resize rows and columns, and a right click inserts
  or deletes them.

## Keys

| Key | Action |
| --- | --- |
| `i` | show or hide the editor |
| `Ctrl+Z` | undo |
| `Ctrl+M` | new slide |
| `Ctrl+C` / `Ctrl+X` / `Ctrl+V` / `Ctrl+D` | copy, cut, paste, duplicate (the slide after a click in the film strip, the elements otherwise) |
| `Del` | delete the selected slide or elements |
| `Ctrl+↑` / `Ctrl+↓` | move the slide, or bring the elements forward or back (with Shift, to the front or the back) |
| arrows | nudge the selection (Shift for 10 px) |
| `Enter` / `Esc` | write in the selected text / stop writing |
| `Ctrl+Shift+8` | bulleted list |
| `Ctrl+Alt+G` / `Ctrl+Alt+Shift+G` | group / ungroup |
