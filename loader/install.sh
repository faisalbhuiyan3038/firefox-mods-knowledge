#!/usr/bin/env bash
# Install, update or remove the shared loader (Linux / macOS).
#
#   ./install.sh --firefox <firefox app dir> --profile <profile dir>
#   ./install.sh --firefox <dir> --profile <dir> --uninstall
#
# <firefox app dir> is the folder holding the firefox binary, e.g.
#   Linux:  /usr/lib/firefox   /opt/firefox   ~/firefox
#   macOS:  /Applications/Firefox.app/Contents/Resources
# Flatpak/Snap builds have a read-only application folder; use a tarball build
# from mozilla.org there.
#
# Installs <profile>/chrome/fmk (the loader: kits and uc.js scripts run from
# there) and the autoconfig hook (config.js + defaults/pref/config-prefs.js).
# An existing config.js from another autoconfig is merged, with a backup.
# Older per-kit hooks from this repo (pipplus-begin, vivaldifox-begin, the
# standalone Halo block) are removed. Kit installers call this script.
set -euo pipefail

LOADER="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BEGIN="// >>> fmk-loader-begin"
END="// <<< fmk-loader-end"
FX="" PROFILE="" UNINSTALL=0

while [ $# -gt 0 ]; do
  case "$1" in
    --firefox) FX="$2"; shift 2 ;;
    --profile) PROFILE="$2"; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

[ -n "$PROFILE" ] || { echo "Missing --profile <dir> (see about:profiles in Firefox)." >&2; exit 2; }
[ -d "$PROFILE" ] || { echo "Profile folder not found: $PROFILE" >&2; exit 1; }
[ -n "$FX" ] || { echo "Missing --firefox <firefox app dir>." >&2; exit 2; }
CHROME="$PROFILE/chrome"
PREFDIR="$FX/defaults/pref"

strip_block() { # file begin end -> prints file without the marked block
  awk -v b="$2" -v e="$3" 'index($0,b){skip=1} !skip{print} index($0,e){skip=0}' "$1"
}
# Halo DevTools' standalone hook had no end marker: drop from its header line to
# the closing brace of its try/catch.
strip_halo() {
  awk '/Halo DevTools .*standalone autoconfig loader/{skip=1} !skip{print} skip && /^}[[:space:]]*$/{skip=0}' "$1"
}
# config.js without this repo's hooks (current and legacy).
strip_ours() {
  strip_block "$1" "$BEGIN" "$END" > "$1.s1"
  strip_block "$1.s1" "// >>> vivaldifox-begin" "// <<< vivaldifox-end" > "$1.s2"
  strip_block "$1.s2" "// >>> pipplus-begin" "// <<< pipplus-end" > "$1.s1"
  strip_halo "$1.s1"
  rm -f "$1.s1" "$1.s2"
}
only_comments() { [ -z "$(grep -v '^[[:space:]]*//' "$1" | tr -d '[:space:]')" ]; }

clear_cache() {
  rm -rf "$PROFILE/startupCache" 2>/dev/null || true
  local name; name="$(basename "$PROFILE")"
  rm -rf "$HOME/.cache/mozilla/firefox/$name/startupCache" "$HOME/Library/Caches/Firefox/Profiles/$name/startupCache" 2>/dev/null || true
}

config_name() { # prints "<file name> <1 if another autoconfig names it>"
  for f in "$PREFDIR"/*.js; do
    [ -f "$f" ] || continue
    n="$(sed -n 's/.*pref([[:space:]]*"general\.config\.filename"[[:space:]]*,[[:space:]]*"\([^"]*\)".*/\1/p' "$f" | head -n1)"
    if [ -n "$n" ]; then echo "$n 1"; return; fi
  done
  echo "config.js 0"
}

if [ "$UNINSTALL" = 1 ]; then
  rm -rf "$CHROME/fmk"
  read -r CFG_NAME _ < <(config_name)
  CFG="$FX/$CFG_NAME"
  if [ -f "$CFG" ]; then
    strip_ours "$CFG" > "$CFG.tmp" || { echo "Could not edit $FX (try with sudo)." >&2; exit 1; }
    if only_comments "$CFG.tmp"; then
      rm -f "$CFG" "$CFG.tmp"
      if [ -f "$PREFDIR/config-prefs.js" ] && grep -q "firefox-mods-knowledge autoconfig bootstrap" "$PREFDIR/config-prefs.js"; then rm -f "$PREFDIR/config-prefs.js"; fi
      echo "Removed $CFG (it held only this loader)."
    else
      mv "$CFG.tmp" "$CFG"
      echo "Removed the loader block from $CFG; the other autoconfig in it is untouched."
    fi
  fi
  rm -f "$PREFDIR/fmk-prefs.js"
  clear_cache
  echo "Loader removed. Kit folders in $CHROME stay until you uninstall each kit."
  exit 0
fi

[ -d "$FX" ] || { echo "Firefox folder not found: $FX" >&2; exit 1; }

# 1. The loader (profile).
mkdir -p "$CHROME"
rm -rf "$CHROME/fmk"
cp -R "$LOADER/fmk" "$CHROME/fmk"
echo "Installed the loader into $CHROME/fmk"

# 2. The autoconfig hook (Firefox folder).
if ! mkdir -p "$PREFDIR" 2>/dev/null || ! touch "$PREFDIR/.fmk-write-test" 2>/dev/null; then
  echo "No write access to $FX. Re-run with sudo (the profile part is already installed)." >&2
  exit 1
fi
rm -f "$PREFDIR/.fmk-write-test" "$PREFDIR/vivaldifox-prefs.js" "$PREFDIR/lumen-prefs.js" "$PREFDIR/pipplus-prefs.js"

read -r CFG_NAME HAS_AUTOCONFIG < <(config_name)
HAS_SANDBOX_OFF=0
for f in "$PREFDIR"/*.js; do
  [ -f "$f" ] && grep -Eq 'pref\([[:space:]]*"general\.config\.sandbox_enabled"[[:space:]]*,[[:space:]]*false' "$f" && HAS_SANDBOX_OFF=1
done
CFG="$FX/$CFG_NAME"

if [ -f "$CFG" ]; then
  strip_ours "$CFG" > "$CFG.tmp"
  if only_comments "$CFG.tmp"; then
    cp "$LOADER/config.js" "$CFG"
    echo "Updated $CFG"
  else
    [ -f "$CFG.fmk-backup" ] || { cp "$CFG" "$CFG.fmk-backup"; echo "Existing $CFG_NAME holds another autoconfig. Backup: $CFG_NAME.fmk-backup"; }
    { cat "$CFG.tmp"; tail -n +2 "$LOADER/config.js"; } > "$CFG.new"
    mv "$CFG.new" "$CFG"
    echo "Merged the loader into $CFG"
  fi
  rm -f "$CFG.tmp"
else
  cp "$LOADER/config.js" "$CFG"
  echo "Installed $CFG"
fi
if [ "$HAS_AUTOCONFIG" = 0 ]; then
  cp "$LOADER/config-prefs.js" "$PREFDIR/config-prefs.js"
  echo "Installed defaults/pref/config-prefs.js"
elif [ "$HAS_SANDBOX_OFF" = 0 ]; then
  printf '// firefox-mods-knowledge loader: privileged code needs the autoconfig sandbox off.\npref("general.config.sandbox_enabled", false);\n' > "$PREFDIR/fmk-prefs.js"
  echo "Added defaults/pref/fmk-prefs.js (autoconfig sandbox off)"
fi

clear_cache
echo "Loader ready. uc.js scripts go in $CHROME/JS; restart Firefox to load changes."
