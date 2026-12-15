# Firefox Mods installer for Windows.
#
#   irm https://raw.githubusercontent.com/faisalbhuiyan3038/firefox-mods-knowledge/main/install.ps1 | iex
#
# What it does, and nothing more:
#   1. Downloads this project (the latest release, or main if there is none) into
#      %LOCALAPPDATA%\firefox-mods.
#   2. Finds Python 3.8+; if there is none, downloads the official "embeddable" Python
#      from python.org into that same folder (no installer, no admin rights, nothing
#      changed on the system).
#   3. Opens the Firefox Mods page in your web browser, where you pick mods.
#   4. Offers a "Firefox Mods" Start menu shortcut, so next time you don't need this command.
# Remove everything later by deleting that folder (and the shortcut).
#
# Optional settings (environment variables):
#   FIREFOX_MODS_REF=main         use a branch or tag instead of the latest release
#   FIREFOX_MODS_SOURCE=<path>    use a local copy of the project or a .zip of it (for testing)
#   FIREFOX_MODS_HOME=<folder>    keep everything in another folder
#   FIREFOX_MODS_NO_UI=1          set up only, don't open the page
#   FIREFOX_MODS_NO_SHORTCUT=1    don't offer a shortcut
#   FIREFOX_MODS_PRIVATE_PYTHON=1 ignore installed Python and use the private copy (for testing)

& {
    $ErrorActionPreference = 'Stop'
    $ProgressPreference = 'SilentlyContinue'   # makes downloads far faster in Windows PowerShell

    $Repo = 'faisalbhuiyan3038/firefox-mods-knowledge'
    $ScriptUrl = "https://raw.githubusercontent.com/$Repo/main/install.ps1"
    $PyVersion = '3.12.8'                      # python.org embeddable build, used only if Python is missing
    $PyStandalone = 'https://github.com/astral-sh/python-build-standalone/releases/download/20241016/cpython-3.12.7%2B20241016-x86_64-pc-windows-msvc-install_only.tar.gz'

    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    } catch { }

    function Say($text) { Write-Host $text }
    function Step($text) { Write-Host ''; Write-Host "==> $text" -ForegroundColor Cyan }
    function Fail($text) {
        Write-Host ''
        Write-Host "Sorry, that did not work: $text" -ForegroundColor Red
        throw 'FirefoxModsInstallFailed'
    }

    function Test-Interactive {
        try {
            return ($Host.Name -eq 'ConsoleHost') -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected
        } catch { return $false }
    }

    # Windows 10 1803+ has curl.exe and tar.exe built in: both are much faster than
    # Invoke-WebRequest and Expand-Archive. The cmdlets are the fallback.
    $Curl = Join-Path $env:SystemRoot 'System32\curl.exe'
    $Tar = Join-Path $env:SystemRoot 'System32\tar.exe'
    $HaveCurl = Test-Path $Curl
    $HaveTar = Test-Path $Tar

    function Get-File($url, $dest) {
        if ($HaveCurl) {
            & $Curl -fsSL --retry 2 -o $dest $url
            if ($LASTEXITCODE -ne 0) { throw "Download failed (curl exit code $LASTEXITCODE): $url" }
        } else {
            Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
        }
    }

    function Get-Text($url, $accept) {
        if ($HaveCurl) {
            $text = & $Curl -fsL -H "Accept: $accept" $url
            if ($LASTEXITCODE -ne 0) { throw "Request failed (curl exit code $LASTEXITCODE): $url" }
            return ($text -join "`n")
        }
        $content = (Invoke-WebRequest -Uri $url -Headers @{ Accept = $accept } -UseBasicParsing).Content
        # Windows PowerShell hands back an unfamiliar content type (GitHub's sha answer) as bytes.
        if ($content -is [byte[]]) { $content = [Text.Encoding]::UTF8.GetString($content) }
        return [string]$content
    }

    function Expand-Project($archive, $dest) {
        if ($HaveTar) {
            & $Tar -xf $archive -C $dest   # reads zip and tar.gz alike
            if ($LASTEXITCODE -ne 0) { throw "Couldn't unpack the download (tar exit code $LASTEXITCODE)." }
        } else {
            Expand-Archive -LiteralPath $archive -DestinationPath $dest -Force
        }
    }

    # ------------------------------------------------------------ the project files

    function Get-LatestRelease {
        try {
            $r = Invoke-RestMethod -Uri "https://api.github.com/repos/$Repo/releases/latest" -UseBasicParsing
            return [string]$r.tag_name
        } catch { return '' }
    }

    # The commit a branch or tag points at now, or '' if GitHub can't be asked.
    function Get-RemoteCommit($ref) {
        try {
            $sha = (Get-Text "https://api.github.com/repos/$Repo/commits/$ref" 'application/vnd.github.sha').Trim()
            if ($sha -match '^[0-9a-f]{40}$') { return $sha }
        } catch { }
        return ''
    }

    function Get-Project($data) {
        $repoDir = Join-Path $data 'repo'
        $commitFile = '.firefox-mods-commit'
        $commit = ''
        if (-not $env:FIREFOX_MODS_SOURCE) {
            $ref = $env:FIREFOX_MODS_REF
            if (-not $ref) { $ref = Get-LatestRelease }
            if (-not $ref) { $ref = 'main' }
            $commit = Get-RemoteCommit $ref
            $have = Join-Path $repoDir $commitFile
            if ($commit -and (Test-Path $have) -and (Test-Path (Join-Path $repoDir 'tools\installer\firefox_mods.py')) -and
                ((Get-Content -LiteralPath $have -TotalCount 1).Trim() -eq $commit)) {
                Say "Firefox Mods is up to date ($ref)."
                Set-Content -LiteralPath (Join-Path $repoDir '.firefox-mods-ref') -Value $ref -Encoding ASCII
                return
            }
        }

        $tmp = Join-Path $data 'download.tmp'
        if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
        $x = Join-Path $tmp 'x'
        New-Item -ItemType Directory -Path $x -Force | Out-Null

        $source = $env:FIREFOX_MODS_SOURCE
        if ($source -and (Test-Path $source -PathType Container)) {
            Say "Using the local copy in $source"
            $ref = 'local'
            $dest = Join-Path $x 'src'
            New-Item -ItemType Directory -Path $dest | Out-Null
            # Skip, at any depth, what isn't part of the project (the kits' .test folders hold whole Firefox copies).
            robocopy $source $dest /E /NFL /NDL /NJH /NJS /NP /XD .git node_modules __pycache__ .test .claude | Out-Null
            if ($LASTEXITCODE -ge 8) { throw "Couldn't copy $source (robocopy exit code $LASTEXITCODE)." }
            $global:LASTEXITCODE = 0
        } else {
            # tar.exe reads the smaller tar.gz; Expand-Archive only zip, named .zip.
            $format = if ($HaveTar) { 'tar.gz' } else { 'zip' }
            if ($source) {
                $ref = 'custom'
                $url = $source
            } else {
                $url = "https://codeload.github.com/$Repo/$format/$(if ($commit) { $commit } else { $ref })"
            }
            Say "Downloading Firefox Mods ($ref)..."
            $archive = Join-Path $tmp "project.$format"
            if (Test-Path $url -PathType Leaf) { Copy-Item -LiteralPath $url -Destination $archive } else { Get-File $url $archive }
            Expand-Project $archive $x
        }

        $src = Get-ChildItem -LiteralPath $x -Directory | Select-Object -First 1
        if (-not $src -or -not (Test-Path (Join-Path $src.FullName 'tools\installer\firefox_mods.py'))) {
            throw 'The download did not contain the project.'
        }
        Set-Content -LiteralPath (Join-Path $src.FullName '.firefox-mods-ref') -Value $ref -Encoding ASCII
        # Lets the next run skip an unchanged download, and the page fetch left-out pictures from this commit.
        if ($commit) { Set-Content -LiteralPath (Join-Path $src.FullName $commitFile) -Value $commit -Encoding ASCII }

        $old = Join-Path $data 'repo.old'
        if (Test-Path $old) { Remove-Item $old -Recurse -Force }
        if (Test-Path $repoDir) { Rename-Item -LiteralPath $repoDir -NewName 'repo.old' }
        try {
            Move-Item -LiteralPath $src.FullName -Destination $repoDir
        } catch {
            if (Test-Path $old) { Rename-Item -LiteralPath $old -NewName 'repo' }
            throw
        }
        if (Test-Path $old) { Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue }
        Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
    }

    # ------------------------------------------------------------ Python

    # Each candidate is @(program, extra arguments...).
    function Test-Python($candidate) {
        $ErrorActionPreference = 'Continue'
        try {
            $exe = $candidate[0]
            $rest = @($candidate | Select-Object -Skip 1)
            & $exe @rest -c 'import sys; sys.exit(0 if sys.version_info >= (3, 8) else 1)' *> $null
            return ($LASTEXITCODE -eq 0)
        } catch { return $false }
    }

    function Find-Python($data) {
        $candidates = @()
        $private = Join-Path $data 'python\python.exe'
        if (Test-Path $private) { $candidates += , @($private) }
        if ($env:FIREFOX_MODS_PRIVATE_PYTHON) {
            if ($candidates.Count -gt 0 -and (Test-Python $candidates[0])) { return , $candidates[0] }
            return $null
        }
        if (Get-Command py -CommandType Application -ErrorAction SilentlyContinue) { $candidates += , @('py', '-3') }
        foreach ($name in 'python', 'python3') {
            foreach ($cmd in @(Get-Command $name -CommandType Application -All -ErrorAction SilentlyContinue)) {
                # Skip the Microsoft Store placeholder: it only offers to install Python.
                if ($cmd.Source -notlike '*\WindowsApps\*') { $candidates += , @($cmd.Source) }
            }
        }
        foreach ($c in $candidates) {
            if (Test-Python $c) { return , $c }
        }
        return $null
    }

    function Get-Python($data) {
        $arch = switch ($env:PROCESSOR_ARCHITECTURE) { 'ARM64' { 'arm64' } 'x86' { 'win32' } default { 'amd64' } }
        $dir = Join-Path $data 'python'
        if (Test-Path $dir) { Remove-Item $dir -Recurse -Force }
        Say "Downloading a private copy of Python from python.org (about 11 MB, kept in $dir)..."
        try {
            $zip = Join-Path $data 'python.zip'
            Get-File "https://www.python.org/ftp/python/$PyVersion/python-$PyVersion-embed-$arch.zip" $zip
            Expand-Archive -LiteralPath $zip -DestinationPath $dir -Force
            Remove-Item $zip -Force
        } catch {
            # python.org unreachable: a standalone build from GitHub instead (x64 only).
            if ($arch -ne 'amd64') { throw }
            Say 'python.org could not be reached; trying a standalone build from GitHub...'
            $tgz = Join-Path $data 'python.tar.gz'
            Get-File $PyStandalone $tgz
            # Windows' own tar: one from Git would read "C:\..." as the name of another computer.
            if (-not $HaveTar) { throw 'This Windows has no tar.exe to unpack it with.' }
            & $Tar -xzf $tgz -C $data   # unpacks to .\python
            if ($LASTEXITCODE -ne 0) { throw 'Could not unpack Python.' }
            Remove-Item $tgz -Force
        }
        $exe = Join-Path $dir 'python.exe'
        if (-not (Test-Python @($exe))) { throw 'The downloaded Python does not run.' }
        return , @($exe)
    }

    # ------------------------------------------------------------ shortcut

    function Update-Launcher($data) {
        # The script the shortcut runs: it updates, then opens the page.
        $launcher = Join-Path $data 'firefox-mods.ps1'
        $fromRepo = Join-Path $data 'repo\install.ps1'
        if (Test-Path $fromRepo) { Copy-Item -LiteralPath $fromRepo -Destination $launcher -Force }
        else { Get-File $ScriptUrl $launcher }
        return $launcher
    }

    function Add-Shortcut($data) {
        if ($env:FIREFOX_MODS_NO_SHORTCUT) { return }
        $asked = Join-Path $data '.shortcut-asked'
        if ((Test-Path $asked) -or -not (Test-Interactive)) { return }
        New-Item -ItemType File -Path $asked -Force | Out-Null
        $answer = Read-Host 'Add "Firefox Mods" to your Start menu, so next time you can open it from there? [Y/n]'
        if ($answer -match '^\s*[nN]') { return }

        $launcher = Update-Launcher $data
        $lnk = Join-Path ([Environment]::GetFolderPath('Programs')) 'Firefox Mods.lnk'
        $q = { param($s) "'" + ($s -replace "'", "''") + "'" }
        $command = "`$env:FIREFOX_MODS_HOME = $(& $q $data); `$env:FIREFOX_MODS_NO_SHORTCUT = '1'; & $(& $q $launcher)"
        $shell = New-Object -ComObject WScript.Shell
        $sc = $shell.CreateShortcut($lnk)
        $sc.TargetPath = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
        $sc.Arguments = "-NoProfile -ExecutionPolicy Bypass -Command `"$command`""
        $sc.WorkingDirectory = $data
        $sc.Description = 'Pick and install mods for the Firefox browser'
        $icon = @((Join-Path $env:ProgramFiles 'Mozilla Firefox\firefox.exe'), (Join-Path $env:LOCALAPPDATA 'Mozilla Firefox\firefox.exe')) |
            Where-Object { Test-Path $_ } | Select-Object -First 1
        if ($icon) { $sc.IconLocation = "$icon,0" }
        $sc.Save()
        Say 'Added: Firefox Mods, in your Start menu'
    }

    # ------------------------------------------------------------ main

    try {
        Say 'Firefox Mods installer'
        $data = $env:FIREFOX_MODS_HOME
        if (-not $data) { $data = Join-Path $env:LOCALAPPDATA 'firefox-mods' }
        New-Item -ItemType Directory -Path $data -Force | Out-Null

        Step 'Getting the mods'
        try {
            Get-Project $data
        } catch {
            if (Test-Path (Join-Path $data 'repo\tools\installer\firefox_mods.py')) {
                Say "Couldn't download the latest version ($($_.Exception.Message)). Using the copy from last time."
            } else {
                Fail "couldn't download the project ($($_.Exception.Message)). Check your internet connection and try again."
            }
        }

        Step 'Checking for Python'
        $py = Find-Python $data
        if (-not $py) {
            Say "Python 3 isn't installed."
            try { $py = Get-Python $data }
            catch { Fail "couldn't get Python ($($_.Exception.Message)). Install Python 3 from python.org and run this again." }
        }
        Say "Using $($py -join ' ')"

        # Keep the shortcut's script as new as the project.
        if (Test-Path (Join-Path $data 'firefox-mods.ps1')) { Update-Launcher $data | Out-Null }
        try { Add-Shortcut $data } catch { Say "(Couldn't add the shortcut: $($_.Exception.Message))" }

        $patcher = Join-Path $data 'repo\tools\installer\firefox_mods.py'
        $exe = $py[0]
        $pyArgs = @($py | Select-Object -Skip 1) + @($patcher, 'ui')
        if ($env:FIREFOX_MODS_NO_UI) {
            Step 'Ready'
            Say "Set up in $data. Open the page with:"
            $quoted = ($pyArgs | ForEach-Object { "'" + $_ + "'" }) -join ' '
            Say "  & '$exe' $quoted"
            return
        }

        Step 'Opening the Firefox Mods page in your browser'
        $refFile = Join-Path $data 'repo\.firefox-mods-ref'
        $env:FIREFOX_MODS_REF = if (Test-Path $refFile) { (Get-Content -LiteralPath $refFile -TotalCount 1).Trim() } else { 'main' }
        & $exe @pyArgs
    } catch {
        if ("$_" -ne 'FirefoxModsInstallFailed') {
            Write-Host ''
            Write-Host "Sorry, something went wrong: $_" -ForegroundColor Red
        }
    }
}
