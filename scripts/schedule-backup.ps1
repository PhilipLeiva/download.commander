<#
.SYNOPSIS
  Run backup.ps1 every week through Windows Task Scheduler.
.DESCRIPTION
  Registers (or replaces) a task for the current user. It runs while you are signed in,
  which Docker Desktop needs anyway, and catches up if the PC was off at that time.
  Run it again after moving the repository. Results are in backup.log in the backup folder.
.PARAMETER Remove
  Delete the task instead.
#>
[CmdletBinding()]
param(
    [DayOfWeek]$Day = 'Sunday',
    [string]$At = '12:00',
    [switch]$Remove
)

$ErrorActionPreference = 'Stop'
$task = 'Housecast backup'
# The task's name before the app was renamed. Removed so the backup does not run twice.
Get-ScheduledTask -TaskName 'Download Commander backup' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false

if ($Remove) {
    Get-ScheduledTask -TaskName $task -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
    return
}

$script = Join-Path $PSScriptRoot 'backup.ps1'
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$script`""
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek $Day -At $At
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
Write-Host "Scheduled '$task' every $Day at $At."
