<#
.SYNOPSIS
  Install, update or remove Lumen (Windows).

  Two things are installed:
    1. The kit                -> <profile>\chrome\lumen\        (no admin needed)
    2. The repo's shared loader (loader\config.js) in the Firefox folder (admin if under Program Files).
       An existing config.js is backed up and the loader block is merged in; if the block is
       already there (VivaldiFox, PiP Plus), it is just refreshed.
.EXAMPLE
  .\install.ps1 -ListProfiles
  .\install.ps1 -ProfileDir "$env:APPDATA\Mozilla\Firefox\Profiles\abcd1234.default-release"
  .\install.ps1 -FirefoxDir "C:\Program Files\Firefox Nightly" -ProfileDir <path>
  .\install.ps1 -ProfileDir <path> -Uninstall
#>
[CmdletBinding()]
param(
  [string]$FirefoxDir = "$env:ProgramFiles\Mozilla Firefox",
  [string]$ProfileDir,
  [switch]$ListProfiles,
  [switch]$Uninstall
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$Begin = "// >>> fmk-loader-begin"
$End = "// <<< fmk-loader-end"
$LoaderDir = Join-Path $Root "..\..\..\loader"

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

# Firefox needs config.js to start with "//", so write UTF-8 without a BOM (Windows PowerShell 5.1
# Set-Content -Encoding utf8 adds one) and read as UTF-8 (Get-Content defaults to ANSI).
function Read-Text([string]$Path) { $t = [IO.File]::ReadAllText($Path, [Text.Encoding]::UTF8); return $t.TrimStart([char]0xFEFF) }
function Write-Text([string]$Path, [string]$Text) { [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false))) }

if ($ListProfiles -or -not $ProfileDir) {
  Write-Host "Firefox profiles (pass one as -ProfileDir; about:profiles shows which one is in use):"
  Get-Profiles | ForEach-Object { Write-Host ("  {0,-28} {1}" -f $_.Name, $_.Path) }
  if (-not $ListProfiles) { Write-Host "`nNo -ProfileDir given: nothing was changed." }
  return
}
if (-not (Test-Path $ProfileDir)) { throw "Profile folder not found: $ProfileDir" }

$chrome = Join-Path $ProfileDir "chrome"
$modDst = Join-Path $chrome "lumen"

function Clear-StartupCache {
  # Firefox caches chrome scripts; drop the cache so changes load.
  $name = Split-Path $ProfileDir -Leaf
  foreach ($c in @((Join-Path $ProfileDir "startupCache"), "$env:LOCALAPPDATA\Mozilla\Firefox\Profiles\$name\startupCache")) {
    if (Test-Path $c) { Remove-Item $c -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
}

if ($Uninstall) {
  if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false; Write-Host "Removed $modDst" }
  Clear-StartupCache
  Write-Host "The shared loader in $FirefoxDir was left in place for other kits; loader\README.md explains how to remove it."
  Write-Host "Uninstalled. The tab archive stays in $ProfileDir\lumen; lumen.* prefs can be reset in about:config."
  return
}

# 1. The kit (profile).
New-Item -ItemType Directory -Force $chrome | Out-Null
if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false }
Copy-Item (Join-Path $Root "profile\chrome\lumen") $modDst -Recurse
Write-Host "Installed the kit into $modDst"

# 2. The shared loader (Firefox folder).
if (-not (Test-Path (Join-Path $FirefoxDir "firefox.exe"))) { throw "firefox.exe not found in $FirefoxDir (use -FirefoxDir)" }
$prefDir = Join-Path $FirefoxDir "defaults\pref"
try {
  New-Item -ItemType Directory -Force $prefDir | Out-Null
  $probe = Join-Path $prefDir ".lumen-write-test"; Set-Content $probe "x"; Remove-Item $probe -Confirm:$false
} catch {
  throw "No write access to $FirefoxDir. Re-run from an elevated (Administrator) PowerShell. The profile part is already installed."
}

# Respect another autoconfig's file name if one is set up.
$cfgName = "config.js"; $hasAutoconfig = $false; $hasSandboxOff = $false
foreach ($f in Get-ChildItem $prefDir -Filter "*.js" -File) {
  $t = Read-Text $f.FullName
  if ($t -match 'pref\(\s*"general\.config\.filename"\s*,\s*"([^"]+)"') { $cfgName = $Matches[1]; $hasAutoconfig = $true }
  if ($t -match 'pref\(\s*"general\.config\.sandbox_enabled"\s*,\s*false') { $hasSandboxOff = $true }
}
$cfg = Join-Path $FirefoxDir $cfgName
$block = ((Read-Text (Join-Path $LoaderDir "config.js")) -split "`r?`n" | Select-Object -Skip 1) -join "`n"
$pattern = "(?s)\r?\n?" + [regex]::Escape($Begin) + ".*?" + [regex]::Escape($End) + "\r?\n?"

if (Test-Path $cfg) {
  $text = Read-Text $cfg
  if ($text -match [regex]::Escape($Begin)) {
    $text = $text -replace $pattern, "`n"
  } else {
    Copy-Item $cfg "$cfg.lumen-backup" -Force
    Write-Host "Existing $cfgName found (another loader). Backup: $cfgName.lumen-backup"
  }
  Write-Text $cfg ($text.TrimEnd() + "`n" + $block.Trim() + "`n")
  Write-Host "Merged the shared loader into $cfg"
} else {
  Copy-Item (Join-Path $LoaderDir "config.js") $cfg
  Write-Host "Installed $cfg"
}
if (-not $hasAutoconfig) {
  Copy-Item (Join-Path $LoaderDir "config-prefs.js") (Join-Path $prefDir "config-prefs.js")
  Write-Host "Installed defaults\pref\config-prefs.js"
} elseif (-not $hasSandboxOff) {
  Write-Text (Join-Path $prefDir "lumen-prefs.js") "// Lumen: privileged loader code needs the autoconfig sandbox off.`npref(`"general.config.sandbox_enabled`", false);"
  Write-Host "Added defaults\pref\lumen-prefs.js (autoconfig sandbox off)"
}

Clear-StartupCache
Write-Host "`nDone. Restart Firefox, then open Tools > Lumen Settings (every module starts switched off)."
