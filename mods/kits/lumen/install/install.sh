#!/bin/sh
# Install, update or remove Lumen (Linux / macOS).
#
#   install/install.sh --firefox <dir with defaults/> --profile <profile dir>
#   install/install.sh --profile <profile dir> --uninstall
#
# Installs <profile>/chrome/lumen and the repo's shared loader (loader/config.js)
# into the Firefox folder. An existing config.js is backed up and the loader
# block merged in; if it is already there (VivaldiFox, PiP Plus) it is refreshed.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOADER="$ROOT/../../../loader"
BEGIN="// >>> fmk-loader-begin"
END="// <<< fmk-loader-end"
FX="" PROFILE="" UNINSTALL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --firefox) FX="$2"; shift 2 ;;
    --profile) PROFILE="$2"; shift 2 ;;
    --uninstall) UNINSTALL=1; shift ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
[ -n "$PROFILE" ] && [ -d "$PROFILE" ] || { echo "Pass --profile <existing profile folder> (see about:profiles)." >&2; exit 2; }
CHROME="$PROFILE/chrome"
clear_cache() { rm -rf "$PROFILE/startupCache" "$HOME/.cache/mozilla/firefox/$(basename "$PROFILE")/startupCache" 2>/dev/null || true; }

if [ "$UNINSTALL" = 1 ]; then
  rm -rf "$CHROME/lumen"
  clear_cache
  echo "Removed $CHROME/lumen. The shared loader was left in place for other kits (see loader/README.md)."
  echo "The tab archive stays in $PROFILE/lumen; lumen.* prefs can be reset in about:config."
  exit 0
fi

mkdir -p "$CHROME"
rm -rf "$CHROME/lumen"
cp -R "$ROOT/profile/chrome/lumen" "$CHROME/lumen"
echo "Installed the kit into $CHROME/lumen"

[ -n "$FX" ] && [ -d "$FX" ] || { echo "Pass --firefox <Firefox folder that contains defaults/>." >&2; exit 2; }
PREFDIR="$FX/defaults/pref"
if ! mkdir -p "$PREFDIR" 2>/dev/null || ! touch "$PREFDIR/.lumen-write-test" 2>/dev/null; then
  echo "No write access to $FX. Re-run with sudo. The profile part is already installed." >&2; exit 1
fi
rm -f "$PREFDIR/.lumen-write-test"

CFG_NAME=config.js HAS_AUTOCONFIG=0 HAS_SANDBOX_OFF=0
for f in "$PREFDIR"/*.js; do
  [ -f "$f" ] || continue
  n=$(sed -n 's/.*pref(\s*"general\.config\.filename"\s*,\s*"\([^"]*\)".*/\1/p' "$f" | head -n1)
  [ -n "$n" ] && { CFG_NAME=$n; HAS_AUTOCONFIG=1; }
  grep -q 'general\.config\.sandbox_enabled"[[:space:]]*,[[:space:]]*false' "$f" && HAS_SANDBOX_OFF=1
done
CFG="$FX/$CFG_NAME"
BLOCK=$(tail -n +2 "$LOADER/config.js")
if [ -f "$CFG" ]; then
  if grep -qF "$BEGIN" "$CFG"; then
    # Drop the old block (from BEGIN to END) before appending the current one.
    awk -v b="$BEGIN" -v e="$END" 'index($0,b){skip=1} !skip{print} index($0,e){skip=0}' "$CFG" > "$CFG.tmp" && mv "$CFG.tmp" "$CFG"
  else
    cp "$CFG" "$CFG.lumen-backup"
    echo "Existing $CFG_NAME found (another loader). Backup: $CFG_NAME.lumen-backup"
  fi
  printf '\n%s\n' "$BLOCK" >> "$CFG"
  echo "Merged the shared loader into $CFG"
else
  cp "$LOADER/config.js" "$CFG"
  echo "Installed $CFG"
fi
if [ "$HAS_AUTOCONFIG" = 0 ]; then
  cp "$LOADER/config-prefs.js" "$PREFDIR/config-prefs.js"
  echo "Installed defaults/pref/config-prefs.js"
elif [ "$HAS_SANDBOX_OFF" = 0 ]; then
  printf '// Lumen: privileged loader code needs the autoconfig sandbox off.\npref("general.config.sandbox_enabled", false);\n' > "$PREFDIR/lumen-prefs.js"
  echo "Added defaults/pref/lumen-prefs.js (autoconfig sandbox off)"
fi
clear_cache
echo "Done. Restart Firefox, then open Tools > Lumen Settings (every module starts switched off)."
