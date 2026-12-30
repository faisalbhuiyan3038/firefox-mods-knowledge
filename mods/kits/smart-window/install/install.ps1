<#
.SYNOPSIS
  Install, update or remove Smart Window for Zen (Windows).

  Two things are installed:
    1. The kit                -> <profile>\chrome\zensmartwindow\        (no admin needed)
    2. The repo's shared loader (..\..\..\loader\install.ps1): <profile>\chrome\fmk plus the
       autoconfig hook in the Zen folder (admin if under Program Files). One loader serves every kit.
.EXAMPLE
  .\install.ps1 -ListProfiles
  .\install.ps1 -ProfileDir "$env:APPDATA\zen\Profiles\abcd1234.Default (release)"
  .\install.ps1 -ZenDir "D:\Zen" -ProfileDir <path>
  .\install.ps1 -ProfileDir <path> -Uninstall
#>
[CmdletBinding()]
param(
  [string]$ZenDir = "$env:ProgramFiles\Zen Browser",
  [string]$ProfileDir,
  [switch]$ListProfiles,
  [switch]$Uninstall
)
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$LoaderDir = Join-Path $Root "..\..\..\loader"

function Get-Profiles {
  $out = @()
  foreach ($base in @("$env:APPDATA\zen")) {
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
  Write-Host "Zen profiles (pass one as -ProfileDir; about:profiles shows which one is in use):"
  Get-Profiles | ForEach-Object { Write-Host ("  {0,-28} {1}" -f $_.Name, $_.Path) }
  if (-not $ListProfiles) { Write-Host "`nNo -ProfileDir given: nothing was changed." }
  return
}
if (-not (Test-Path $ProfileDir)) { throw "Profile folder not found: $ProfileDir" }

$chrome = Join-Path $ProfileDir "chrome"
$modDst = Join-Path $chrome "zensmartwindow"

function Clear-StartupCache {
  # Zen caches chrome scripts; drop the cache so changes load.
  $name = Split-Path $ProfileDir -Leaf
  foreach ($c in @((Join-Path $ProfileDir "startupCache"), "$env:LOCALAPPDATA\zen\Profiles\$name\startupCache")) {
    if (Test-Path $c) { Remove-Item $c -Recurse -Force -Confirm:$false -ErrorAction SilentlyContinue }
  }
}

if ($Uninstall) {
  if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false; Write-Host "Removed $modDst" }
  Clear-StartupCache
  Write-Host "The shared loader was left in place for other kits; ..\..\..\loader\install.ps1 -Uninstall removes it."
  Write-Host "Uninstalled. Your chats and memories stay in the profile."
  return
}

# 1. The kit (profile).
New-Item -ItemType Directory -Force $chrome | Out-Null
if (Test-Path $modDst) { Remove-Item $modDst -Recurse -Force -Confirm:$false }
Copy-Item (Join-Path $Root "profile\chrome\zensmartwindow") $modDst -Recurse
Write-Host "Installed the kit into $modDst"

# 2. The shared loader: <profile>\chrome\fmk and the autoconfig hook in the Zen folder
#    (merged with any other autoconfig; older per-kit hooks are cleaned up).
& (Join-Path $LoaderDir "install.ps1") -FirefoxDir $ZenDir -ProfileDir $ProfileDir

Write-Host "`nDone. Restart Zen, then click the Smart Window switcher at the bottom of the sidebar."
