<#
.SYNOPSIS
    Packs the Electron kit from a clean export of origin/main into an app's kit\ folder and points the app's
    @mindattic specs at the new tarballs.

.DESCRIPTION
    The only way an Electron port refreshes its kit (M.COMP-T701, ELECTRON-STANDARD.md section 4), with the
    rule publish-wpf.ps1 follows: what is packed is a commit on origin/main, never the working tree.

    This script:
      1. fetches origin and resolves -Ref (default origin/main) to a commit, refusing one not on origin/main;
      2. reads the app's package.json and picks every @mindattic dependency the kit's electron/ folder holds
         at that commit;
      3. exports that whole commit (the kit's build reads web\ and dotnet\tools) with git archive into a
         temp folder, and runs npm ci in its electron/ folder;
      4. stamps the version <version>-g<commit> into every kit package there, and into the kit packages'
         dependencies on each other, then runs npm run build and npm packs each picked package. With a version
         per commit npm can tell two kits apart from their package.json alone (M.COMP-T759), and the app's
         About page names the commit;
      5. copies each tarball into <App>\kit as <name>-<version>-g<commit>.tgz, deletes the tarball the old spec
         named, and rewrites the spec to file:kit/<new>;
      6. refreshes the app's package-lock.json (npm install --package-lock-only) so npm ci accepts it, and
         leaves node_modules alone, npm's record of what is installed there included;
      7. deletes the temp export.

    Run npm install in the app afterwards: it replaces the old kit in node_modules.

.PARAMETER App
    The Electron app folder, <repo>\src\<App>.Electron (the folder holding its package.json).

.PARAMETER Ref
    The commit to pack. Default origin/main; it must be on origin/main.

.PARAMETER RepoRoot
    The MindAttic.Components checkout. Default: the repo this script lives in.

.PARAMETER NoFetch
    Skip `git fetch origin` (origin/main as last fetched is used).

.PARAMETER DryRun
    Print the commit, the packages and the specs it would write, and change nothing.

.EXAMPLE
    powershell -File MindAttic.Components\electron\tools\publish-kit.ps1 -App MindAttic.Orchestrator\src\MindAttic.SideBar.Electron -DryRun
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory)]
    [string]$App,
    [string]$Ref = 'origin/main',
    [string]$RepoRoot = '',
    [switch]$NoFetch,
    [switch]$DryRun
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Invoke-Git {
    # Plain (non-advanced) function so git switches like -o reach git instead of PowerShell.
    $GitArgs = $args
    $eap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $out = & git -C $script:Repo @GitArgs 2>&1
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $eap
    }
    [pscustomobject]@{
        Code = $code
        Text = (($out | ForEach-Object { "$_" }) -join "`n").Trim()
    }
}

function Invoke-Npm {
    param([string]$Dir, [string[]]$NpmArgs)
    Push-Location -LiteralPath $Dir
    try {
        & npm.cmd @NpmArgs | Out-Host
        if ($LASTEXITCODE -ne 0) { throw "publish-kit: npm $($NpmArgs -join ' ') failed in $Dir" }
    } finally {
        Pop-Location
    }
}

function Get-StampedVersion {
    # "g" as in git describe: a bare all-digit commit with a leading zero is not a valid version part.
    param([string]$Version)
    "$Version-g$script:short"
}

function Set-KitVersion {
    # Text replace, so the packed package.json keeps its order and formatting; the check after it catches a
    # version or a range written in a way the replace doesn't match.
    param([string]$File)
    $text = [IO.File]::ReadAllText($File)
    $own = ($text | ConvertFrom-Json).version
    $text = ([regex]'"version":\s*"[^"]*"').Replace($text, "`"version`": `"$(Get-StampedVersion $own)`"", 1)
    foreach ($name in $script:kit.Keys) {
        $version = $script:kit[$name].Version
        $text = $text.Replace("`"$name`": `"$version`"", "`"$name`": `"$(Get-StampedVersion $version)`"")
    }

    $p = $text | ConvertFrom-Json
    if ($p.version -ne (Get-StampedVersion $own)) { throw "publish-kit: could not stamp the version in $File" }
    foreach ($section in 'dependencies', 'peerDependencies', 'optionalDependencies') {
        if (-not $p.PSObject.Properties[$section]) { continue }
        foreach ($dep in $p.$section.PSObject.Properties) {
            if (-not $script:kit.ContainsKey($dep.Name)) { continue }
            $want = Get-StampedVersion $script:kit[$dep.Name].Version
            if ($dep.Value -ne $want) { throw "publish-kit: $File names $($dep.Name) $($dep.Value), not the kit's own version; expected $want" }
        }
    }
    [IO.File]::WriteAllText($File, $text, (New-Object Text.UTF8Encoding $false))
}

# Resolved here, not as a param default: Windows PowerShell 5.1 leaves $PSScriptRoot empty there under -File.
if (-not $RepoRoot) { $RepoRoot = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\..' }
$script:Repo = (Resolve-Path $RepoRoot).Path

$appDir = (Resolve-Path -LiteralPath $App).Path
$packageFile = Join-Path $appDir 'package.json'
if (-not (Test-Path -LiteralPath $packageFile)) { throw "publish-kit: $packageFile not found; -App is the Electron app's folder." }

if (-not $NoFetch) {
    $r = Invoke-Git fetch origin
    if ($r.Code -ne 0) { throw "publish-kit: git fetch origin failed: $($r.Text)" }
}

$r = Invoke-Git rev-parse --verify "$Ref^{commit}"
if ($r.Code -ne 0) { throw "publish-kit: '$Ref' is not a commit: $($r.Text)" }
$commit = $r.Text

$r = Invoke-Git rev-parse --verify 'origin/main^{commit}'
if ($r.Code -ne 0) { throw "publish-kit: origin/main not found: $($r.Text)" }
$main = $r.Text

if ($commit -ne $main) {
    $r = Invoke-Git merge-base --is-ancestor $commit $main
    if ($r.Code -ne 0) {
        throw "publish-kit: refusing to pack $commit, it is not on origin/main ($main). Land it on main first, then refresh the kit."
    }
}
$short = $commit.Substring(0, 7)

# The kit's packages at that commit: package name -> folder under electron/.
$r = Invoke-Git ls-tree --name-only $commit 'electron/'
if ($r.Code -ne 0) { throw "publish-kit: cannot list electron/ at ${commit}: $($r.Text)" }
$kit = @{}
foreach ($path in ($r.Text -split "`n" | Where-Object { $_ -match '^electron/MindAttic\.Components\.Electron\.' })) {
    $folder = $path.Substring('electron/'.Length)
    $s = Invoke-Git show "${commit}:electron/$folder/package.json"
    if ($s.Code -ne 0) { continue }
    $p = $s.Text | ConvertFrom-Json
    if ($p.PSObject.Properties['private'] -and $p.private) { continue }
    $kit[$p.name] = [pscustomobject]@{ Folder = $folder; Version = $p.version }
}

$raw = [IO.File]::ReadAllText($packageFile)
$pkg = $raw | ConvertFrom-Json
$picked = @()
foreach ($section in 'dependencies', 'devDependencies') {
    if (-not $pkg.PSObject.Properties[$section]) { continue }
    foreach ($dep in $pkg.$section.PSObject.Properties) {
        if ($kit.ContainsKey($dep.Name)) {
            $k = $kit[$dep.Name]
            $file = ($dep.Name -replace '^@', '' -replace '/', '-') + "-$(Get-StampedVersion $k.Version).tgz"
            $picked += [pscustomobject]@{ Name = $dep.Name; Folder = $k.Folder; Old = $dep.Value; File = $file; New = "file:kit/$file" }
        }
    }
}
if (-not $picked) { throw "publish-kit: $packageFile depends on none of the kit's packages ($(($kit.Keys | Sort-Object) -join ', '))." }

Write-Host "publish-kit: packing $($picked.Count) kit package(s) from $commit into $appDir\kit"
foreach ($p in $picked) { Write-Host "  $($p.Name): $($p.Old) -> $($p.New)" }
if ($DryRun) {
    Write-Host 'publish-kit: dry run, nothing changed.'
    return
}

$work = Join-Path ([IO.Path]::GetTempPath()) ('mc-publish-kit-' + [guid]::NewGuid().ToString('N'))
$src = Join-Path $work 'src'
$out = Join-Path $work 'out'
New-Item -ItemType Directory -Path $src, $out | Out-Null
try {
    # The whole repo: the Tokens build also reads web/ and dotnet/. tar.exe extracts it in
    # seconds; Expand-Archive took 45+ minutes on a USB-disk %TEMP% (M.COMP-T717, M.COMP-T718).
    $tarball = Join-Path $work 'src.tar'
    $r = Invoke-Git archive --format=tar -o $tarball $commit
    if ($r.Code -ne 0) { throw "publish-kit: git archive $commit failed: $($r.Text)" }
    & "$env:SystemRoot\System32\tar.exe" -xf $tarball -C $src
    if ($LASTEXITCODE -ne 0) { throw "publish-kit: tar could not extract $tarball" }
    $electron = Join-Path $src 'electron'

    Invoke-Npm $electron @('ci', '--no-audit', '--no-fund')

    # After npm ci, which refuses a package.json its lockfile doesn't match, and before the build, which writes
    # the version into the About page. Every package is stamped, picked or not, because they name each other.
    foreach ($k in $kit.Values) { Set-KitVersion (Join-Path $electron "$($k.Folder)\package.json") }
    Invoke-Npm $electron @('run', 'build')

    $kitDir = Join-Path $appDir 'kit'
    if (-not (Test-Path -LiteralPath $kitDir)) { New-Item -ItemType Directory -Path $kitDir | Out-Null }
    foreach ($p in $picked) {
        $before = @(Get-ChildItem -LiteralPath $out -Filter '*.tgz' | ForEach-Object Name)
        Invoke-Npm $electron @('pack', (Join-Path $electron $p.Folder), '--pack-destination', $out, '--silent')
        $made = @(Get-ChildItem -LiteralPath $out -Filter '*.tgz' | Where-Object { $before -notcontains $_.Name })
        if ($made.Count -ne 1) { throw "publish-kit: npm pack of $($p.Name) made $($made.Count) tarballs" }
        Copy-Item -LiteralPath $made[0].FullName -Destination (Join-Path $kitDir $p.File) -Force
    }

    foreach ($p in $picked) {
        if ($p.Old -match '^file:kit/(.+\.tgz)$' -and $Matches[1] -ne $p.File) {
            Remove-Item -LiteralPath (Join-Path $kitDir $Matches[1]) -ErrorAction SilentlyContinue
        }
        # Text replace, not a JSON round trip, so the file keeps its own order and formatting.
        $raw = $raw.Replace("`"$($p.Name)`": `"$($p.Old)`"", "`"$($p.Name)`": `"$($p.New)`"")
    }
    [IO.File]::WriteAllText($packageFile, $raw, (New-Object Text.UTF8Encoding $false))

    if (Test-Path -LiteralPath (Join-Path $appDir 'package-lock.json')) {
        # npm (11.9) also rewrites node_modules\.package-lock.json here, its record of what is installed, though
        # it installs nothing; the next npm install would then say "up to date" and keep the old kit. So that
        # file is set aside for this run and put back as it was (M.COMP-T759).
        $installed = Join-Path $appDir 'node_modules\.package-lock.json'
        $aside = "$installed.publish-kit"
        if (Test-Path -LiteralPath $installed) { Move-Item -LiteralPath $installed -Destination $aside -Force }
        try {
            Invoke-Npm $appDir @('install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund')
        } finally {
            Remove-Item -LiteralPath $installed -Force -ErrorAction SilentlyContinue
            if (Test-Path -LiteralPath $aside) { Move-Item -LiteralPath $aside -Destination $installed -Force }
        }
    }
    Write-Host "publish-kit: $appDir now builds on the kit at $commit"
} finally {
    Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
