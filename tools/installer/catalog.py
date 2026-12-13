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
  first ![](image) / screenshot.* -> screenshot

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
        self.needs_text = ""
        self.requires = []
        self.optional = []
        self.conflicts = []
        self.screenshot = None
        self.sheet = None          # css: userChrome.css | userContent.css
        self.always = []           # css: files (relative to the folder) always imported
        self.variants = []         # css: files to pick one from
        self.default_variant = None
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

        needs = []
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
            elif label in ("requires", "needs", "optional"):
                req, opt = parse_deps(value, all_optional=(label == "optional"))
                self.requires += req
                self.optional += opt
                needs.append(strip_md(value) if label != "optional" else "Optional: " + strip_md(value))
            elif label == "conflicts":
                self.conflicts += mod_links(value)
        self.needs_text = " · ".join(needs)
        self.requires = list(dict.fromkeys(r for r in self.requires if r != self.id))
        self.optional = [o for o in dict.fromkeys(self.optional) if o != self.id and o not in self.requires]
        self.conflicts = list(dict.fromkeys(c for c in self.conflicts if c != self.id))

        for m in IMAGE_RE.finditer(text):
            src = m.group(2)
            # Not checked on disk: the one-line installers' download leaves pictures out (.gitattributes).
            if not src.startswith(("http:", "https:")) and Path(src).suffix.lower() in IMAGE_EXT:
                self.screenshot = (self.folder / src).resolve()
                break
        if self.screenshot is None:
            shots = sorted(p for p in self.folder.glob("screenshot.*") if p.suffix.lower() in IMAGE_EXT)
            if shots:
                self.screenshot = shots[0].resolve()

        getattr(self, "_files_" + self.kind)(text)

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
            "tested": self.tested, "type": self.type, "author": self.author,
            "needs": self.needs_text, "needsLoader": self.needs_loader,
            "requires": self.requires, "optional": self.optional, "conflicts": self.conflicts,
            "screenshot": rel(self.screenshot), "readme": rel(self.readme),
            "sheet": self.sheet, "scripts": self.scripts, "kitDirs": self.kit_dirs,
            "variants": [{"file": v, "label": l} for v, l in self.variant_labels().items()] if self.variants else [],
            "defaultVariant": self.default_variant,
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
