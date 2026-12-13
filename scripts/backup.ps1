<#
.SYNOPSIS
  Back up what a self-hosted Download Commander install cannot rebuild.
.DESCRIPTION
  Creates a dated folder holding the container's /data (notes and job history), the
  git-ignored .env files and the downloads folder, then removes the oldest backups.
  The backup contains secrets (.env), so keep it private.
  Browser settings are not included: export them from the Settings tab.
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
    [ValidateRange(1, 1000)][int]$Keep = 8,
    [switch]$SkipDownloads
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot

$Destination = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Destination)
if (($Destination.TrimEnd('\', '/') + '\').StartsWith($repo.TrimEnd('\', '/') + '\', [StringComparison]::OrdinalIgnoreCase)) {
    throw "Destination must be outside the repository: the backup contains secrets."
}

# Same precedence as Compose: shell variable, then .env, then ./downloads.
$downloads = $env:DOWNLOADS_DIR
$envFile = Join-Path $repo '.env'
if (-not $downloads -and (Test-Path -LiteralPath $envFile)) {
    $line = Get-Content -LiteralPath $envFile | Where-Object { $_ -match '^\s*DOWNLOADS_DIR\s*=' } | Select-Object -Last 1
    if ($line) { $downloads = ($line -split '=', 2)[1].Trim().Trim('"', "'") }
}
if (-not $downloads) { $downloads = 'downloads' }
if (-not [IO.Path]::IsPathRooted($downloads)) { $downloads = Join-Path $repo $downloads }

# Built under a .partial name, so a failed run never looks like a good backup.
$name = 'dl-commander-' + (Get-Date -Format 'yyyyMMdd-HHmmss')
$final = Join-Path $Destination $name
$work = "$final.partial"
New-Item -ItemType Directory -Force -Path $work | Out-Null

# Container data. The container may be stopped, but it has to exist.
Push-Location -LiteralPath $repo
try {
    docker compose cp app:/data (Join-Path $work 'data')
    if ($LASTEXITCODE -ne 0) {
        throw "Could not copy /data from the container. Is Docker running, and has 'docker compose up' been run? Incomplete backup left in $work"
    }
}
finally { Pop-Location }

$envOut = Join-Path $work 'env'
New-Item -ItemType Directory -Force -Path $envOut | Out-Null
Get-ChildItem -LiteralPath $repo -File -Force |
    Where-Object { $_.Name -like '.env*' -and $_.Name -ne '.env.example' } |
    Copy-Item -Destination $envOut

if (-not $SkipDownloads) {
    if (Test-Path -LiteralPath $downloads) {
        $out = Join-Path $work 'downloads'
        New-Item -ItemType Directory -Force -Path $out | Out-Null
        # .dlc-edit-* are temporary files made while tags are being saved.
        Get-ChildItem -LiteralPath $downloads -Force |
            Where-Object { $_.Name -notlike '.dlc-edit-*' } |
            Copy-Item -Destination $out -Recurse -Force
    }
    else { Write-Warning "Downloads folder not found, skipped: $downloads" }
}

Rename-Item -LiteralPath $work -NewName $name

# Only folders this script named are ever removed.
Get-ChildItem -LiteralPath $Destination -Directory |
    Where-Object { $_.Name -match '^dl-commander-\d{8}-\d{6}$' } |
    Sort-Object Name -Descending |
    Select-Object -Skip $Keep |
    ForEach-Object { Remove-Item -LiteralPath $_.FullName -Recurse -Force }

Write-Host "Backup written to $final"
Write-Host 'Not included: browser settings. Export them from the Settings tab.'
