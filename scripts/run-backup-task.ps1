# Writes one zip backup and appends the result to backend\backups\backup-task.log.
# The Windows task "Kimz-PMS Backup" runs this script every day.
$ErrorActionPreference = 'Stop'

$backend = Join-Path (Split-Path -Parent $PSScriptRoot) 'backend'
$python = Join-Path $backend 'venv\Scripts\python.exe'
if (-Not (Test-Path $python)) {
    Write-Error "Python not found at $python"
    exit 1
}

$logDir = Join-Path $backend 'backups'
New-Item -ItemType Directory -Force -Path $logDir | Out-Null
$log = Join-Path $logDir 'backup-task.log'
$stamp = Get-Date -Format o
Add-Content -Path $log -Value "[$stamp] Backup started."

Set-Location $backend
& $python manage.py backup_data *>> $log
$code = $LASTEXITCODE
if ($code -ne 0) {
    Add-Content -Path $log -Value "[$stamp] Backup failed with exit code $code."
} else {
    Add-Content -Path $log -Value "[$stamp] Backup finished."
}
exit $code
