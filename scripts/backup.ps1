<#
.SYNOPSIS
  Back up what a self-hosted Housecast install cannot rebuild, and verify the copy.
.DESCRIPTION
  Creates a dated folder holding the container's /data (notes and job history), the
  git-ignored .env files and the downloads folder. Every copied file is compared with
  its source by SHA-256, and only a verified backup is kept; then older ones are removed.
  Each run adds a line to backup.log in the destination.
  The backup contains secrets (.env), so keep it private.
  Browser settings are not included: use Back up now or Export on the Settings tab.
.PARAMETER Destination
  Folder that holds the backups. Must be outside the repository.
.PARAMETER Keep
  How many backups to keep in Destination.
.PARAMETER SkipDownloads
  Leave the downloads folder out.
#>
[CmdletBinding()]
param(
    [string]$Destination = (Join-Path $HOME 'dl-commander-backups'),
    [ValidateRange(1, 1000)][int]$Keep = 2,
    [switch]$SkipDownloads
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

$Destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (($Destination.TrimEnd('\', '/') + '\').StartsWith($repo.TrimEnd('\', '/') + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw "Destination must be outside the repository: the backup contains secrets."
}
New-Item -ItemType Directory -Force -Path $Destination | Out-Null

function Write-BackupLog([string]$Text) {
    Add-Content -LiteralPath (Join-Path $Destination 'backup.log') -Encoding UTF8 -Value ('{0}  {1}' -f (Get-Date -Format 's'), $Text)
}

function Get-Sha256([string]$Path) { (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant() }

# Copy one file and check the copy against the source. Returns its manifest line.
function Copy-Verified([string]$Source, [string]$Root, [string]$Relative) {
    $target = Join-Path $Root $Relative
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $target) | Out-Null
    $expected = Get-Sha256 $Source
    Copy-Item -LiteralPath $Source -Destination $target -Force
    if ((Get-Sha256 $target) -ne $expected) { throw "Verification failed, the copy differs: $Relative" }
    '{0}  {1}' -f $expected, $Relative.Replace('\', '/')
}

# Copy /data out of the container and compare it with the hashes taken inside.
function Copy-ContainerData([string]$Root) {
    $data = Join-Path $Root 'data'
    if (Test-Path -LiteralPath $data) { Remove-Item -LiteralPath $data -Recurse -Force }
    docker compose cp app:/data $data
    if ($LASTEXITCODE -ne 0) { throw "Could not copy /data. Is Docker running, and has 'docker compose up' been run?" }

    $listing = docker compose run --rm --no-deps -T app sh -c 'cd /data && find . -type f ! -name ''*.tmp'' -exec sha256sum {} +'
    if ($LASTEXITCODE -ne 0) { throw 'Could not read checksums from the container.' }

    Get-ChildItem -LiteralPath $data -Recurse -File -Filter '*.tmp' | Remove-Item -Force
    $lines = @()
    foreach ($entry in @($listing | Where-Object { $_ -match '^[0-9a-f]{64}  \./' })) {
        $hash, $path = $entry -split '  \./', 2
        $file = Join-Path $data $path
        if (-not (Test-Path -LiteralPath $file) -or (Get-Sha256 $file) -ne $hash) { throw "Verification failed for data/$path" }
        if ($path -like '*.json') { Get-Content -LiteralPath $file -Raw -Encoding UTF8 | ConvertFrom-Json | Out-Null }
        $lines += '{0}  data/{1}' -f $hash, $path
    }
    if ($lines.Count -ne @(Get-ChildItem -LiteralPath $data -Recurse -File).Count) { throw 'Verification failed: data files do not match the container.' }
    $lines
}

$work = $null
try {
    # Same precedence as Compose: shell variable, then .env, then ./downloads.
    $downloads = $env:DOWNLOADS_DIR
    $envFile = Join-Path $repo '.env'
    if (-not $downloads -and (Test-Path -LiteralPath $envFile)) {
        $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*DOWNLOADS_DIR\s*=' } | Select-Object -Last 1
        if ($line) { $downloads = ($line -split '=', 2)[1].Trim().Trim('"', "'") }
    }
    if (-not $downloads) { $downloads = 'downloads' }
    if (-not [IO.Path]::IsPathRooted($downloads)) { $downloads = Join-Path $repo $downloads }

    # Built under a .partial name, so an unfinished run never looks like a good backup.
    # Keeps the app's old name: other backup tools may already match these folders.
    $name = 'dl-commander-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
    $final = Join-Path $Destination $name
    $work = "$final.partial"
    New-Item -ItemType Directory -Force -Path $work | Out-Null

    Push-Location -LiteralPath $repo
    try {
        # Try twice: notes saved while copying would make the first comparison fail.
        try { $manifest = @(Copy-ContainerData $work) }
        catch { $manifest = @(Copy-ContainerData $work) }
    }
    finally { Pop-Location }

    Get-ChildItem -LiteralPath $repo -File -Force |
        Where-Object { $_.Name -like '.env*' -and $_.Name -ne '.env.example' } |
        ForEach-Object { $manifest += Copy-Verified $_.FullName $work (Join-Path 'env' $_.Name) }

    if (-not $SkipDownloads) {
        if (Test-Path -LiteralPath $downloads) {
            $base = (Get-Item -LiteralPath $downloads -Force).FullName.TrimEnd('\')
            # Partial downloads and the temporary files made while saving tags are left out.
            Get-ChildItem -LiteralPath $base -Recurse -File -Force |
                Where-Object { $_.Name -notlike '.dlc-edit-*' -and $_.Extension -notin '.part', '.ytdl' } |
                ForEach-Object { $manifest += Copy-Verified $_.FullName $work (Join-Path 'downloads' $_.FullName.Substring($base.Length + 1)) }
        }
        else { Write-Warning "Downloads folder not found, skipped: $downloads" }
    }

    Set-Content -LiteralPath (Join-Path $work 'manifest.sha256') -Encoding UTF8 -Value $manifest
    Rename-Item -LiteralPath $work -NewName $name

    # Only folders this script named are ever removed, and only after a verified backup.
    Get-ChildItem -LiteralPath $Destination -Directory |
        Where-Object { $_.Name -match '^dl-commander-\d{8}-\d{6}$' } |
        Sort-Object Name -Descending |
        Select-Object -Skip $Keep |
        ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }

    Write-BackupLog "OK      $name ($($manifest.Count) files verified)"
    Write-Host "Backup written to $final ($($manifest.Count) files verified)"
}
catch {
    if ($work -and (Test-Path -LiteralPath $work)) { Remove-Item -LiteralPath $work -Recurse -Force }
    Write-BackupLog "FAILED  $($_.Exception.Message)"
    Write-Error $_.Exception.Message -ErrorAction Continue
    exit 1
}
