<#
.SYNOPSIS
  Install, update or remove VivaldiFox (Windows).

.DESCRIPTION
  Two things get installed:
    1. The mod itself        -> <profile>\chrome\vivaldifox\        (no admin needed)
    2. The repo's shared loader (..\..\..\loader\install.ps1) -> <profile>\chrome\fmk and
       <firefox>\config.js + defaults\pref (admin needed under Program Files).
       One loader serves every kit in this repo; see loader\README.md.

.EXAMPLE
  .\install.ps1 -ListProfiles
  .\install.ps1 -ProfileDir "$env:APPDATA\Mozilla\Firefox\Profiles\abcd1234.default-release"
  .\install.ps1 -FirefoxDir "C:\Program Files\Firefox Nightly" -ProfileDir <path>
  .\install.ps1 -ProfileDir <path> -CssOnly      # no privileged JS: userChrome.css fallback only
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
if (-not $PSBoundParameters.ContainsKey("FirefoxDir") -and $ProfileDir -like "$env:APPDATA\zen\*") { $FirefoxDir = "$env:ProgramFiles\Zen Browser" }
$Root = Split-Path -Parent $PSScriptRoot
$LoaderDir = Join-Path $Root "..\..\..\loader"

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

if ($ListProfiles -or -not $ProfileDir) {
  Write-Host "Firefox and Zen profiles (pass one as -ProfileDir; about:profiles shows which one is in use):"
  Get-Profiles | ForEach-Object { Write-Host ("  {0,-28} {1}" -f $_.Name, $_.Path) }
  if (-not $ListProfiles) { Write-Host "`nNo -ProfileDir given: nothing was changed." }
  return
}
if (-not (Test-Path $ProfileDir)) { throw "Profile folder not found: $ProfileDir" }

$chrome = Join-Path $ProfileDir "chrome"
$modDst = Join-Path $chrome "vivaldifox"
$fallbackCss = Join-Path $chrome "userChrome.css"
$fallbackMark = "/* vivaldifox-fallback */"

function Clear-StartupCache {
  # Firefox caches autoconfig and chrome scripts; drop the cache so changes load.
  $name = Split-Path $ProfileDir -Leaf
  foreach ($c in @((Join-Path $ProfileDir "startupCache"), "$env:LOCALAPPDATA\Mozilla\Firefox\Profiles\$name\startupCache", "$env:LOCALAPPDATA\zen\Profiles\$name\startupCache")) {
    if (Test-Path $c) { Remove-Item $c -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
}

if ($Uninstall) {
  if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false; Write-Host "Removed $modDst" }
  if ((Test-Path $fallbackCss) -and ((Get-Content $fallbackCss -Raw) -match [regex]::Escape($fallbackMark))) {
    $text = (Get-Content $fallbackCss -Raw) -replace ("(?s)" + [regex]::Escape($fallbackMark) + ".*?/\* vivaldifox-fallback-end \*/\r?\n?"), ""
    if ($text.Trim()) { Set-Content $fallbackCss $text -Encoding utf8 } else { Remove-Item $fallbackCss -Confirm:$false }
    Write-Host "Removed the VivaldiFox section from userChrome.css"
  }
  Clear-StartupCache
  Write-Host "The shared loader was left in place for other kits; ..\..\..\loader\install.ps1 -Uninstall removes it."
  Write-Host "Uninstalled. Your notes/sessions stay in $ProfileDir\vivaldifox-data; vivaldifox.* prefs can be reset in about:config."
  return
}

New-Item -ItemType Directory -Force $chrome | Out-Null

if ($CssOnly) {
  # CSS-only mode: no privileged code at all. A marked section in userChrome.css.
  $css = Get-Content (Join-Path $Root "fallback\userChrome.css") -Raw
  $section = "$fallbackMark`n$css`n/* vivaldifox-fallback-end */`n"
  $existing = if (Test-Path $fallbackCss) { (Get-Content $fallbackCss -Raw) -replace ("(?s)" + [regex]::Escape($fallbackMark) + ".*?/\* vivaldifox-fallback-end \*/\r?\n?"), "" } else { "" }
  Set-Content $fallbackCss ($existing.TrimEnd() + "`n" + $section).TrimStart() -Encoding utf8
  Write-Host "Installed the CSS-only fallback into $fallbackCss"
  Write-Host "Now set toolkit.legacyUserProfileCustomizations.stylesheets = true in about:config and restart Firefox."
  Write-Host "See fallback\user.js for the prefs that switch the CSS-only features on."
  return
}

# 1. The mod (profile).
if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false }
Copy-Item (Join-Path $Root "profile\chrome\vivaldifox") $modDst -Recurse
Write-Host "Installed the mod into $modDst"

# 2. The shared loader: <profile>\chrome\fmk and the autoconfig hook in the Firefox folder
#    (merged with any other autoconfig; older per-kit hooks are cleaned up).
& (Join-Path $LoaderDir "install.ps1") -FirefoxDir $FirefoxDir -ProfileDir $ProfileDir

Write-Host "`nDone. Restart Firefox, then open Tools > VivaldiFox Settings (all features start switched off)."
