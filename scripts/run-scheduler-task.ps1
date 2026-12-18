# Runs pending database migrations, then starts the recurring job loop.
# The Windows task "Kimz-PMS Scheduler" runs this script at login.
$ErrorActionPreference = 'Stop'

$backend = Join-Path (Split-Path -Parent $PSScriptRoot) 'backend'
$python = Join-Path $backend 'venv\Scripts\python.exe'
if (-Not (Test-Path $python)) {
    Write-Error "Python not found at $python"
    exit 1
}

Set-Location $backend

& $python manage.py migrate --noinput
if ($LASTEXITCODE -ne 0) {
    Write-Error 'Database migrations failed. The scheduler did not start.'
    exit 1
}

& $python manage.py run_scheduler
exit $LASTEXITCODE
