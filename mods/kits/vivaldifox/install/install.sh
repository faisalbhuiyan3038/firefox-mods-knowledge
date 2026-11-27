#!/usr/bin/env bash
# Install, update or remove VivaldiFox (Linux / macOS).
#
#   ./install.sh --firefox <firefox app dir> --profile <profile dir>
#   ./install.sh --profile <profile dir> --css-only
#   ./install.sh --firefox <dir> --profile <dir> --uninstall
#
# <firefox app dir> is the folder holding the firefox binary, e.g.
#   Linux:  /usr/lib/firefox   /opt/firefox   ~/firefox
#   macOS:  /Applications/Firefox.app/Contents/Resources
# Flatpak/Snap builds have a read-only application folder: use --css-only
# there, or a tarball build from mozilla.org.
# The repo's shared loader (../../../loader/install.sh) is installed with it;
# every kit shares that one loader.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
LOADER="$ROOT/../../../loader"
FX="" PROFILE="" CSS_ONLY=0 UNINSTALL=0

while [ $# -gt 0 ]; do
  case "$1" in
    --firefox) FX="$2"; shift 2 ;;
    --profile) PROFILE="$2"; shift 2 ;;
    --css-only) CSS_ONLY=1; shift ;;
    --uninstall) UNINSTALL=1; shift ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done

[ -n "$PROFILE" ] || { echo "Missing --profile <dir> (see about:profiles in Firefox)." >&2; exit 2; }
[ -d "$PROFILE" ] || { echo "Profile folder not found: $PROFILE" >&2; exit 1; }
CHROME="$PROFILE/chrome"
MARK="/* vivaldifox-fallback */"
MARK_END="/* vivaldifox-fallback-end */"

strip_block() { # file begin end -> prints file without the marked block
  awk -v b="$2" -v e="$3" 'index($0,b){skip=1} !skip{print} index($0,e){skip=0}' "$1"
}

clear_cache() {
  rm -rf "$PROFILE/startupCache" 2>/dev/null || true
  local name; name="$(basename "$PROFILE")"
  rm -rf "$HOME/.cache/mozilla/firefox/$name/startupCache" "$HOME/Library/Caches/Firefox/Profiles/$name/startupCache" 2>/dev/null || true
}

if [ "$UNINSTALL" = 1 ]; then
  rm -rf "$CHROME/vivaldifox"
  if [ -f "$CHROME/userChrome.css" ] && grep -qF "$MARK" "$CHROME/userChrome.css"; then
    strip_block "$CHROME/userChrome.css" "$MARK" "$MARK_END" > "$CHROME/userChrome.css.tmp"
    if [ -s "$CHROME/userChrome.css.tmp" ] && [ -n "$(tr -d '[:space:]' < "$CHROME/userChrome.css.tmp")" ]; then mv "$CHROME/userChrome.css.tmp" "$CHROME/userChrome.css"; else rm -f "$CHROME/userChrome.css" "$CHROME/userChrome.css.tmp"; fi
  fi
  clear_cache
  echo "The shared loader was left in place for other kits; ../../../loader/install.sh --uninstall removes it."
  echo "Uninstalled. Notes/sessions stay in $PROFILE/vivaldifox-data."
  exit 0
fi

mkdir -p "$CHROME"

if [ "$CSS_ONLY" = 1 ]; then
  existing=""
  [ -f "$CHROME/userChrome.css" ] && existing="$(strip_block "$CHROME/userChrome.css" "$MARK" "$MARK_END")"
  { [ -n "$existing" ] && printf '%s\n' "$existing"; printf '%s\n' "$MARK"; cat "$ROOT/fallback/userChrome.css"; printf '%s\n' "$MARK_END"; } > "$CHROME/userChrome.css.new"
  mv "$CHROME/userChrome.css.new" "$CHROME/userChrome.css"
  echo "Installed the CSS-only fallback into $CHROME/userChrome.css"
  echo "Set toolkit.legacyUserProfileCustomizations.stylesheets = true in about:config and restart Firefox."
  echo "See fallback/user.js for the prefs that switch the CSS-only features on."
  exit 0
fi

[ -n "$FX" ] || { echo "Missing --firefox <firefox app dir>." >&2; exit 2; }
[ -d "$FX" ] || { echo "Firefox folder not found: $FX" >&2; exit 1; }

rm -rf "$CHROME/vivaldifox"
cp -R "$ROOT/profile/chrome/vivaldifox" "$CHROME/vivaldifox"
echo "Installed the mod into $CHROME/vivaldifox"

# The shared loader: <profile>/chrome/fmk and the autoconfig hook in the Firefox folder
# (merged with any other autoconfig; older per-kit hooks are cleaned up).
"$LOADER/install.sh" --firefox "$FX" --profile "$PROFILE"
echo
echo "Done. Restart Firefox, then open Tools > VivaldiFox Settings (all features start switched off)."
