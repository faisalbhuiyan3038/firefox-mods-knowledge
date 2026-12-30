<#
.SYNOPSIS
  Install, update or remove PiP Plus (Windows).

.DESCRIPTION
  Two things get installed:
    1. The mod itself         -> <profile>\chrome\pipplus\          (no admin needed)
    2. The repo's shared loader (..\..\..\loader\install.ps1) -> <profile>\chrome\fmk and
       <firefox>\config.js + defaults\pref (admin needed under Program Files).
       One loader serves every kit in this repo; see loader\README.md.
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
if (-not $PSBoundParameters.ContainsKey("FirefoxDir") -and $ProfileDir) {
  # The profile records the browser that last used it, wherever Firefox or Zen is installed.
  $compat = Join-Path $ProfileDir "compatibility.ini"
  $last = if (Test-Path $compat) { (Get-Content $compat) -match '^LastPlatformDir=' -replace '^LastPlatformDir=', '' | Select-Object -First 1 }
  if ($last -and (Test-Path $last)) { $FirefoxDir = $last }
  elseif ($ProfileDir -like "$env:APPDATA\zen\*") { $FirefoxDir = "$env:ProgramFiles\Zen Browser" }
}
$Root = Split-Path -Parent $PSScriptRoot
$LoaderDir = Join-Path $Root "..\..\..\loader"
$FallbackBegin = "/* pipplus-fallback */"
$FallbackEnd = "/* pipplus-fallback-end */"

function Get-Profiles {
  $out = @()
  foreach ($base in "$env:APPDATA\Mozilla\Firefox", "$env:APPDATA\zen") {
    $ini = Join-Path $base "profiles.ini"
    if (-not (Test-Path $ini)) { continue }
    $cur = @{}
    foreach ($line in (Get-Content $ini) + "[end]") {
      if ($line -match '^\[') {
        if ($cur.Path) {
          $p = if ($cur.IsRelative -eq "1") { Join-Path $base ($cur.Path -replace '/', '\') } else { $cur.Path }
          $out += [pscustomobject]@{ Name = $cur.Name; Path = $p }
        }
        $cur = @{}
      } elseif ($line -match '^(\w+)=(.*)$') { $cur[$Matches[1]] = $Matches[2] }
    }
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
function Write-Text([string]$Path, [string]$Text) {
  [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false)))
}

if ($ListProfiles -or -not $ProfileDir) {
  Write-Host "Firefox and Zen profiles (pass one as -ProfileDir; about:profiles shows which one is in use):"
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
function Get-FallbackPattern { return "(?s)\n" + [regex]::Escape($FallbackBegin) + ".*?" + [regex]::Escape($FallbackEnd) + "\n" }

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
  foreach ($c in @((Join-Path $ProfileDir "startupCache"), "$env:LOCALAPPDATA\Mozilla\Firefox\Profiles\$name\startupCache", "$env:LOCALAPPDATA\zen\Profiles\$name\startupCache")) {
    if (Test-Path $c) { Remove-Item $c -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
}

if ($Uninstall) {
  if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false; Write-Host "Removed $modDst" }
  Remove-Fallback
  Clear-StartupCache
  Write-Host "The shared loader was left in place for other kits; ..\..\..\loader\install.ps1 -Uninstall removes it."
  Write-Host "Uninstalled. pipplus.* prefs can be reset in about:config; debug reports (if any) are in $ProfileDir\pipplus-debug."
  return
}

New-Item -ItemType Directory -Force $chrome | Out-Null

# The shared loader goes first: <profile>\chrome\fmk and the autoconfig hook in the Firefox or Zen
# folder (merged with any other autoconfig; older per-kit hooks are cleaned up). It stops here
# without admin rights, instead of leaving a restyled player without PiP Plus's buttons.
if (-not $CssOnly) { & (Join-Path $LoaderDir "install.ps1") -FirefoxDir $FirefoxDir -ProfileDir $ProfileDir }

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

# The mod (profile).
if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false }
Copy-Item (Join-Path $Root "profile\chrome\pipplus") $modDst -Recurse
Write-Host "Installed the mod into $modDst"

Clear-StartupCache

Write-Host "`nDone. Restart Firefox and open Picture-in-Picture on any video."
Write-Host "Settings: the gear button in the PiP window, or pipplus.* in about:config."
