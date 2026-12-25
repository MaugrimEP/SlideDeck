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
3. **You give feedback on the slides.** Press `e`, select text (`v`), circle (`p`) or frame (`r`), and
   comment, then tell the agent *"read my feedback"*.
4. **You cite a work.** Copy `cite("key")` from the `b` window and write *"add
   cite("kipf2017") after the definition on slide 3"*, in the chat or in an edit-mode note.

## Edit mode: feedback for the agent (`e`)

<img src="images/feedback.png" alt="Edit mode: a circled table cell with a numbered comment in the side panel" width="100%">

Circle what is wrong, drop numbered notes, write a general note per slide. Feedback is saved to
`<presentation>/feedback.json` with the circled elements (tag, text, LaTeX, position), so that
the agent finds the code to change. `tools/review.py` turns it into a summary and one annotated
capture per step. In the editor, these comments show as badges on the film strip.
Drag the left edge of the panel to widen or narrow it (the slide shrinks to make room), and
double-click that edge to restore the default width. The browser remembers the width.

### Sending feedback straight to an agent

Each annotation, and the general note of a slide, has a **Send** button. It starts an agent
on that one item, and the panel follows its work. A pill shows
whether it is working, done or failed, and opening it shows the conversation, where you can
reply or stop the agent. Several agents can run at once. Each one is told which items the
others are fixing, so that it re-reads files before editing them.

When an agent finishes, its item leaves the slide and sinks to **Done by an agent**. Replying
brings it back to the top. `tools/review.py` skips these items too. The **Agents** list at the
bottom of the panel shows every job of the presentation, from the running ones to the done ones.
Click a job to go to its slide and open its conversation, where you can keep replying after it is
done. The conversation shows in the list itself when its annotation is no longer on the slide.
**Dismiss** (or × in that list, or **Clear done** for all finished jobs) removes a job together
with the annotation or note it was sent for.

Under each item, pick the agent, its model and its effort, then **Send**. Each job keeps its
own choice, so two items can be fixed at the same time by different agents or models. The
panel remembers the last choice in the browser. Claude Code (`claude`) and Antigravity (`agy`)
are built in, and an agent whose program is not installed is not offered. Their
models are asked from the installed programs when the server starts, so a new model appears after
updating the program and restarting the server. No API key is needed. If Claude Code does not
answer, the panel offers `opus`, `sonnet`, `haiku` and `fable`.

`agent.json` at the root of the repository (ignored by Git) overrides this, key by key. For
instance, to start with agy, shorten Claude's model list and add an agent of your own:

```json
{
  "default": "agy",
  "agents": {
    "claude": { "models": ["opus", "sonnet"] },
    "mine": { "label": "My agent", "command": "my-agent --print {prompt}" }
  }
}
```

An agent has these keys. Only `command` is needed for a new one.

- `command` runs from the repository root and gets the prompt on its standard input, or in
  place of `{prompt}` if the command contains it.
- `resume` (`"--resume {session}"`) is added for a reply once the agent has printed a session
  id, which the stream-json output of Claude Code and agy both do. Without one, a reply
  restarts the command with the first request and the new message.
- `model` (`"--model {model}"`) and `effort` (`"--effort {effort}"`) are added with the value
  chosen in the panel, among `models` and `efforts`. Instead of
  `models`, `models_command` can print one `id<tab>name` line per model. A `models` list in
  `agent.json` replaces the one Claude Code or agy gives. "Default" adds nothing.
- `label` is the name shown in the panel, and `"agents": { "agy": null }` hides an agent.

The top-level `prompt` replaces the request sent to every agent. Its placeholders are
`{presentation}`, `{slide}`, `{name}`, `{step}`, `{kind}`, `{comment}`, `{where}`, `{targets}`
(circled elements) and `{others}` (items other agents are working on).

- With their default modes (`acceptEdits`, `accept-edits`), the agents may edit files but not
  run commands, and so cannot capture their slide. Add the permissions you trust to `command`
  (`--allowedTools` for Claude Code).
- The file is read on each send, so no restart is needed. Jobs are saved in
  `<presentation>/.inspection/agents/`. A job still running when the server stops is marked as stopped.

## Command-line tools

| Command | What it does |
| --- | --- |
| `python3 tools/serve.py [presentation] [--port N] [--open]` | Local server with live update, home page, editor, notes, feedback and GIF export. |
| `slidedeck [--tray] [presentation]` | The same server from any folder (see [installation](install.md)). |
| `python3 tools/new.py <folder> --title "…" [--theme madrid] [--author "…"]` | New presentation from a template. |
| `.venv/bin/python tools/capture.py <presentation> [--slide N] [--frames 2]` | One image per step → `.inspection/storyboard.jpg` and `report.json`. |
| `.venv/bin/python tools/review.py <presentation> [--clear]` | Edit-mode feedback → `.inspection/review/review.md` and annotated captures. |
| `.venv/bin/python tools/gif.py <presentation> [--slide 3 5] [--combined]` | Animated GIFs (`--fps`, `--width`, `--hold`, `--once`). |
| `python3 tools/bib.py <presentation> [--add DOI arXiv file.bib…]` | Bibliography file used, cited keys (unknown ones flagged), additions. |
