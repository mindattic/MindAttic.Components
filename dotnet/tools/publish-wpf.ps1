<#
.SYNOPSIS
    Packs MindAttic.Components.Wpf from a commit on origin/main whose CI run is green and adds it to the
    local NuGet feed, refusing to overwrite a version the feed already holds.

.DESCRIPTION
    The only supported way to publish the WPF package (M.COMP-T40). Parallel tickets used to run
    `dotnet pack ... -o C:\LocalNuGet` from their own branch before rebasing, so a ticket that bumped
    to a major main had already taken silently replaced the package published from main.

    This script:
      1. fetches origin and resolves -Ref (default HEAD) to a commit;
      2. refuses unless that commit is on origin/main (equal to it or an ancestor of it);
      3. reads <Version> from that commit's csproj (not the working tree);
      4. refuses if MindAttic.Components.Wpf.<version>.nupkg is already in the feed;
      5. refuses unless the newest CI run (.github/workflows/ci.yml) for that commit succeeded, asking
         GitHub through the gh CLI (M.COMP-T204): a failed run, one still going, no run, and gh missing or
         not signed in each refuse, and there is no switch to skip it;
      6. exports that commit (git archive, so uncommitted edits never get in), packs it into a
         temp folder, and copies the one expected .nupkg into the feed without overwriting
         (a racing publisher of the same version fails instead of replacing it).

.PARAMETER Package
    The package to publish, one project under dotnet/src: MindAttic.Components.Wpf (default),
    MindAttic.Components.Electron.Host, MindAttic.Components.Electron.Host.Testing, MindAttic.Components.Maui,
    MindAttic.Components.Bridge.Client, MindAttic.Components.WebView2.Host or MindAttic.Components.WebView2.Host.WinUI.

.PARAMETER Feed
    The NuGet feed folder. Default C:\LocalNuGet. Tests pass a temp folder.

.PARAMETER Ref
    The commit to publish. Default HEAD; it must be on origin/main.

.PARAMETER RepoRoot
    The MindAttic.Components checkout. Default: the repo this script lives in.

.PARAMETER NoFetch
    Skip `git fetch origin` (origin/main as last fetched is used).

.EXAMPLE
    powershell -File dotnet/tools/publish-wpf.ps1

.EXAMPLE
    powershell -File dotnet/tools/publish-wpf.ps1 -Package MindAttic.Components.Electron.Host
#>
[CmdletBinding()]
param(
    [ValidateSet('MindAttic.Components.Wpf', 'MindAttic.Components.Electron.Host', 'MindAttic.Components.Electron.Host.Testing', 'MindAttic.Components.Maui', 'MindAttic.Components.Bridge.Client', 'MindAttic.Components.WebView2.Host', 'MindAttic.Components.WebView2.Host.WinUI')]
    [string]$Package = 'MindAttic.Components.Wpf',
    [string]$Feed = 'C:\LocalNuGet',
    [string]$Ref = 'HEAD',
    [string]$RepoRoot = '',
    [switch]$NoFetch
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

$PackageId = $Package
$ProjectDir = "dotnet/src/$Package"
$Csproj = "$ProjectDir/$Package.csproj"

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

function Assert-CiGreen {
    # Refuses unless the newest ci.yml run for the commit succeeded. CI runs on the last commit of each push, so a
    # commit pushed underneath another one has no run of its own.
    param([Parameter(Mandatory)][string]$Commit)

    if (-not (Get-Command gh -ErrorAction SilentlyContinue)) {
        throw "publish-wpf: refusing to publish ${Commit}: gh (GitHub CLI) is not installed or not on PATH, so its CI run can't be checked."
    }

    $eap = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    # gh takes the GitHub repository from the remotes of the folder it runs in.
    Push-Location -LiteralPath $script:Repo
    try {
        $out = @(& gh run list --workflow ci.yml --commit $Commit --limit 20 --json 'status,conclusion,createdAt,url' 2>&1)
        $code = $LASTEXITCODE
    } finally {
        Pop-Location
        $ErrorActionPreference = $eap
    }
    $json = (($out | Where-Object { $_ -isnot [Management.Automation.ErrorRecord] }) -join "`n").Trim()
    $errors = (($out | Where-Object { $_ -is [Management.Automation.ErrorRecord] } | ForEach-Object { "$_" }) -join "`n").Trim()

    if ($code -ne 0) {
        # gh exits 4 when nobody is signed in; an expired or revoked token comes back as HTTP 401.
        if ($code -eq 4 -or $errors -match 'gh auth login|HTTP 401|Bad credentials') {
            throw "publish-wpf: refusing to publish ${Commit}: gh is not signed in to GitHub (run gh auth login). $errors"
        }
        throw "publish-wpf: refusing to publish ${Commit}: gh could not read its CI run (exit $code). $errors"
    }

    $runs = ConvertFrom-Json $json   # assigned first: Windows PowerShell 5.1 passes a JSON array on as one object
    $run = @($runs) | Sort-Object createdAt -Descending | Select-Object -First 1
    if (-not $run) {
        throw "publish-wpf: refusing to publish ${Commit}: it has no CI run. CI runs on the last commit of each push to main; publish that commit, or while this one is main's head start a run with: gh workflow run ci.yml"
    }
    if ($run.status -ne 'completed') {
        throw "publish-wpf: refusing to publish ${Commit}: its CI run is still going ($($run.status)). Publish once it has passed: $($run.url)"
    }
    if ($run.conclusion -ne 'success') {
        throw "publish-wpf: refusing to publish ${Commit}: its CI run failed ($($run.conclusion)): $($run.url)"
    }
    Write-Host "publish-wpf: CI is green for ${Commit}: $($run.url)"
}

# Resolved here, not as a param default: Windows PowerShell 5.1 leaves $PSScriptRoot empty there under -File.
if (-not $RepoRoot) { $RepoRoot = Join-Path (Split-Path -Parent $MyInvocation.MyCommand.Path) '..\..' }
$script:Repo = (Resolve-Path $RepoRoot).Path

if (-not $NoFetch) {
    $r = Invoke-Git fetch origin
    if ($r.Code -ne 0) { throw "publish-wpf: git fetch origin failed: $($r.Text)" }
}

$r = Invoke-Git rev-parse --verify "$Ref^{commit}"
if ($r.Code -ne 0) { throw "publish-wpf: '$Ref' is not a commit: $($r.Text)" }
$commit = $r.Text

$r = Invoke-Git rev-parse --verify 'origin/main^{commit}'
if ($r.Code -ne 0) { throw "publish-wpf: origin/main not found: $($r.Text)" }
$main = $r.Text

if ($commit -ne $main) {
    $r = Invoke-Git merge-base --is-ancestor $commit $main
    if ($r.Code -ne 0) {
        throw "publish-wpf: refusing to pack $commit, it is not on origin/main ($main). Land it on main first (fetch, rebase, push), then publish."
    }
}

$r = Invoke-Git show "${commit}:$Csproj"
if ($r.Code -ne 0) { throw "publish-wpf: $Csproj not found in ${commit}: $($r.Text)" }
$m = [regex]::Match($r.Text, '<Version>\s*([^<\s]+)\s*</Version>')
if (-not $m.Success) { throw "publish-wpf: no <Version> in $Csproj at $commit" }
$version = $m.Groups[1].Value

$nupkgName = "$PackageId.$version.nupkg"
if (-not (Test-Path -LiteralPath $Feed)) { New-Item -ItemType Directory -Path $Feed | Out-Null }
$feedPath = (Resolve-Path -LiteralPath $Feed).Path
$target = Join-Path $feedPath $nupkgName
if (Test-Path -LiteralPath $target) {
    throw "publish-wpf: refusing to overwrite $target, version $version is already published. Bump <Version> (HOUSE-LAW-1: next major) in a commit on origin/main and publish that."
}

Assert-CiGreen -Commit $commit

$work = Join-Path ([IO.Path]::GetTempPath()) ('mc-publish-wpf-' + [guid]::NewGuid().ToString('N'))
$src = Join-Path $work 'src'
$out = Join-Path $work 'out'
New-Item -ItemType Directory -Path $src, $out | Out-Null
try {
    $zip = Join-Path $work 'src.zip'
    $r = Invoke-Git archive --format=zip -o $zip $commit
    if ($r.Code -ne 0) { throw "publish-wpf: git archive $commit failed: $($r.Text)" }
    Expand-Archive -LiteralPath $zip -DestinationPath $src

    Write-Host "publish-wpf: packing $PackageId $version from $commit"
    & dotnet pack (Join-Path $src $ProjectDir) -c Release -o $out --nologo | Out-Host
    if ($LASTEXITCODE -ne 0) { throw "publish-wpf: dotnet pack failed for $commit" }

    $built = Join-Path $out $nupkgName
    if (-not (Test-Path -LiteralPath $built)) {
        $got = (Get-ChildItem -Path $out -Filter '*.nupkg' | ForEach-Object Name) -join ', '
        throw "publish-wpf: expected $nupkgName from the pack, got: $got"
    }

    try {
        [IO.File]::Copy($built, $target, $false)   # never overwrite, even if another publisher raced us
    } catch [IO.IOException] {
        throw "publish-wpf: refusing to overwrite $target, version $version appeared in the feed while packing."
    }
    Write-Host "publish-wpf: published $target"
    $target
} finally {
    Remove-Item -Recurse -Force -LiteralPath $work -ErrorAction SilentlyContinue
}
