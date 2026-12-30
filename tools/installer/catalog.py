"""Discover the repo's mods from their folders and READMEs. No manifest file.

A mod is a folder `mods/css/<id>/`, `mods/js/<id>/` or `mods/kits/<id>/` with a README.md:

  # Name                       -> name
  first paragraph              -> description
  | **Type** | ... |           -> for CSS: "userContent.css" in it means the userContent sheet,
                                  else userChrome
  | **Tested on** | ... |      -> tested
  | **Requires** | [x](../x/README.md) ... |   (or **Needs**) -> required mods;
      links after the word "optional", or followed by "(optional)", are optional
  | **Optional** | ... |       -> optional mods
  | **Conflicts** | ... |      -> mods that can't be on at the same time (links may cross kinds:
                                  ../../kits/devtools-skins/README.md)
  | **Zen** | Yes |            -> also offered for Zen Browser (mods without the row aren't)
  | **Zen** | Only |           -> offered for Zen Browser and not for Firefox
    | **Category** | Tabs |      -> where the page lists it, one of CATEGORIES
  | **Compare** | [before](before.png), [after](after.png) |  -> before/after pictures
  first ![](image) / screenshot.* -> screenshot
  the table under ## Options   -> settings the page offers, when its columns are
                                  Setting | Key | Type | Default | Meaning (see Setting)

What gets installed:
  css   every .css directly in the folder. With a themes/ folder, its .css files are a choice
        (pick one) and the files at the top are always added. Without one, a README that says
        "Pick **one**" makes the top-level files the choice.
  js    every *.uc.js, *.uc.mjs and *.sys.mjs directly in the folder, into chrome/JS/.
  kit   every folder in the kit's profile/chrome/ (or chrome/) goes to <profile>/chrome/; a
        userChrome.css / userContent.css there holds lines (@import) added to that sheet.
js and kit mods run on the repo's shared loader (loader/), which the installer adds for them.
"""

import re
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
KINDS = ("css", "js", "kits")
IMAGE_EXT = (".png", ".jpg", ".jpeg", ".gif", ".webp")
SCRIPT_RE = re.compile(r"\.(uc\.js|uc\.mjs|sys\.mjs)$", re.I)
SHEETS = ("userChrome.css", "userContent.css")
# The page lists mods under these, in this order.
CATEGORIES = ("Tabs", "Look", "Pages and media", "Bars and panels", "Kits", "Tools")
SETTING_COLUMNS = ["setting", "key", "type", "default", "meaning"]

ROW_RE = re.compile(r"^\|\s*\*\*(.+?)\*\*\s*\|\s*(.*?)\s*\|\s*$")
LINK_RE = re.compile(r"\[([^\]]*)\]\(([^)\s]+)\)")
# ../<id>/README.md within a kind, ../../<kind>/<id>/README.md across kinds.
MOD_LINK_RE = re.compile(r"^\.\./(?:\.\./(?:css|js|kits)/)?([a-z0-9-]+)/README\.md(#.*)?$")
IMAGE_RE = re.compile(r"!\[([^\]]*)\]\(([^)\s]+)\)")
PICK_ONE_RE = re.compile(r"pick\s+\*\*one\*\*", re.I)
KIND_NAMES = {"css": "css", "js": "js", "kits": "kit"}


def strip_md(text):
    text = IMAGE_RE.sub("", text)
    text = LINK_RE.sub(r"\1", text)
    text = re.sub(r"\*\*|__|`", "", text)
    text = re.sub(r"(?<![\w*])\*(?=\S)(.+?)(?<=\S)\*(?![\w*])", r"\1", text)
    return re.sub(r"\s+", " ", text).strip()


def parse_deps(value, all_optional=False):
    """Split a Requires/Needs cell into (required ids, optional ids)."""
    required, optional = [], []
    for segment in value.split(";"):
        for m in LINK_RE.finditer(segment):
            mod = MOD_LINK_RE.match(m.group(2))
            if not mod:
                continue
            before = segment[:m.start()].lower()
            after = segment[m.end():].lower()
            is_optional = all_optional or "optional" in before or "(optional)" in after
            (optional if is_optional else required).append(mod.group(1))
    return required, optional


def mod_links(value):
    out = []
    for m in LINK_RE.finditer(value):
        mod = MOD_LINK_RE.match(m.group(2))
        if mod:
            out.append(mod.group(1))
    return out


def sheet_lines(path):
    """The @import lines of a kit's sheet snippet, comments dropped."""
    text = re.sub(r"/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
    return [l.strip() for l in text.splitlines() if l.strip().startswith("@import")]


def table_cells(line):
    return [c.strip() for c in line.strip().strip("|").split("|")]


class Setting:
    """One row of a mod's settings table:

      | Ring width | `uc.<mod>.width`   | number 1 to 10 px   | `6`     | What it does |
      | Style      | `uc.<mod>.style`   | choice slide / fade | `slide` | ... |
      | Code font  | `--uc-<mod>-font`  | text                | `Menlo` | ... |

    A uc.js mod reads a `uc.<mod>.<name>` pref, a CSS mod a `--uc-<mod>-<name>` variable, each with
    the default built in. Values end up in user.js and in a stylesheet, so clean() is strict."""

    TEXT_RE = re.compile(r"[A-Za-z0-9][A-Za-z0-9 _-]{0,59}")

    def __init__(self, mod, row):
        self.name, key, kind, default, help_text = (strip_md(c) for c in row)
        self.key = row[1].strip().strip("`")
        self.help = help_text
        self.min = self.max = None
        self.unit = ""
        self.options = []
        prefix = f"--uc-{mod.id}-" if mod.kind == "css" else f"uc.{mod.id}."
        if not re.fullmatch(re.escape(prefix) + r"[a-z0-9-]+", self.key):
            raise ValueError(f"setting key {key!r} must start with {prefix} and use a-z, 0-9 and -")
        number = re.fullmatch(r"number (-?\d+) to (-?\d+)(?: ([a-z%]+))?", kind)
        if number:
            self.type = "number"
            self.min, self.max, self.unit = int(number.group(1)), int(number.group(2)), number.group(3) or ""
        elif kind.startswith("choice "):
            self.type = "choice"
            self.options = [o.strip() for o in kind[len("choice "):].split("/")]
            if not all(self.TEXT_RE.fullmatch(o) for o in self.options):
                raise ValueError(f"{self.key}: choices may hold only letters, digits, spaces, - and _")
        elif kind == "text":
            self.type = "text"
        else:
            raise ValueError(f"{self.key}: unknown type {kind!r}; use 'number A to B unit', 'choice a / b' or 'text'")
        try:
            self.default = self.clean(default)
        except ValueError as e:
            raise ValueError(f"default of {e}")
        self.files = mod.files_with(self.key)
        if not self.files:
            raise ValueError(f"{self.key} isn't in any of its files")

    def clean(self, value):
        """The value in its proper type, or ValueError. Nothing else may reach a file."""
        if self.type == "number":
            if not isinstance(value, bool) and re.fullmatch(r"-?\d{1,6}(\.0)?", str(value).strip()):
                n = int(float(value))
                if self.min <= n <= self.max:
                    return n
            raise ValueError(f"{self.key}: needs a whole number from {self.min} to {self.max}")
        text = value.strip() if isinstance(value, str) else ""
        if self.type == "choice":
            if text in self.options:
                return text
            raise ValueError(f"{self.key}: needs one of {', '.join(self.options)}")
        if self.TEXT_RE.fullmatch(text):
            return text
        raise ValueError(f"{self.key}: use up to 60 letters, digits, spaces, - and _")

    def css(self, value):
        return f"{value}{self.unit}" if self.type == "number" else f'"{value}"' if self.type == "text" else value

    def to_json(self):
        return {"key": self.key, "name": self.name, "type": self.type, "min": self.min, "max": self.max,
                "unit": self.unit, "options": self.options, "default": self.default, "help": self.help,
                "files": self.files}


class Mod:
    def __init__(self, kind, folder):
        self.kind = KIND_NAMES[kind]     # css | js | kit
        self.id = folder.name
        self.folder = folder
        self.readme = folder / "README.md"
        self.name = self.id
        self.description = ""
        self.tested = ""
        self.type = ""
        self.author = ""
        self.author_url = ""
        self.needs_text = ""
        self.requires = []
        self.optional = []
        self.conflicts = []
        self.category = "Tools"
        self.screenshot = None
        self.compare = None        # {"before": path, "after": path}
        self.settings = []         # what the page lets you set (Setting)
        self.sheet = None          # css: userChrome.css | userContent.css
        self.always = []           # css: files (relative to the folder) always imported
        self.variants = []         # css: files to pick one from
        self.default_variant = None
        self.zen = False           # works in Zen Browser too
        self.zen_only = False      # and does nothing in Firefox
        self.scripts = []          # js: script file names
        self.kit_dirs = []         # kit: folder names copied into <profile>/chrome/
        self.kit_sheets = {}       # kit: {"userContent.css": [@import lines]}
        self.problems = []
        self._load()

    @property
    def needs_loader(self):
        return self.kind in ("js", "kit")

    # ---- parsing
    def _load(self):
        text = self.readme.read_text(encoding="utf-8") if self.readme.is_file() else ""
        if not text:
            self.problems.append("no README.md")
        lines = text.splitlines()

        h1 = next((l[2:].strip() for l in lines if l.startswith("# ")), None)
        if h1 is None:
            self.problems.append("no '# Title' line")
        else:
            self.name = h1

        self.description = self._first_paragraph(lines)
        if not self.description:
            self.problems.append("no description paragraph under the title")

        needs, category = [], ""
        for line in lines:
            m = ROW_RE.match(line)
            if not m:
                continue
            label, value = m.group(1).strip().lower(), m.group(2)
            if label == "tested on":
                self.tested = strip_md(value)
            elif label == "type":
                self.type = strip_md(value)
            elif label == "author":
                self.author = strip_md(value)
                links = [m.group(2) for m in LINK_RE.finditer(value)]
                self.author_url = links[0] if len(links) == 1 and links[0].startswith("https://") else ""
            elif label in ("requires", "needs", "optional"):
                req, opt = parse_deps(value, all_optional=(label == "optional"))
                self.requires += req
                self.optional += opt
                needs.append(strip_md(value) if label != "optional" else "Optional: " + strip_md(value))
            elif label == "conflicts":
                self.conflicts += mod_links(value)
            elif label == "category":
                category = strip_md(value)
            elif label == "zen":
                self.zen_only = strip_md(value).lower().startswith("only")
                self.zen = self.zen_only or strip_md(value).lower().startswith("yes")
            elif label == "compare":
                self._read_compare(value)
        known = next((c for c in CATEGORIES if c.lower() == category.lower()), None)
        if known:
            self.category = known
        else:
            what = f"'{category}' is not a category" if category else "no **Category** row"
            self.problems.append(f"{what}; use one of: {', '.join(CATEGORIES)}")
        self.needs_text = " · ".join(needs)
        self.requires = list(dict.fromkeys(r for r in self.requires if r != self.id))
        self.optional = [o for o in dict.fromkeys(self.optional) if o != self.id and o not in self.requires]
        self.conflicts = list(dict.fromkeys(c for c in self.conflicts if c != self.id))

        for m in IMAGE_RE.finditer(text):
            src = m.group(2)
            if not src.startswith(("http:", "https:", "data:")) and self._picture(src):
                self.screenshot = self._picture(src)
                break
        if self.screenshot is None:
            shots = sorted(p for p in self.folder.glob("screenshot.*") if p.suffix.lower() in IMAGE_EXT)
            if shots:
                self.screenshot = shots[0].resolve()

        getattr(self, "_files_" + self.kind)(text)
        self._read_settings(lines)

    def _picture(self, src):
        """A picture in the mod's folder. It may not be on disk: the installer's download leaves
        pictures out and the page gets them from GitHub, so the README's word counts."""
        path = (self.folder / src).resolve()
        return path if path.suffix.lower() in IMAGE_EXT and self.folder.resolve() in path.parents else None

    def _read_compare(self, value):
        found = {}
        for m in LINK_RE.finditer(value):
            path = self._picture(m.group(2))
            if path:
                found[path.stem.lower()] = path
        if "before" in found and "after" in found:
            self.compare = {"before": found["before"], "after": found["after"]}
        else:
            self.problems.append("the **Compare** row needs links to before.png and after.png")

    def _read_settings(self, lines):
        section = in_table = False
        for line in lines:
            if line.startswith("## "):
                section = line[3:].strip().lower() == "options"
            if not section or not line.startswith("|"):
                in_table = False
                continue
            cells = table_cells(line)
            if [c.lower() for c in cells] == SETTING_COLUMNS:
                in_table = True
            elif in_table and not re.fullmatch(r"[|\s:-]+", line):
                if len(cells) != len(SETTING_COLUMNS):
                    self.problems.append(f"settings row needs {len(SETTING_COLUMNS)} cells: {line.strip()}")
                    continue
                try:
                    self.settings.append(Setting(self, cells))
                except ValueError as e:
                    self.problems.append(str(e))

    def files_with(self, key):
        """The mod's own CSS or script files that use a setting."""
        rx = re.compile(re.escape(key) + r"(?![a-z0-9-])")
        return [f for f in self.always + self.variants + self.scripts
                if rx.search((self.folder / f).read_text(encoding="utf-8", errors="replace"))]

    def _files_css(self, text):
        self.sheet = "userContent.css" if "usercontent.css" in self.type.lower() else "userChrome.css"
        top = sorted((p.name for p in self.folder.iterdir() if p.is_file() and p.suffix.lower() == ".css"), key=str.lower)
        themes = self.folder / "themes"
        if themes.is_dir():
            self.variants = sorted(("themes/" + p.name for p in themes.iterdir() if p.suffix.lower() == ".css"), key=str.lower)
            self.always = top
        elif len(top) > 1 and PICK_ONE_RE.search(text):
            self.variants = top
        else:
            self.always = top
        if not self.always and not self.variants:
            self.problems.append("no .css files")
        if self.variants:
            self.default_variant = self._pick_default_variant(text)

    def _files_js(self, text):
        self.scripts = sorted((p.name for p in self.folder.iterdir() if p.is_file() and SCRIPT_RE.search(p.name)), key=str.lower)
        if not self.scripts:
            self.problems.append("no .uc.js, .uc.mjs or .sys.mjs files")

    def _files_kit(self, text):
        chrome = self.kit_chrome
        if chrome is None:
            self.problems.append("no profile/chrome/ or chrome/ folder")
            return
        self.kit_dirs = sorted(p.name for p in chrome.iterdir() if p.is_dir())
        for sheet in SHEETS:
            if (chrome / sheet).is_file():
                self.kit_sheets[sheet] = sheet_lines(chrome / sheet)
        if not self.kit_dirs:
            self.problems.append("its chrome folder has no folders to install")

    @property
    def kit_chrome(self):
        for rel in ("profile/chrome", "chrome"):
            if (self.folder / rel).is_dir():
                return self.folder / rel
        return None

    @staticmethod
    def _first_paragraph(lines):
        para, started = [], False
        for line in lines:
            s = line.strip()
            if not started:
                if s.startswith("# "):
                    started = True
                continue
            if not s:
                if para:
                    break
                continue
            if s.startswith(("|", "#", "!", "```", ">")):
                if para:
                    break
                continue
            if s.startswith(("- ", "* ")) and not para:
                break
            para.append(s)
        return strip_md(" ".join(para))

    def variant_labels(self):
        """'themes/theme-one-monokai-lightweight.css' -> 'One monokai lightweight'."""
        stems = [Path(v).stem for v in self.variants]
        prefix = stems[0] if stems else ""
        for s in stems[1:]:
            while not s.startswith(prefix):
                prefix = prefix[:-1]
        labels = {}
        for v, s in zip(self.variants, stems):
            label = s[len(prefix):].strip("-_ ") if len(stems) > 1 else s
            label = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", label).replace("-", " ").replace("_", " ").strip()
            labels[v] = label[:1].upper() + label[1:] if label else "Original"
        return labels

    def _pick_default_variant(self, text):
        """The first style the README names in backticks, else the first one."""
        best, best_pos = None, None
        for v in self.variants:
            pos = text.find("`" + Path(v).name + "`")
            if pos != -1 and (best_pos is None or pos < best_pos):
                best, best_pos = v, pos
        return best or self.variants[0]

    def css_files(self, variant=None):
        """Files (relative to the folder) to import, in order: the chosen style first."""
        chosen = []
        if self.variants:
            chosen = [variant if variant in self.variants else self.default_variant]
        return chosen + self.always

    def to_json(self, repo=REPO):
        def rel(p):
            return p.relative_to(repo).as_posix() if p else None
        return {
            "id": self.id, "kind": self.kind, "name": self.name, "description": self.description,
            "tested": self.tested, "type": self.type, "author": self.author, "authorUrl": self.author_url,
            "category": self.category, "settings": [s.to_json() for s in self.settings],
            "needs": self.needs_text, "needsLoader": self.needs_loader,
            "requires": self.requires, "optional": self.optional, "conflicts": self.conflicts,
            "screenshot": rel(self.screenshot), "readme": rel(self.readme),
            "compare": {k: rel(p) for k, p in self.compare.items()} if self.compare else None,
            "sheet": self.sheet, "scripts": self.scripts, "kitDirs": self.kit_dirs,
            "variants": [{"file": v, "label": l} for v, l in self.variant_labels().items()] if self.variants else [],
            "defaultVariant": self.default_variant, "zen": self.zen, "zenOnly": self.zen_only,
        }


class Catalog:
    def __init__(self, repo=REPO):
        self.repo = Path(repo)
        self.mods = {}
        for kind in KINDS:
            base = self.repo / "mods" / kind
            if not base.is_dir():
                continue
            for folder in sorted(p for p in base.iterdir() if p.is_dir()):
                mod = Mod(kind, folder)
                if mod.id in self.mods:
                    mod.problems.append(f"id clashes with mods/{self.mods[mod.id].kind}/{mod.id}")
                    continue
                self.mods[mod.id] = mod
        # Conflicts work both ways.
        for mod in self.mods.values():
            for other in mod.conflicts:
                if other in self.mods and mod.id not in self.mods[other].conflicts:
                    self.mods[other].conflicts.append(mod.id)

    def __getitem__(self, mod_id):
        return self.mods[mod_id]

    def __contains__(self, mod_id):
        return mod_id in self.mods

    def settings(self):
        """{key: Setting} of every mod."""
        return {s.key: s for m in self.mods.values() for s in m.settings}

    def problems(self):
        """README pattern problems, as 'id: message' lines."""
        out = []
        for mod in self.mods.values():
            out += [f"{mod.id}: {p}" for p in mod.problems]
            for dep in mod.requires + mod.optional + mod.conflicts:
                if dep not in self.mods:
                    out.append(f"{mod.id}: links to '{dep}', which isn't a mod folder under mods/css, mods/js or mods/kits")
        try:
            self.order(self.mods)
        except ValueError as e:
            out.append(str(e))
        return out

    def resolve(self, selected):
        """The selected ids plus everything they require, in load order."""
        wanted, stack = set(), list(selected)
        while stack:
            mod_id = stack.pop()
            if mod_id in wanted or mod_id not in self.mods:
                continue
            wanted.add(mod_id)
            stack += self.mods[mod_id].requires
        return self.order(wanted)

    def order(self, ids):
        """Topological order: a mod's requirements (and optional extras) come first; ties by id."""
        ids = set(ids)
        done, out, visiting = set(), [], []

        def visit(mod_id):
            if mod_id in done:
                return
            if mod_id in visiting:
                cycle = visiting[visiting.index(mod_id):] + [mod_id]
                raise ValueError("dependency cycle: " + " -> ".join(cycle))
            visiting.append(mod_id)
            mod = self.mods[mod_id]
            for dep in sorted(d for d in mod.requires + mod.optional if d in ids and d in self.mods):
                visit(dep)
            visiting.pop()
            done.add(mod_id)
            out.append(mod_id)

        for mod_id in sorted(i for i in ids if i in self.mods):
            visit(mod_id)
        return out

    def conflicts_in(self, ids):
        """Pairs of selected mods that can't be on together."""
        ids = set(ids)
        return sorted({tuple(sorted((a, b))) for a in ids if a in self.mods
                       for b in self.mods[a].conflicts if b in ids})

    def to_json(self):
        return [m.to_json(self.repo) for m in self.mods.values()]


def parse_selection(text):
    """'compact-tabs,tab-throbbers:tab_throbber_green.css' -> (ids, {id: variant})."""
    ids, variants = [], {}
    for item in filter(None, (s.strip() for s in text.split(","))):
        mod_id, _, variant = item.partition(":")
        ids.append(mod_id.strip())
        if variant:
            variants[mod_id.strip()] = variant.strip()
    return ids, variants
