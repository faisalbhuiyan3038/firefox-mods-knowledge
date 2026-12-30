#!/usr/bin/env python3
"""Tests for what catalog.py reads from a mod's README. Run: python tools/installer/test_catalog.py"""

import io
import subprocess
import sys
import tarfile
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import lint_mods  # noqa: E402
from catalog import CATEGORIES, REPO, Catalog  # noqa: E402
from firefox_mods import LOADER, plan_files  # noqa: E402

OPTIONS = """## Options

Some words first.

| Setting | Key | Type | Default | Meaning |
|---|---|---|---|---|
| Ring width | `uc.some-mod.width` | number 1 to 10 px | `6` | How **thick** it is |
| Offset | `uc.some-mod.offset` | number -20 to 20 px | `0` | Up or down |
| Style | `uc.some-mod.style` | choice slide / fade | `slide` | How it moves |

## Known issues
"""


class CatalogTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = Path(self.tmp.name).resolve()

    def tearDown(self):
        self.tmp.cleanup()

    def mod(self, rows="| **Category** | Tabs |\n", body="", files=None, kind="js", mod_id="some-mod"):
        folder = self.repo / "mods" / kind / mod_id
        folder.mkdir(parents=True, exist_ok=True)
        if files is None:
            files = {"some.uc.js": 'p("uc.some-mod.width"); p("uc.some-mod.offset"); p("uc.some-mod.style");'}
        for name, text in files.items():
            (folder / name).write_text(text, encoding="utf-8")
        (folder / "README.md").write_text(
            f"# Some Mod\n\nDoes a thing.\n\n| | |\n|---|---|\n| **Type** | x |\n| **Tested on** | x |\n{rows}\n{body}",
            encoding="utf-8")
        return Catalog(self.repo)

    # ---- category
    def test_reads_the_category(self):
        cat = self.mod("| **Category** | pages and media |\n")
        self.assertEqual(cat["some-mod"].category, "Pages and media")
        self.assertEqual(cat.problems(), [])
        self.assertEqual(cat.to_json()[0]["category"], "Pages and media")

    def test_zen_row(self):
        for row, zen, only in (("| **Zen** | Yes |\n", True, False), ("| **Zen** | Yes, without 2 of its modules |\n", True, False),
                               ("| **Zen** | Only |\n", True, True), ("| **Zen** | No |\n", False, False), ("", False, False)):
            cat = self.mod("| **Category** | Tabs |\n" + row)
            self.assertEqual(cat["some-mod"].zen, zen, row)
            self.assertEqual(cat.to_json()[0]["zen"], zen, row)
            self.assertEqual(cat.to_json()[0]["zenOnly"], only, row)

    def test_missing_category_is_reported_and_still_shown(self):
        cat = self.mod("")
        self.assertEqual(cat["some-mod"].category, "Tools")
        self.assertIn("Category", " ".join(cat.problems()))

    def test_unknown_category_is_reported(self):
        cat = self.mod("| **Category** | Gadgets |\n")
        self.assertEqual(cat["some-mod"].category, "Tools")
        self.assertIn("'Gadgets' is not a category", " ".join(cat.problems()))

    # ---- pictures: the installer's download leaves them out, so the README's word counts
    def test_screenshot_counts_without_the_file(self):
        cat = self.mod(body="![Some Mod](screenshot.png)\n")
        self.assertEqual(cat.to_json()[0]["screenshot"], "mods/js/some-mod/screenshot.png")

    def test_compare_pictures_without_the_files(self):
        cat = self.mod("| **Category** | Tabs |\n| **Compare** | [before](before.png), [after](after.png) |\n")
        self.assertEqual(cat.to_json()[0]["compare"], {
            "before": "mods/js/some-mod/before.png", "after": "mods/js/some-mod/after.png"})
        self.assertIsNone(cat["some-mod"].screenshot)
        self.assertEqual(cat.problems(), [])

    def test_compare_needs_both(self):
        cat = self.mod("| **Category** | Tabs |\n| **Compare** | [before](before.png) |\n")
        self.assertIn("Compare", " ".join(cat.problems()))

    def test_pictures_outside_the_folder_are_ignored(self):
        cat = self.mod(body="![x](../../../secret.png)\n")
        self.assertIsNone(cat["some-mod"].screenshot)

    def test_author_link(self):
        one = self.mod("| **Category** | Tabs |\n| **Author** | [me](https://github.com/me) |\n").to_json()[0]
        self.assertEqual((one["author"], one["authorUrl"]), ("me", "https://github.com/me"))

    # ---- settings
    def test_reads_settings(self):
        cat = self.mod(body=OPTIONS)
        self.assertEqual(cat.problems(), [])
        width, offset, style = cat.to_json()[0]["settings"]
        self.assertEqual(width, {"key": "uc.some-mod.width", "name": "Ring width", "type": "number", "min": 1, "max": 10,
                                 "unit": "px", "options": [], "default": 6, "help": "How thick it is",
                                 "files": ["some.uc.js"]})
        self.assertEqual((offset["min"], offset["max"], offset["default"]), (-20, 20, 0))
        self.assertEqual((style["type"], style["options"], style["default"]), ("choice", ["slide", "fade"], "slide"))

    def test_a_table_about_something_else_is_not_settings(self):
        self.assertEqual(self.mod(body="## Options\n\n| Value | Effect |\n|---|---|\n| `a` | b |\n")["some-mod"].settings, [])

    def test_bad_settings_are_reported(self):
        head = "## Options\n\n| Setting | Key | Type | Default | Meaning |\n|---|---|---|---|---|\n"
        for row, message in (
                ("| A | `browser.startup.page` | number 1 to 2 | `1` | x |", "must start with"),
                ("| A | `uc.some-mod.width` | number 1 to 5 | `9` | x |", "default"),
                ("| A | `uc.some-mod.width` | colour | `9` | x |", "type"),
                ("| A | `uc.some-mod.nowhere` | number 1 to 5 | `2` | x |", "isn't in any of its files")):
            cat = self.mod(body=head + row + "\n")
            self.assertIn(message, " ".join(cat.problems()), row)
            self.assertEqual(cat["some-mod"].settings, [], row)

    def test_css_setting_knows_its_style(self):
        body = "Pick **one**.\n\n## Options\n\n| Setting | Key | Type | Default | Meaning |\n|---|---|---|---|---|\n" \
               "| Width | `--uc-wide-max` | number 100 to 900 px | `250` | x |\n"
        cat = self.mod(body=body, kind="css", mod_id="wide", files={
            "a.css": ":root { --w: var(--uc-wide-max, 250px) }", "b.css": ""})
        self.assertEqual(cat.problems(), [])
        self.assertEqual(cat["wide"].settings[0].files, ["a.css"])

    def test_values_are_checked(self):
        width, _, style = self.mod(body=OPTIONS)["some-mod"].settings
        self.assertEqual(width.clean("7"), 7)
        self.assertEqual(width.clean(7.0), 7)
        self.assertEqual(style.clean("fade"), "fade")
        for setting, bad in ((width, 11), (width, 0), (width, "7); evil"), (width, True), (width, None), (width, 6.5),
                             (width, float("nan")), (style, "x"), (style, 'slide"); user_pref("a", "b')):
            with self.assertRaises(ValueError, msg=repr(bad)):
                setting.clean(bad)

    def test_text_values_cannot_break_out(self):
        body = "## Options\n\n| Setting | Key | Type | Default | Meaning |\n|---|---|---|---|---|\n" \
               "| Font | `--uc-fonty-font` | text | `JetBrains Mono` | x |\n"
        font = self.mod(body=body, kind="css", mod_id="fonty", files={"a.css": "--uc-fonty-font"})["fonty"].settings[0]
        self.assertEqual(font.clean("  Fira Code "), "Fira Code")
        self.assertEqual(font.css("Fira Code"), '"Fira Code"')
        for bad in ('a"; } * { display: none', "a\nb", "", "x" * 80, "a\\b", "url(x)", "a/*"):
            with self.assertRaises(ValueError, msg=bad):
                font.clean(bad)

    # ---- this repo
    def test_the_download_has_every_file_the_mods_need_and_no_pictures_for_the_page(self):
        """.gitattributes leaves pictures out of GitHub's archives. Some mods draw with theirs."""
        def git(*args):
            return subprocess.run(["git", "-C", str(REPO), *args], capture_output=True, check=True).stdout
        tracked = set(git("ls-tree", "-r", "--name-only", "-z", "HEAD").decode("utf-8").split("\0"))
        with tarfile.open(fileobj=io.BytesIO(git("archive", "--worktree-attributes", "--format=tar", "HEAD"))) as tar:
            shipped = {m.name for m in tar.getmembers() if m.isfile()}
        catalog = Catalog()
        sources = [src for src, _ in plan_files(catalog, catalog.mods, {})[0]] + [LOADER / "config.js", LOADER / "config-prefs.js"]
        needed = {f for f in tracked for src in (s.relative_to(REPO).as_posix() for s in sources)
                  if f == src or f.startswith(src + "/")}
        left_out = {f for f in needed - shipped if not f.endswith(("/screenshot.png", "/before.png", "/after.png"))}
        self.assertGreater(len(needed), 100)
        self.assertEqual(left_out, set())
        for f in ("tools/installer/firefox_mods.py", "install.ps1", "install.sh", "mods/kits/misc-mods/profile/chrome/miscmods/mods/tab-throbbers/image/tabthrobber_fx56_loading@2x.png"):
            self.assertIn(f, shipped)
        pictures = {m.screenshot.relative_to(REPO).as_posix() for m in catalog.mods.values() if m.screenshot}
        self.assertEqual(pictures & shipped, set())

    def test_this_repo(self):
        catalog, problems = lint_mods.lint()
        self.assertEqual(problems, [])
        self.assertLessEqual({m.category for m in catalog.mods.values()}, set(CATEGORIES))


if __name__ == "__main__":
    unittest.main()
