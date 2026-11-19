<#
.SYNOPSIS
  Install, update or remove PiP Plus (Windows).

.DESCRIPTION
  Two things get installed:
    1. The mod itself         -> <profile>\chrome\pipplus\          (no admin needed)
    2. The repo's shared loader (..\..\..\loader\config.js) -> <firefox>\config.js + defaults\pref
       (admin needed under Program Files). One loader serves every kit in this repo.

  The loader is merged, never overwritten: if another loader (fx-autoconfig,
  Sine, an enterprise config...) already owns config.js, the shared block is
  appended between marker comments and a backup is kept. An old per-kit
  "pipplus" block from earlier versions is removed.
  Run once per Firefox install folder (Release, Beta/Developer Edition,
  Nightly, ESR): the hook is per install, the mod is per profile.

.EXAMPLE
  .\install.ps1 -ListProfiles
  .\install.ps1 -ProfileDir "$env:APPDATA\Mozilla\Firefox\Profiles\abcd1234.default-release"
  .\install.ps1 -FirefoxDir "C:\Program Files\Firefox Nightly" -ProfileDir <path>
  .\install.ps1 -ProfileDir <path> -CssOnly      # no privileged JS: userChrome.css restyle only
  .\install.ps1 -ProfileDir <path> -Uninstall
#>
[CmdletBinding()]
param(
  [string]$FirefoxDir = "$env:ProgramFiles\Mozilla Firefox",
  [string]$ProfileDir,
  [switch]$ListProfiles,
  [switch]$CssOnly,
  [switch]$Uninstall
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Begin = "// >>> fmk-loader-begin"   # shared loader: <repo>/loader/config.js
$End = "// <<< fmk-loader-end"
$OldBegin = "// >>> pipplus-begin"  # legacy per-kit hook, removed on install/uninstall
$OldEnd = "// <<< pipplus-end"
$LoaderDir = Join-Path $Root "..\..\..\loader"
$FallbackBegin = "/* pipplus-fallback */"
$FallbackEnd = "/* pipplus-fallback-end */"

function Get-Profiles {
  $base = "$env:APPDATA\Mozilla\Firefox"
  $ini = Join-Path $base "profiles.ini"
  if (-not (Test-Path $ini)) { return @() }
  $out = @(); $cur = @{}
  foreach ($line in (Get-Content $ini) + "[end]") {
    if ($line -match '^\[') {
      if ($cur.Path) {
        $p = if ($cur.IsRelative -eq "1") { Join-Path $base ($cur.Path -replace '/', '\') } else { $cur.Path }
        $out += [pscustomobject]@{ Name = $cur.Name; Path = $p }
      }
      $cur = @{}
    } elseif ($line -match '^(\w+)=(.*)$') { $cur[$Matches[1]] = $Matches[2] }
  }
  return $out
}

# Text helpers that keep a file's BOM (or lack of one) as it was.
function Read-Text([string]$Path) {
  $bytes = [IO.File]::ReadAllBytes($Path)
  $bom = $bytes.Length -ge 3 -and $bytes[0] -eq 0xEF -and $bytes[1] -eq 0xBB -and $bytes[2] -eq 0xBF
  $text = [Text.Encoding]::UTF8.GetString($bytes, $(if ($bom) { 3 } else { 0 }), $bytes.Length - $(if ($bom) { 3 } else { 0 }))
  return [pscustomobject]@{ Text = $text; Bom = $bom }
}
function Write-Text([string]$Path, [string]$Text, [bool]$Bom = $false) {
  [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($Bom)))
}

if ($ListProfiles -or -not $ProfileDir) {
  Write-Host "Firefox profiles (pass one as -ProfileDir; about:profiles shows which one is in use):"
  Get-Profiles | ForEach-Object { Write-Host ("  {0,-28} {1}" -f $_.Name, $_.Path) }
  if (-not $ListProfiles) { Write-Host "`nNo -ProfileDir given: nothing was changed." }
  return
}
if (-not (Test-Path $ProfileDir)) { throw "Profile folder not found: $ProfileDir" }

$chrome = Join-Path $ProfileDir "chrome"
$modDst = Join-Path $chrome "pipplus"
$userChrome = Join-Path $chrome "userChrome.css"

# Install appends "`n<block>`n"; these patterns remove exactly that, so an
# uninstall gives back the file byte for byte.
function Get-BlockPattern([string]$B = $Begin, [string]$E = $End) { return "(?s)\n" + [regex]::Escape($B) + ".*?" + [regex]::Escape($E) + "\n" }
function Get-FallbackPattern { return "(?s)\n" + [regex]::Escape($FallbackBegin) + ".*?" + [regex]::Escape($FallbackEnd) + "\n" }

# Removes only the legacy per-kit hook. The shared loader block stays: other kits may use it,
# and it does nothing once <profile>\chrome\pipplus is gone.
function Remove-Hook {
  if (-not (Test-Path $FirefoxDir)) { return }
  $prefDir = Join-Path $FirefoxDir "defaults\pref"
  foreach ($f in Get-ChildItem $FirefoxDir -Filter "*.js" -File) {
    $file = Read-Text $f.FullName
    if ($file.Text -notmatch [regex]::Escape($OldBegin)) { continue }
    $text = $file.Text -replace (Get-BlockPattern $OldBegin $OldEnd), ""
    # If only the mandatory first-line comment is left, the file was ours alone.
    if (($text -replace '(?m)^\s*//.*$', '').Trim() -eq "") {
      Remove-Item $f.FullName -Confirm:$false
      $ours = Join-Path $prefDir "config-prefs.js"
      if ((Test-Path $ours) -and ((Get-Content $ours -Raw) -match "PiP Plus autoconfig bootstrap")) { Remove-Item $ours -Confirm:$false }
      Write-Host "Removed $($f.Name) (it contained only the PiP Plus hook)."
    } else {
      Write-Text $f.FullName $text $file.Bom
      Write-Host "Removed the PiP Plus block from $($f.Name); the other loaders in it are untouched."
    }
  }
  $extra = Join-Path $prefDir "pipplus-prefs.js"
  if (Test-Path $extra) { Remove-Item $extra -Confirm:$false }
}

function Remove-Fallback {
  if (-not (Test-Path $userChrome)) { return }
  $file = Read-Text $userChrome
  if ($file.Text -notmatch [regex]::Escape($FallbackBegin)) { return }
  $text = $file.Text -replace (Get-FallbackPattern), ""
  if ($text.Trim()) { Write-Text $userChrome $text $file.Bom } else { Remove-Item $userChrome -Confirm:$false }
  Write-Host "Removed the PiP Plus section from userChrome.css"
}

function Clear-StartupCache {
  # Firefox caches autoconfig and chrome scripts; drop the cache so changes load.
  $name = Split-Path $ProfileDir -Leaf
  foreach ($c in @((Join-Path $ProfileDir "startupCache"), "$env:LOCALAPPDATA\Mozilla\Firefox\Profiles\$name\startupCache")) {
    if (Test-Path $c) { Remove-Item $c -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
}

if ($Uninstall) {
  if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false; Write-Host "Removed $modDst" }
  Remove-Fallback
  try { Remove-Hook } catch { Write-Warning "Could not edit $FirefoxDir (run elevated to remove the hook): $($_.Exception.Message)" }
  Clear-StartupCache
  Write-Host "The shared loader in $FirefoxDir\config.js was left in place for other kits; loader\README.md explains how to remove it."
  Write-Host "Uninstalled. pipplus.* prefs can be reset in about:config; debug reports (if any) are in $ProfileDir\pipplus-debug."
  return
}

New-Item -ItemType Directory -Force $chrome | Out-Null

# The CSS-only restyle is installed in both modes: it switches itself off
# whenever the full mod is running, and keeps PiP styled if the loader breaks.
$css = Get-Content (Join-Path $Root "fallback\userChrome.css") -Raw
$section = "$FallbackBegin`n$($css.Trim())`n$FallbackEnd`n"
$existing = if (Test-Path $userChrome) { Read-Text $userChrome } else { [pscustomobject]@{ Text = ""; Bom = $false } }
$rest = $existing.Text -replace (Get-FallbackPattern), ""
Write-Text $userChrome ($rest + "`n" + $section) $existing.Bom
Write-Host "Installed the CSS restyle into $userChrome"

if ($CssOnly) {
  Write-Host "Now set toolkit.legacyUserProfileCustomizations.stylesheets = true in about:config and restart Firefox."
  return
}

# 1. The mod (profile).
if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false }
Copy-Item (Join-Path $Root "profile\chrome\pipplus") $modDst -Recurse
Write-Host "Installed the mod into $modDst"

# 2. The autoconfig hook (Firefox folder).
if (-not (Test-Path (Join-Path $FirefoxDir "firefox.exe"))) { throw "firefox.exe not found in $FirefoxDir (use -FirefoxDir)" }
$prefDir = Join-Path $FirefoxDir "defaults\pref"
try {
  New-Item -ItemType Directory -Force $prefDir | Out-Null
  $probe = Join-Path $prefDir ".pipplus-write-test"; Set-Content $probe "x"; Remove-Item $probe -Confirm:$false
} catch {
  throw "No write access to $FirefoxDir. Re-run this script from an elevated (Administrator) PowerShell. The profile part is already installed."
}

# Is some other autoconfig already set up? Respect its file name.
$cfgName = "config.js"; $hasAutoconfig = $false; $hasSandboxOff = $false
foreach ($f in Get-ChildItem $prefDir -Filter "*.js" -File) {
  $t = Get-Content $f.FullName -Raw
  if ($t -match 'pref\(\s*"general\.config\.filename"\s*,\s*"([^"]+)"') { $cfgName = $Matches[1]; $hasAutoconfig = $true }
  if ($t -match 'pref\(\s*"general\.config\.sandbox_enabled"\s*,\s*false') { $hasSandboxOff = $true }
}
$cfg = Join-Path $FirefoxDir $cfgName
$ourBlock = ((Get-Content (Join-Path $LoaderDir "config.js") -Raw) -split "`r?`n" | Select-Object -Skip 1) -join "`n"

if (Test-Path $cfg) {
  $file = Read-Text $cfg
  $text = $file.Text -replace (Get-BlockPattern $OldBegin $OldEnd), ""
  if ($text -match [regex]::Escape($Begin)) {
    $text = $text -replace (Get-BlockPattern), ""
  } else {
    Copy-Item $cfg "$cfg.pipplus-backup" -Force
    Write-Host "Existing $cfgName found (another loader). Backup: $cfgName.pipplus-backup"
  }
  Write-Text $cfg ($text + "`n" + $ourBlock.Trim() + "`n") $file.Bom
  Write-Host "Merged the shared loader into $cfg"
} else {
  Copy-Item (Join-Path $LoaderDir "config.js") $cfg
  Write-Host "Installed $cfg"
}
if (-not $hasAutoconfig) {
  Copy-Item (Join-Path $LoaderDir "config-prefs.js") (Join-Path $prefDir "config-prefs.js")
  Write-Host "Installed defaults\pref\config-prefs.js"
} elseif (-not $hasSandboxOff) {
  Write-Text (Join-Path $prefDir "pipplus-prefs.js") "// PiP Plus: privileged loader code needs the autoconfig sandbox off.`npref(`"general.config.sandbox_enabled`", false);`n"
  Write-Host "Added defaults\pref\pipplus-prefs.js (autoconfig sandbox off)"
}

Clear-StartupCache
Write-Host "`nDone. Restart Firefox and open Picture-in-Picture on any video."
Write-Host "Settings: the gear button in the PiP window, or pipplus.* in about:config."
