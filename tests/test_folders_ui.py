"""Library folders on the home page: browsing, moves by drag and drop, picker and selection,
folder menu, and tags combined with folders.

Each test uses its own year and top folder, since the sandbox is shared by the session.
"""

import time
from collections.abc import Callable

from conftest import Sandbox
from playwright.sync_api import Page


def until(check: Callable[[], bool], timeout: float = 5) -> None:
    """Waits for a condition on the server side (a meta.json written after a click)."""
    end = time.monotonic() + timeout
    while not check():
        assert time.monotonic() < end, "condition not met in time"
        time.sleep(0.05)


def make(sandbox: Sandbox, year: int, folder: str, *names: str) -> list[str]:
    """Presentations titled after their name, filed in `folder`."""
    paths = [f"presentations/{year}/{name}" for name in names]
    for path in paths:
        sandbox.new(path, title=path.rsplit("/", 1)[1])
    if folder:
        sandbox.post("__library/move", {"paths": paths, "folder": folder})
    return paths


def home(page: Page, sandbox: Sandbox) -> None:
    page.goto(sandbox.url)
    page.locator(".hm-card").first.wait_for(timeout=15_000)


def card(page: Page, path: str):  # noqa: ANN201
    return page.locator(f".hm-card[data-path='{path}']")


def row(page: Page, folder: str):  # noqa: ANN201
    return page.locator(f".hm-frow[data-drop='{folder}']")


def shown(page: Page, path: str) -> bool:
    return card(page, path).is_visible()


def open_folder(page: Page, folder: str) -> None:
    """Opens a folder from the side bar, unfolding its parents."""
    parts = folder.split("/")
    for i in range(1, len(parts)):
        parent = "/".join(parts[:i])
        twisty = page.locator(f".hm-twisty[data-toggle='{parent}']:not(.open)")
        if twisty.count():
            twisty.click()
            page.wait_for_selector(f".hm-twisty.open[data-toggle='{parent}']")
    page.click(f".hm-fname[data-folder='{folder}']")
    page.wait_for_selector(f".hm-frow.on[data-drop='{folder}']")


def test_drag_a_card_onto_a_folder_then_undo(page: Page, sandbox: Sandbox) -> None:
    (a,) = make(sandbox, 2051, "", "drag_card")
    sandbox.post("__library/folder-new", {"folder": "DragCard"})
    home(page, sandbox)
    card(page, a).drag_to(row(page, "DragCard"))
    until(lambda: sandbox.meta(a).get("folder") == "DragCard")
    page.wait_for_selector(".hm-toast [data-action='toast-undo']")
    assert "DragCard" in page.locator(".hm-toast").inner_text()

    page.click(".hm-toast [data-action='toast-undo']")
    until(lambda: sandbox.meta(a).get("folder") == "")
    page.errors.check()


def test_drop_on_a_tile_and_on_the_breadcrumb(page: Page, sandbox: Sandbox) -> None:
    (a,) = make(sandbox, 2051, "Crumb/Mid", "drop_crumb")
    sandbox.post("__library/folder-new", {"folder": "Crumb/Mid/Leaf"})
    home(page, sandbox)
    open_folder(page, "Crumb/Mid")
    card(page, a).drag_to(page.locator(".hm-ftile[data-drop='Crumb/Mid/Leaf']"))
    until(lambda: sandbox.meta(a).get("folder") == "Crumb/Mid/Leaf")
    # Gone from the folder being browsed, then back up through the folder path.
    page.wait_for_function(f"document.querySelector(\".hm-card[data-path='{a}']\").hidden")
    page.click(".hm-ftile[data-folder='Crumb/Mid/Leaf']")
    card(page, a).drag_to(page.locator(".hm-crumb[data-drop='Crumb']"))
    until(lambda: sandbox.meta(a).get("folder") == "Crumb")
    page.errors.check()


def test_move_to_picker_creates_a_nested_folder(page: Page, sandbox: Sandbox) -> None:
    (a,) = make(sandbox, 2051, "", "picker_card")
    home(page, sandbox)
    card(page, a).locator("[data-action='menu']").click()
    page.click(".hm-menu [data-menu='move']")
    page.keyboard.type("Picker / Fresh")
    create = page.locator(".hm-picklist button.create")
    assert create.is_visible()
    page.keyboard.press("Enter")
    until(lambda: sandbox.meta(a).get("folder") == "Picker/Fresh")
    assert "Picker/Fresh" in sandbox.get_json("__folders")["folders"]
    # The new folder is revealed in the side bar.
    row(page, "Picker/Fresh").wait_for()

    # The first row is the top level, and an existing folder is found by a word of its path.
    card(page, a).locator("[data-action='menu']").click()
    page.click(".hm-menu [data-menu='move']")
    page.keyboard.press("Enter")
    until(lambda: sandbox.meta(a).get("folder") == "")
    # The page took the move in: the card no longer shows a folder.
    card(page, a).locator(".hm-where").wait_for(state="detached")
    card(page, a).locator("[data-action='menu']").click()
    page.click(".hm-menu [data-menu='move']")
    page.keyboard.type("fresh")
    assert page.locator(".hm-picklist button:not(.create)").count() == 1
    page.keyboard.press("Enter")
    until(lambda: sandbox.meta(a).get("folder") == "Picker/Fresh")
    page.errors.check()


def test_selection_moves_a_range_of_cards(page: Page, sandbox: Sandbox) -> None:
    a, b, c, d = make(sandbox, 2052, "Sel", "sel_a", "sel_b", "sel_c", "sel_d")
    home(page, sandbox)
    page.select_option(".hm-sort", "title")
    open_folder(page, "Sel")
    card(page, a).hover()
    card(page, a).locator(".hm-select").click()
    card(page, c).click(modifiers=["Shift"])
    assert page.locator(".hm-card.selected").count() == 3
    assert page.locator(".hm-selbar").is_visible()

    # A click on a card while selecting toggles it instead of opening it.
    card(page, d).locator(".hm-thumb").click()
    card(page, d).locator(".hm-thumb").click()
    assert page.url == sandbox.url
    assert page.locator(".hm-card.selected").count() == 3

    page.click("[data-action='select-move']")
    page.keyboard.type("Sel/Done")
    page.keyboard.press("Enter")
    until(lambda: all(sandbox.meta(p).get("folder") == "Sel/Done" for p in (a, b, c)))
    assert sandbox.meta(d)["folder"] == "Sel"
    page.locator(".hm-selbar").wait_for(state="hidden")

    # Escape clears a selection, and dragging a selected card moves the whole selection.
    card(page, d).hover()
    card(page, d).locator(".hm-select").click()
    page.keyboard.press("Escape")
    assert page.locator(".hm-card.selected").count() == 0
    page.errors.check()


def test_dragging_a_selected_card_moves_the_selection(page: Page, sandbox: Sandbox) -> None:
    a, b = make(sandbox, 2052, "SelDrag", "seldrag_a", "seldrag_b")
    sandbox.post("__library/folder-new", {"folder": "SelDragTo"})
    home(page, sandbox)
    open_folder(page, "SelDrag")
    for path in (a, b):
        card(page, path).hover()
        card(page, path).locator(".hm-select").click()
    card(page, a).drag_to(row(page, "SelDragTo"))
    until(lambda: all(sandbox.meta(p).get("folder") == "SelDragTo" for p in (a, b)))
    page.errors.check()


def test_folder_view_tiles_and_recursive_search(page: Page, sandbox: Sandbox) -> None:
    (top,) = make(sandbox, 2053, "Browse", "browse_top")
    (deep,) = make(sandbox, 2053, "Browse/Sub", "browse_deep")
    home(page, sandbox)
    open_folder(page, "Browse")
    # One level: the subfolder as a tile, its presentation not shown.
    assert page.locator(".hm-ftile[data-folder='Browse/Sub']").is_visible()
    assert shown(page, top) and not shown(page, deep)
    assert card(page, top).locator(".hm-where").count() == 0

    # A search looks into the subfolders, and says where each card is filed.
    page.fill(".hm-search input", "browse_deep")
    assert shown(page, deep) and not shown(page, top)
    assert page.locator(".hm-folders").is_hidden()
    card(page, deep).locator(".hm-where").click()
    page.wait_for_selector(".hm-frow.on[data-drop='Browse/Sub']")
    page.fill(".hm-search input", "")
    assert shown(page, deep)
    page.errors.check()


def test_side_bar_lists_folders_with_subfolders_first(page: Page, sandbox: Sandbox) -> None:
    make(sandbox, 2059, "Order", "order_card")
    for folder in ("Order/alpha", "Order/Gamma", "Order/zeta/In", "Order/Beta/In"):
        sandbox.post("__library/folder-new", {"folder": folder})
    home(page, sandbox)
    page.click(".hm-twisty[data-toggle='Order']")
    page.wait_for_selector(".hm-twisty.open[data-toggle='Order']")
    rows = page.locator(".hm-frow[data-drop^='Order/']").evaluate_all(
        "rows => rows.map(r => r.dataset.drop)"
    )
    assert rows == ["Order/Beta", "Order/zeta", "Order/alpha", "Order/Gamma"]
    page.errors.check()


def test_tags_combine_within_a_folder(page: Page, sandbox: Sandbox) -> None:
    both, one, two = make(sandbox, 2054, "Tagged", "tag_both", "tag_one", "tag_two")
    (outside,) = make(sandbox, 2054, "", "tag_outside")
    for path, tags in ((both, ["t1", "t2"]), (one, ["t1"]), (two, ["t2"]), (outside, ["t3"])):
        sandbox.post("__library", {"path": path, "tags": tags})
    home(page, sandbox)
    open_folder(page, "Tagged")
    tags = page.locator(".hm-tags [data-tag]")
    # Only the tags of this folder, with what each one would leave.
    assert sorted(tags.all_inner_texts()) == ["t1\n2", "t2\n2"]

    page.click(".hm-tags [data-tag='t1']")
    assert shown(page, both) and shown(page, one) and not shown(page, two)
    page.click(".hm-tags [data-tag='t2']")
    assert shown(page, both) and not shown(page, one) and not shown(page, two)
    assert page.locator(".hm-title .hm-filter").count() == 2

    # The filter of the title removes a tag, "Clear the tags" removes them all.
    page.click(".hm-title .hm-filter [data-tag='t1']")
    assert shown(page, both) and shown(page, two) and not shown(page, one)
    # Back to t2 and t1: a search for a card without t2 offers to clear the tags.
    page.click(".hm-tags [data-tag='t1']")
    page.fill(".hm-search input", "tag_one")
    assert page.locator(".hm-empty [data-action='clear-tags']").is_visible()
    page.click(".hm-empty [data-action='clear-tags']")
    assert shown(page, one)
    page.errors.check()


def test_drag_a_folder_into_another_then_to_the_top(page: Page, sandbox: Sandbox) -> None:
    (a,) = make(sandbox, 2055, "FolderMoved", "folder_drag")
    sandbox.post("__library/folder-new", {"folder": "FolderHost"})
    home(page, sandbox)
    # The folder being browsed moves, and the page follows it.
    open_folder(page, "FolderMoved")
    row(page, "FolderMoved").drag_to(row(page, "FolderHost"))
    until(lambda: sandbox.meta(a).get("folder") == "FolderHost/FolderMoved")
    page.wait_for_selector(".hm-frow.on[data-drop='FolderHost/FolderMoved']")
    assert shown(page, a)

    page.click(".hm-toast [data-action='toast-undo']")
    until(lambda: sandbox.meta(a).get("folder") == "FolderMoved")
    page.wait_for_selector(".hm-frow.on[data-drop='FolderMoved']")

    row(page, "FolderMoved").drag_to(row(page, "FolderHost"))
    until(lambda: sandbox.meta(a).get("folder") == "FolderHost/FolderMoved")
    row(page, "FolderHost/FolderMoved").drag_to(page.locator(".hm-side-head"))
    until(lambda: sandbox.meta(a).get("folder") == "FolderMoved")
    page.errors.check()


def test_folder_menu_new_rename_and_delete(page: Page, sandbox: Sandbox) -> None:
    (a,) = make(sandbox, 2056, "Menu/Old", "menu_card")
    home(page, sandbox)

    def menu(folder: str, action: str) -> None:
        row(page, folder).hover()
        row(page, folder).locator(".hm-fmore").click()
        page.click(f".hm-menu [data-fmenu='{action}']")

    menu("Menu", "new")
    page.fill(".hm-folderdlg input[name=name]", "Created")
    page.keyboard.press("Enter")
    row(page, "Menu/Created").wait_for()

    open_folder(page, "Menu/Old")
    menu("Menu/Old", "rename")
    page.fill(".hm-folderdlg input[name=name]", "a/b")
    page.keyboard.press("Enter")
    assert page.locator(".hm-folderdlg .hm-error").inner_text()
    page.fill(".hm-folderdlg input[name=name]", "Renamed")
    page.keyboard.press("Enter")
    until(lambda: sandbox.meta(a).get("folder") == "Menu/Renamed")
    # Still browsing the same folder, under its new name.
    page.wait_for_selector(".hm-frow.on[data-drop='Menu/Renamed']")
    assert shown(page, a)

    menu("Menu/Renamed", "delete")
    page.locator(".hm-folderdelete").wait_for()
    page.click(".hm-folderdelete [type=submit]")
    until(lambda: sandbox.meta(a).get("folder") == "Menu")
    assert (sandbox.root / a / "index.html").is_file()

    # An empty folder goes at once, without a dialog.
    menu("Menu/Created", "delete")
    until(lambda: "Menu/Created" not in sandbox.get_json("__folders")["folders"])
    assert page.locator(".hm-folderdelete").is_hidden()
    page.errors.check()


def test_new_presentation_is_filed_in_the_open_folder(page: Page, sandbox: Sandbox) -> None:
    sandbox.post("__library/folder-new", {"folder": "NewHere"})
    home(page, sandbox)
    open_folder(page, "NewHere")
    page.click(".hm-new")
    page.fill(".hm-create input[name=title]", "Filed on creation")
    page.fill(".hm-create input[name=year]", "2057")
    assert "NewHere" in page.locator(".hm-create .hm-path").inner_text()
    page.click(".hm-create [type=submit]")
    page.wait_for_url("**/presentations/2057/filed_on_creation/")
    assert sandbox.meta("presentations/2057/filed_on_creation")["folder"] == "NewHere"


def test_side_bar_stays_in_view_on_a_long_page(page: Page, sandbox: Sandbox) -> None:
    make(sandbox, 2058, "", *[f"long_{i}" for i in range(12)])
    home(page, sandbox)
    page.evaluate("scrollTo(0, document.body.scrollHeight)")
    assert page.evaluate("scrollY") > 500
    box = page.locator(".hm-side").bounding_box()
    assert box and abs(box["y"]) < 1 and box["height"] >= 1079
    page.errors.check()
