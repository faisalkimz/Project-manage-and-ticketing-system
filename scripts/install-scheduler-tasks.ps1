# Registers two Windows Task Scheduler tasks for the current user:
#   Kimz-PMS Scheduler - starts at logon, runs scripts\run-scheduler-task.ps1
#   Kimz-PMS Backup    - runs daily at BackupTime, runs scripts\run-backup-task.ps1
#
# Usage:
#   .\scripts\install-scheduler-tasks.ps1
#   .\scripts\install-scheduler-tasks.ps1 -BackupTime "03:30"
#   .\scripts\install-scheduler-tasks.ps1 -SkipBackup
#   .\scripts\install-scheduler-tasks.ps1 -Uninstall
param(
    [string]$BackupTime = '02:00',
    [switch]$SkipScheduler,
    [switch]$SkipBackup,
    [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
$scripts = $PSScriptRoot
$userId = "$env:USERDOMAIN\$env:USERNAME"
$schedulerTask = 'Kimz-PMS Scheduler'
$backupTask = 'Kimz-PMS Backup'

function Remove-KimzTask {
    param([string]$Name)
    $existing = Get-ScheduledTask -TaskName $Name -ErrorAction SilentlyContinue
    if ($existing) {
        Unregister-ScheduledTask -TaskName $Name -Confirm:$false
        Write-Host "Removed task: $Name" -ForegroundColor Yellow
    } else {
        Write-Host "Task not found: $Name" -ForegroundColor DarkGray
    }
}

function Register-KimzTask {
    param(
        [string]$Name,
        [string]$ScriptPath,
        [object]$Trigger,
        [string]$Description
    )
    if (-Not (Test-Path $ScriptPath)) {
        Write-Error "Script not found: $ScriptPath"
        return
    }
    $action = New-ScheduledTaskAction -Execute 'powershell.exe' -Argument (
        "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$ScriptPath`""
    )
    $principal = New-ScheduledTaskPrincipal -UserId $userId -LogonType Interactive -RunLevel Limited
    Register-ScheduledTask -TaskName $Name -Action $action -Trigger $Trigger `
        -Principal $principal -Description $Description -Force | Out-Null
    Write-Host "Registered task: $Name" -ForegroundColor Green
}

if ($Uninstall) {
    if (-Not $SkipScheduler) { Remove-KimzTask -Name $schedulerTask }
    if (-Not $SkipBackup) { Remove-KimzTask -Name $backupTask }
    exit 0
}

if (-Not $SkipScheduler) {
    $trigger = New-ScheduledTaskTrigger -AtLogOn -User $userId
    Register-KimzTask -Name $schedulerTask `
        -ScriptPath (Join-Path $scripts 'run-scheduler-task.ps1') `
        -Trigger $trigger `
        -Description 'Runs pending migrations and starts the Kimz-PMS scheduler loop.'
}

if (-Not $SkipBackup) {
    $trigger = New-ScheduledTaskTrigger -Daily -At $BackupTime
    Register-KimzTask -Name $backupTask `
        -ScriptPath (Join-Path $scripts 'run-backup-task.ps1') `
        -Trigger $trigger `
        -Description 'Writes a zip backup with the database data and uploaded media.'
}

Write-Host ""
Write-Host "Done. Check the tasks with: Get-ScheduledTask -TaskName 'Kimz-PMS*'" -ForegroundColor Cyan
Write-Host "Logs: backend\backups\backup-task.log" -ForegroundColor Cyan
