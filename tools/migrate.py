"""Moves the order of the slides from index.html to slides.json.

Before, index.html imported every slide and listed them in `startDeck([...])`. Now the
order lives in `slides.json` (see deck/manifest.js), which the visual editor can rewrite,
and index.html only calls `startDeck()`.

    python3 tools/migrate.py presentations/2026/my_talk          # writes both files
    python3 tools/migrate.py presentations/2026/my_talk --check  # prints, writes nothing

Understood in the list: a slide (`cover`), a factory call with literal arguments
(`refs(0, 7)`), `section(slide, where(1))` or `section(slide, "html")`, and
`...[a, b].map((slide) => section(slide, where(1)))`. Anything else stops the migration
with a message, and index.html is left untouched.
"""

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = "slides.json"
IMPORT = re.compile(
    r"""^[ \t]*import\s+([\w$\s{},]+?)\s+from\s+["'](\.[^"']+)["'];?[ \t]*\n""", re.M
)
IDENT = r"[A-Za-z_$][\w$]*"
OPEN = {"(": ")", "[": "]", "{": "}"}


class MigrationError(Exception):
    pass


def strip_comments(code: str) -> str:
    """Removes // and /* */ comments, strings left intact."""
    out, i, quote = [], 0, ""
    while i < len(code):
        c = code[i]
        if quote:
            out.append(c)
            if c == "\\":
                out.append(code[i + 1 : i + 2])
                i += 1
            elif c == quote:
                quote = ""
        elif c in "\"'`":
            quote = c
            out.append(c)
        elif code.startswith("//", i):
            i = code.find("\n", i)
            i = len(code) if i < 0 else i
            continue
        elif code.startswith("/*", i):
            i = code.find("*/", i) + 2
            continue
        else:
            out.append(c)
        i += 1
    return "".join(out)


def closing(code: str, start: int) -> int:
    """Index of the bracket that closes the one at `start`."""
    depth, quote, i = 0, "", start
    while i < len(code):
        c = code[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = ""
        elif c in "\"'`":
            quote = c
        elif c in OPEN:
            depth += 1
        elif c in OPEN.values():
            depth -= 1
            if depth == 0:
                return i
        i += 1
    raise MigrationError("unbalanced brackets")


def split_top(code: str) -> list[str]:
    """Items of a comma-separated list, nested brackets and strings respected."""
    items, depth, quote, current = [], 0, "", []
    i = 0
    while i < len(code):
        c = code[i]
        if quote:
            if c == "\\":
                current.append(c)
                i += 1
                c = code[i]
            elif c == quote:
                quote = ""
        elif c in "\"'`":
            quote = c
        elif c in OPEN:
            depth += 1
        elif c in OPEN.values():
            depth -= 1
        elif c == "," and depth == 0:
            items.append("".join(current).strip())
            current = []
            i += 1
            continue
        current.append(c)
        i += 1
    if "".join(current).strip():
        items.append("".join(current).strip())
    return items


def literal(code: str) -> Any:
    """A JavaScript literal (number, string, boolean, null, array) as a Python value."""
    code = code.strip()
    if code.startswith("'") and code.endswith("'"):
        code = json.dumps(code[1:-1].replace("\\'", "'"))
    elif code.startswith("`") and code.endswith("`") and "${" not in code:
        code = json.dumps(code[1:-1])
    elif code.startswith("["):
        return [literal(item) for item in split_top(code[1:-1])]
    try:
        return json.loads(code)
    except ValueError:
        raise MigrationError(f"not a literal: {code}") from None


def parse_imports(script: str) -> dict[str, dict[str, str]]:
    """Local name → {src, export} for every relative import."""
    names: dict[str, dict[str, str]] = {}
    for spec, path in IMPORT.findall(script):
        src = path.removeprefix("./")
        default, _, named = spec.partition("{")
        if default.strip(" ,"):
            names[default.strip(" ,")] = {"src": src, "export": "default"}
        for part in named.rstrip("} \n").split(","):
            original, _, alias = part.strip().partition(" as ")
            if original.strip():
                names[(alias or original).strip()] = {"src": src, "export": original.strip()}
    return names


def reference(code: str, names: dict[str, dict[str, str]]) -> dict[str, Any]:
    """`name` or `name(args)` → {src, export[, args]}."""
    match = re.fullmatch(rf"({IDENT})\s*(?:\((.*)\))?", code.strip(), re.S)
    if not match or match.group(1) not in names:
        raise MigrationError(f"not an imported slide or function: {code.strip()}")
    entry: dict[str, Any] = dict(names[match.group(1)])
    if match.group(2) is not None:
        entry["args"] = [literal(arg) for arg in split_top(match.group(2))]
    return entry


def context(code: str, names: dict[str, dict[str, str]]) -> Any:
    code = code.strip()
    if code[:1] in "\"'`":
        return literal(code)
    return reference(code, names)


def entries_of(code: str, names: dict[str, dict[str, str]]) -> list[dict[str, Any]]:
    """Manifest entries of the items of the slide array."""
    out: list[dict[str, Any]] = []
    for item in split_top(code):
        spread = re.fullmatch(
            rf"\.\.\.\s*\[(.*)\]\s*\.map\(\s*\(?\s*({IDENT})\s*\)?\s*=>\s*section\(\s*\2\s*,(.*)\)\s*\)",
            item,
            re.S,
        )
        wrapped = re.fullmatch(r"section\((.*)\)", item, re.S)
        if spread:
            ctx = context(spread.group(3), names)
            out += [{**entry, "context": ctx} for entry in entries_of(spread.group(1), names)]
        elif wrapped:
            parts = split_top(wrapped.group(1))
            if len(parts) != 2:
                raise MigrationError(f"section() needs two arguments: {item}")
            [entry] = entries_of(parts[0], names)
            out.append({**entry, "context": context(parts[1], names)})
        else:
            out.append(reference(item, names))
    return out


def compact(entry: dict[str, Any]) -> Any:
    """Shortest form of an entry: a bare path for a default export without options."""
    entry = {k: v for k, v in entry.items() if not (k == "export" and v == "default")}
    if isinstance(entry.get("context"), dict):
        entry["context"] = compact(entry["context"])
    return entry["src"] if list(entry) == ["src"] else entry


def dump(manifest: dict[str, Any]) -> str:
    """JSON with one slide per line, easy to read and to diff."""
    lines = ["{"]
    if "footer" in manifest:
        lines.append(f'  "footer": {json.dumps(manifest["footer"], ensure_ascii=False)},')
    slides = [json.dumps(s, ensure_ascii=False) for s in manifest["slides"]]
    lines.append('  "slides": [')
    lines += [f"    {s}," for s in slides[:-1]] + ([f"    {slides[-1]}"] if slides else [])
    lines += ["  ]", "}"]
    return "\n".join(lines) + "\n"


def migrate(html: str) -> tuple[str, dict[str, Any]]:
    """(new index.html, manifest) of a presentation whose slides are listed in index.html."""
    block = re.search(r'(<script type="module">)(.*?)(</script>)', html, re.S)
    if not block:
        raise MigrationError("no module script in index.html")
    script = block.group(2)
    names = parse_imports(script)
    call = re.search(r"\bstartDeck\(", script)
    if not call:
        raise MigrationError("no startDeck() call")
    end = closing(script, call.end() - 1)
    args = split_top(strip_comments(script[call.end() : end]))
    if not args:
        raise MigrationError("startDeck() is already called without a list")
    declaration = None
    if args[0].startswith("["):
        array = args[0].strip()[1:-1]
    else:
        declaration = re.search(rf"(?:const|let)\s+{re.escape(args[0])}\s*=\s*\[", script)
        if not declaration:
            raise MigrationError(f"cannot find the slide list {args[0]}")
        stop = closing(script, declaration.end() - 1)
        array = strip_comments(script[declaration.end() : stop])
    manifest: dict[str, Any] = {}
    for option in args[1:]:
        footer = re.search(r"footer\s*:\s*(\[.*?\])", option, re.S)
        if footer:
            manifest["footer"] = literal(footer.group(1))
        elif option.strip() not in ("{}", ""):
            raise MigrationError(f"unknown startDeck option: {option}")
    manifest["slides"] = [compact(entry) for entry in entries_of(array, names)]

    # The call becomes startDeck(), the list and the imports it used go away.
    statement_end = end + 1 + (script[end + 1 : end + 2] == ";")
    new = script[: call.start()] + "startDeck();" + script[statement_end:]
    if declaration:
        start = script.rfind("\n", 0, declaration.start()) + 1
        stop = closing(script, declaration.end() - 1) + 1
        old = script[start : stop + (script[stop : stop + 1] == ";")]
        # A comment just above the list described it: it goes too.
        before = script[:start].rstrip("\n").rsplit("\n", 1)
        if len(before) == 2 and before[1].strip().startswith("//"):
            old = before[1] + "\n" + old
        new = new.replace(old + "\n", "", 1)
    for match in IMPORT.finditer(script):
        locals_ = re.findall(IDENT, re.sub(r"\bas\b", " ", match.group(1)))
        rest = new.replace(match.group(0), "")
        if not any(re.search(rf"\b{re.escape(n)}\b", rest) for n in locals_ if n != "as"):
            new = new.replace(match.group(0), "", 1)
    if not re.search(r"\bsection\b", new.replace("import", "").split("deck/deck.js")[-1]):
        new = re.sub(r"(import\s*\{[^}]*?)\bsection,\s*", r"\1", new, count=1)
        new = re.sub(r",\s*section(\s*\})", r"\1", new, count=1)
    html = html[: block.start(2)] + new + html[block.end(2) :]
    return html, manifest


def migrate_project(project: Path) -> int:
    """Writes slides.json and the new index.html of a presentation, returns the slide count."""
    index = project / "index.html"
    if (project / MANIFEST).exists():
        raise MigrationError("already migrated")
    html, manifest = migrate(index.read_text())
    (project / MANIFEST).write_text(dump(manifest))
    index.write_text(html)
    return len(manifest["slides"])


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Move the slide order from index.html to slides.json."
    )
    parser.add_argument("projects", type=Path, nargs="+", help="presentation folders")
    parser.add_argument("--check", action="store_true", help="print the result, write nothing")
    args = parser.parse_args()
    failed = False
    for path in args.projects:
        project = path.resolve()
        index = project / "index.html"
        if (project / MANIFEST).exists():
            print(f"{path}: already migrated")
            continue
        try:
            if not args.check:
                count = migrate_project(project)
                print(f"{path}: {count} slides moved to {MANIFEST}")
                continue
            html, manifest = migrate(index.read_text())
        except (OSError, MigrationError) as error:
            print(f"{path}: {error}", file=sys.stderr)
            failed = True
            continue
        print(f"== {path}/{MANIFEST}\n{dump(manifest)}")
        print(re.search(r'<script type="module">.*?</script>', html, re.S).group(0))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
