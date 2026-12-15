# Working with an AI agent

[← Back to the README](../README.md)

SlideDeck is designed to be written with a coding agent (Claude Code, Codex…), which follows
[`AGENTS.md`](../AGENTS.md). Claude Code loads it automatically through `CLAUDE.md`.

1. **Ask for a slide**, for instance *"In my_talk, add a slide showing message passing on a
   small graph, in three steps."* The agent writes it in code, or as a scene that you can then
   retouch in the [editor](editor.md).
2. **The agent checks its work.** It captures every step in a headless browser and reads the
   contact sheet and the report (console errors, elements out of frame).
   ```bash
   .venv/bin/python tools/capture.py presentations/2026/my_talk [--slide N] [--frames 2]
   ```
3. **You give feedback on the slides.** Press `e`, circle and comment, then tell the agent
   *"read my feedback"*.
4. **You cite a work.** Copy `cite("key")` from the `b` window and write *"add
   cite("kipf2017") after the definition on slide 3"*, in the chat or in an edit-mode note.

## Edit mode: feedback for the agent (`e`)

<img src="images/feedback.png" alt="Edit mode: a circled table cell with a numbered comment in the side panel" width="100%">

Circle what is wrong, drop numbered notes, write a general note per slide. Feedback is saved to
`<presentation>/feedback.json` with the circled elements (tag, text, LaTeX, position), so that
the agent finds the code to change. `tools/review.py` turns it into a summary and one annotated
capture per step. In the editor, these comments show as badges on the film strip.

## Command-line tools

| Command | What it does |
| --- | --- |
| `python3 tools/serve.py [presentation] [--port N] [--open]` | Local server with live reload, home page, editor, notes, feedback and GIF export. |
| `slidedeck [--tray] [presentation]` | The same server from any folder (see [installation](install.md)). |
| `python3 tools/new.py <folder> --title "…" [--theme madrid] [--author "…"]` | New presentation from a template. |
| `.venv/bin/python tools/capture.py <presentation> [--slide N] [--frames 2]` | One image per step → `.inspection/storyboard.jpg` and `report.json`. |
| `.venv/bin/python tools/review.py <presentation> [--clear]` | Edit-mode feedback → `.inspection/review/review.md` and annotated captures. |
| `.venv/bin/python tools/gif.py <presentation> [--slide 3 5] [--combined]` | Animated GIFs (`--fps`, `--width`, `--hold`, `--once`). |
| `python3 tools/bib.py <presentation> [--add DOI arXiv file.bib…]` | Bibliography file used, cited keys (unknown ones flagged), additions. |
