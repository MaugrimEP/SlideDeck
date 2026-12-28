"""Uncommitted Git diff status per file for a presentation folder.

Reports for each presentation whether it belongs to an active Git repository and, for every
file with uncommitted changes (staged or unstaged, or untracked), whether the diff has only
additions (`"added"`), only deletions (`"deleted"`), or both (`"updated"`).

Resilient to missing Git, non-Git folders, ignored presentations (such as `presentations/*`
under the repository's `.gitignore` when `presentations/` has no Git of its own) and fresh
repositories with no commits yet.
"""

import os
import subprocess
from pathlib import Path
from typing import Any

GIT_TIMEOUT = 3


def _run_git(project: Path, args: list[str]) -> subprocess.CompletedProcess[bytes] | None:
    """Runs a Git command inside `project`, returning None when Git is unavailable or times out.

    Without optional locks, a reading command never holds index.lock, which would make a commit
    run at the same time by the user or an agent fail.
    """
    try:
        return subprocess.run(
            ["git", *args],
            cwd=project,
            capture_output=True,
            timeout=GIT_TIMEOUT,
            env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"},
        )
    except (FileNotFoundError, subprocess.TimeoutExpired, OSError):
        return None


def _strip_prefix(path: str, prefix: str) -> str | None:
    if not prefix:
        return path
    if not path.startswith(prefix):
        return None
    return path[len(prefix) :]


def _name_status(project: Path, prefix: str) -> dict[str, str]:
    """Fallback for binary or zero-line diffs: maps project-relative paths to A, D, M…"""
    result = _run_git(project, ["diff", "--name-status", "--no-renames", "-z", "HEAD", "--", "."])
    if result is None or result.returncode != 0:
        return {}
    parts = [p for p in result.stdout.decode("utf-8", "replace").split("\0") if p]
    out: dict[str, str] = {}
    for i in range(0, len(parts) - 1, 2):
        code, raw_path = parts[i], parts[i + 1]
        if (rel := _strip_prefix(raw_path, prefix)) is not None:
            out[rel] = code[:1]
    return out


def status(project: Path) -> dict[str, Any]:
    """Returns `{"git": bool, "files": {rel_path: "added" | "deleted" | "updated"}}`."""
    none: dict[str, Any] = {"git": False, "files": {}}
    top = _run_git(project, ["rev-parse", "--show-toplevel"])
    if top is None or top.returncode != 0:
        return none
    try:
        toplevel = Path(top.stdout.decode("utf-8", "replace").strip()).resolve()
        resolved = project.resolve()
        rel_root = resolved.relative_to(toplevel).as_posix()
    except (OSError, ValueError):
        return none

    # A presentation inside a parent repository's .gitignore (e.g. presentations/ without its own
    # .git) is treated as having no Git repository.
    if rel_root != ".":
        ignored = _run_git(project, ["check-ignore", "-q", "."])
        if ignored is None or ignored.returncode == 0:
            return none

    prefix = "" if rel_root == "." else f"{rel_root}/"
    head = _run_git(project, ["rev-parse", "--verify", "-q", "HEAD"])
    if head is None:
        return none

    files: dict[str, str] = {}

    if head.returncode != 0:
        # Fresh `git init` with no commits yet: every tracked or untracked non-ignored file is new.
        listed = _run_git(
            project, ["ls-files", "--cached", "--others", "--exclude-standard", "-z", "--", "."]
        )
        if listed is None or listed.returncode != 0:
            return {"git": True, "files": {}}
        for rel in listed.stdout.decode("utf-8", "replace").split("\0"):
            if rel:
                files[rel] = "added"
        return {"git": True, "files": files}

    numstat = _run_git(project, ["diff", "--numstat", "--no-renames", "-z", "HEAD", "--", "."])
    if numstat is None or numstat.returncode != 0:
        return {"git": True, "files": {}}

    unresolved: list[str] = []
    for record in numstat.stdout.decode("utf-8", "replace").split("\0"):
        if not record:
            continue
        fields = record.split("\t", 2)
        if len(fields) != 3:
            continue
        added_raw, deleted_raw, raw_path = fields
        rel = _strip_prefix(raw_path, prefix)
        if rel is None:
            continue
        if added_raw == "-" or deleted_raw == "-":
            unresolved.append(rel)
            continue
        try:
            added, deleted = int(added_raw), int(deleted_raw)
        except ValueError:
            unresolved.append(rel)
            continue
        if added > 0 and deleted > 0:
            files[rel] = "updated"
        elif added > 0:
            files[rel] = "added"
        elif deleted > 0:
            files[rel] = "deleted"
        else:
            unresolved.append(rel)

    if unresolved:
        codes = _name_status(project, prefix)
        for rel in unresolved:
            code = codes.get(rel)
            if code == "A":
                files[rel] = "added"
            elif code == "D":
                files[rel] = "deleted"
            elif code:
                files[rel] = "updated"

    untracked = _run_git(project, ["ls-files", "--others", "--exclude-standard", "-z", "--", "."])
    if untracked is not None and untracked.returncode == 0:
        for rel in untracked.stdout.decode("utf-8", "replace").split("\0"):
            if rel:
                files[rel] = "added"

    return {"git": True, "files": files}


# ---------- committed version (Git view, deck/git-view.js) ----------


def head(project: Path) -> str | None:
    """Last commit of the repository, if it holds this presentation."""
    result = _run_git(project, ["rev-parse", "--verify", "-q", "HEAD"])
    if result is None or result.returncode != 0:
        return None
    commit = result.stdout.decode().strip()
    return commit if committed_file(project, commit, "index.html") is not None else None


def committed_file(project: Path, commit: str, name: str) -> bytes | None:
    """Content of a file at a commit, read from the Git objects without touching the files.

    `name` is relative to the presentation. None when the commit does not have this file.
    """
    result = _run_git(project, ["cat-file", "blob", f"{commit}:./{name}"])
    return result.stdout if result is not None and result.returncode == 0 else None


def committed_names(project: Path, commit: str) -> list[str]:
    """Files of the presentation at a commit, relative to its folder."""
    result = _run_git(project, ["ls-tree", "-r", "--name-only", "-z", commit, "--", "."])
    if result is None or result.returncode != 0:
        return []
    return [name for name in result.stdout.decode("utf-8", "replace").split("\0") if name]


def last_commit(project: Path) -> str:
    """Last commit that changed the presentation, or an empty string."""
    result = _run_git(project, ["log", "-1", "--format=%H", "--", "."])
    return result.stdout.decode().strip() if result is not None and result.returncode == 0 else ""


def commits(project: Path, limit: int) -> list[dict[str, Any]]:
    """Commits of every local branch that changed the presentation, the most recent first."""
    form = "--format=%H%x00%P%x00%ct%x00%s"
    result = _run_git(
        project, ["log", "--branches", "HEAD", "--parents", f"-n{limit}", form, "--", "."]
    )
    if result is None or result.returncode != 0:
        return []
    out = []
    for line in result.stdout.decode("utf-8", "replace").splitlines():
        commit, parents, date, title = line.split("\0", 3)
        out.append({"id": commit, "parents": parents.split(), "time": int(date), "title": title})
    return out
