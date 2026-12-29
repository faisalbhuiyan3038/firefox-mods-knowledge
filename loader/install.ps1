<#
.SYNOPSIS
  Install, update or remove the shared loader (Windows).

.DESCRIPTION
  Two things get installed:
    1. The loader itself  -> <profile>\chrome\fmk\     (no admin needed; kits and uc.js run from here)
    2. The autoconfig hook -> <firefox>\config.js + defaults\pref\config-prefs.js
                              (admin needed under Program Files)

  The hook is merged, never overwritten: if another autoconfig (Sine, an enterprise config...)
  already owns config.js, the shared block is appended between marker comments and a backup is
  kept. Older per-kit hooks from this repo (the standalone Halo block, pipplus-begin,
  vivaldifox-begin) are removed, since this loader boots those kits too.

  Kit installers (mods\kits\*\install*) call this script; run it on its own to use only uc.js
  scripts (put them in <profile>\chrome\JS\).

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
if (-not $PSBoundParameters.ContainsKey("FirefoxDir") -and $ProfileDir -like "$env:APPDATA\zen\*") { $FirefoxDir = "$env:ProgramFiles\Zen Browser" }
$LoaderDir = $PSScriptRoot
$Begin = "// >>> fmk-loader-begin"
$End = "// <<< fmk-loader-end"
# Hooks that earlier versions of this repo's kits wrote, all replaced by the shared block.
$LegacyBlocks = @(
  @("// >>> vivaldifox-begin", "// <<< vivaldifox-end"),
  @("// >>> pipplus-begin", "// <<< pipplus-end")
)
# Halo DevTools' standalone loader had no end marker; match its exact shape.
$LegacyHalo = '(?s)//\s*Halo DevTools [^\r\n]{0,16}standalone autoconfig loader\.[^\r\n]*\r?\n.*?ChromeUtils\.importESModule\("chrome://halo/content/halo\.sys\.mjs"\);.*?Cu\.reportError\(e\);\s*\r?\n\}\r?\n?'
$LegacyPrefFiles = @("vivaldifox-prefs.js", "lumen-prefs.js", "pipplus-prefs.js")
$PrefFile = "fmk-prefs.js"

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

# Firefox needs config.js to start with "//", so write UTF-8 without a BOM (Windows PowerShell 5.1
# Set-Content -Encoding utf8 adds one) and read as UTF-8 (Get-Content defaults to ANSI).
function Read-Text([string]$Path) { $t = [IO.File]::ReadAllText($Path, [Text.Encoding]::UTF8); return $t.TrimStart([char]0xFEFF) }
function Write-Text([string]$Path, [string]$Text) { [IO.File]::WriteAllText($Path, $Text, (New-Object Text.UTF8Encoding($false))) }
function Get-BlockPattern([string]$B, [string]$E) { return "(?s)\r?\n?" + [regex]::Escape($B) + ".*?" + [regex]::Escape($E) + "\r?\n?" }

# config.js text without our block and without any legacy hook from this repo.
function Remove-OurBlocks([string]$Text) {
  $Text = $Text -replace (Get-BlockPattern $Begin $End), "`n"
  foreach ($b in $LegacyBlocks) { $Text = $Text -replace (Get-BlockPattern $b[0] $b[1]), "`n" }
  return $Text -replace $LegacyHalo, ""
}
# True when nothing but comments is left, i.e. the file held only this repo's hooks.
function Test-OnlyComments([string]$Text) { return (($Text -replace '(?m)^\s*//.*$', '').Trim() -eq "") }

function Clear-StartupCache {
  # Firefox caches autoconfig and chrome scripts; drop the cache so changes load.
  $name = Split-Path $ProfileDir -Leaf
  foreach ($c in @((Join-Path $ProfileDir "startupCache"), "$env:LOCALAPPDATA\Mozilla\Firefox\Profiles\$name\startupCache", "$env:LOCALAPPDATA\zen\Profiles\$name\startupCache")) {
    if (Test-Path $c) { Remove-Item $c -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
}

# The autoconfig file name: another autoconfig's choice wins, ours is config.js.
function Get-ConfigName([string]$PrefDir) {
  foreach ($f in Get-ChildItem $PrefDir -Filter "*.js" -File -ErrorAction SilentlyContinue) {
    if ((Read-Text $f.FullName) -match 'pref\(\s*"general\.config\.filename"\s*,\s*"([^"]+)"') { return @($Matches[1], $true) }
  }
  return @("config.js", $false)
}

if ($ListProfiles -or -not $ProfileDir) {
  Write-Host "Firefox and Zen profiles (pass one as -ProfileDir; about:profiles shows which one is in use):"
  Get-Profiles | ForEach-Object { Write-Host ("  {0,-28} {1}" -f $_.Name, $_.Path) }
  if (-not $ListProfiles) { Write-Host "`nNo -ProfileDir given: nothing was changed." }
  return
}
if (-not (Test-Path $ProfileDir)) { throw "Profile folder not found: $ProfileDir" }
$chrome = Join-Path $ProfileDir "chrome"
$fmkDst = Join-Path $chrome "fmk"
$prefDir = Join-Path $FirefoxDir "defaults\pref"

if ($Uninstall) {
  if (Test-Path $fmkDst) { Remove-Item $fmkDst -Recurse -Force -Confirm:$false; Write-Host "Removed $fmkDst" }
  try {
    $cfg = Join-Path $FirefoxDir (Get-ConfigName $prefDir)[0]
    if (Test-Path $cfg) {
      $text = Remove-OurBlocks (Read-Text $cfg)
      if (Test-OnlyComments $text) {
        Remove-Item $cfg -Confirm:$false
        $ours = Join-Path $prefDir "config-prefs.js"
        if ((Test-Path $ours) -and ((Read-Text $ours) -match "firefox-mods-knowledge autoconfig bootstrap")) { Remove-Item $ours -Confirm:$false }
        Write-Host "Removed $cfg (it held only this loader)."
      } else {
        Write-Text $cfg ($text.TrimEnd() + "`n")
        Write-Host "Removed the loader block from $cfg; the other autoconfig in it is untouched."
      }
    }
    $extra = Join-Path $prefDir $PrefFile
    if (Test-Path $extra) { Remove-Item $extra -Confirm:$false }
  } catch {
    Write-Warning "Could not edit $FirefoxDir (run elevated to remove the hook): $($_.Exception.Message)"
  }
  Clear-StartupCache
  Write-Host "Loader removed. Kit folders in $chrome stay until you uninstall each kit."
  return
}

# 1. The loader (profile).
New-Item -ItemType Directory -Force $chrome | Out-Null
if (Test-Path $fmkDst) { Remove-Item $fmkDst -Recurse -Force -Confirm:$false }
Copy-Item (Join-Path $LoaderDir "fmk") $fmkDst -Recurse
Write-Host "Installed the loader into $fmkDst"

# 2. The autoconfig hook (Firefox folder).
if (-not ((Test-Path (Join-Path $FirefoxDir "firefox.exe")) -or (Test-Path (Join-Path $FirefoxDir "zen.exe")))) { throw "Neither firefox.exe nor zen.exe is in $FirefoxDir (use -FirefoxDir)" }
try {
  New-Item -ItemType Directory -Force $prefDir | Out-Null
  $probe = Join-Path $prefDir ".fmk-write-test"; Set-Content $probe "x"; Remove-Item $probe -Confirm:$false
} catch {
  throw "No write access to $FirefoxDir. Re-run from an elevated (Administrator) PowerShell. The profile part is already installed."
}
foreach ($f in $LegacyPrefFiles) {
  $p = Join-Path $prefDir $f
  if (Test-Path $p) { Remove-Item $p -Confirm:$false }
}

$cfgName, $hasAutoconfig = Get-ConfigName $prefDir
$hasSandboxOff = @(Get-ChildItem $prefDir -Filter "*.js" -File | Where-Object { (Read-Text $_.FullName) -match 'pref\(\s*"general\.config\.sandbox_enabled"\s*,\s*false' }).Count -gt 0
$cfg = Join-Path $FirefoxDir $cfgName
$hook = Read-Text (Join-Path $LoaderDir "config.js")
$block = ($hook -split "`r?`n" | Select-Object -Skip 1) -join "`n"

if (Test-Path $cfg) {
  $original = Read-Text $cfg
  $rest = Remove-OurBlocks $original
  if (Test-OnlyComments $rest) {
    Write-Text $cfg $hook
    Write-Host "Updated $cfg"
  } else {
    if (-not (Test-Path "$cfg.fmk-backup")) { Copy-Item $cfg "$cfg.fmk-backup" -Force; Write-Host "Existing $cfgName holds another autoconfig. Backup: $cfgName.fmk-backup" }
    Write-Text $cfg ($rest.TrimEnd() + "`n" + $block.Trim() + "`n")
    Write-Host "Merged the loader into $cfg"
  }
} else {
  Write-Text $cfg $hook
  Write-Host "Installed $cfg"
}
if (-not $hasAutoconfig) {
  Copy-Item (Join-Path $LoaderDir "config-prefs.js") (Join-Path $prefDir "config-prefs.js")
  Write-Host "Installed defaults\pref\config-prefs.js"
} elseif (-not $hasSandboxOff) {
  Write-Text (Join-Path $prefDir $PrefFile) "// firefox-mods-knowledge loader: privileged code needs the autoconfig sandbox off.`npref(`"general.config.sandbox_enabled`", false);`n"
  Write-Host "Added defaults\pref\$PrefFile (autoconfig sandbox off)"
}

Clear-StartupCache
Write-Host "Loader ready. uc.js scripts go in $chrome\JS; restart Firefox to load changes."
