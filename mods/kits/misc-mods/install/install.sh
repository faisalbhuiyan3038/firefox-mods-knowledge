#!/bin/sh
# Install, update or remove Misc Mods (Linux / macOS).
#
#   install/install.sh --firefox <dir with defaults/> --profile <profile dir>
#   install/install.sh --profile <profile dir> --uninstall
#
# Installs <profile>/chrome/miscmods, then runs the repo's shared loader installer
# (../../../loader/install.sh), which every kit shares.
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
LOADER="$ROOT/../../../loader"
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
  rm -rf "$CHROME/miscmods"
  clear_cache
  echo "Removed $CHROME/miscmods. The shared loader was left in place for other kits; ../../../loader/install.sh --uninstall removes it."
  echo "Your Firefox Lock password and miscmods.* prefs can be reset in about:config."
  exit 0
fi

mkdir -p "$CHROME"
rm -rf "$CHROME/miscmods"
cp -R "$ROOT/profile/chrome/miscmods" "$CHROME/miscmods"
echo "Installed the kit into $CHROME/miscmods"

[ -n "$FX" ] && [ -d "$FX" ] || { echo "Pass --firefox <Firefox folder that contains defaults/>." >&2; exit 2; }
# The shared loader: <profile>/chrome/fmk and the autoconfig hook in the Firefox folder
# (merged with any other autoconfig; older per-kit hooks are cleaned up).
"$LOADER/install.sh" --firefox "$FX" --profile "$PROFILE"
echo "Done. Restart Firefox, then open Tools > Misc Mods Settings (every mod starts switched off)."
