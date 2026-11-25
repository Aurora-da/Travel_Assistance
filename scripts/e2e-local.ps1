# Starts the backend and frontend locally, runs the Playwright suite against them
# and stops both servers afterwards.
#
# `npm run e2e` lets Playwright manage the servers, which is the normal flow. On
# locked-down Windows machines Playwright cannot always terminate the servers it
# started (taskkill is blocked), so this script manages the lifecycle itself.

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$python = Join-Path $root ".venv\Scripts\python.exe"
$frontendDir = Join-Path $root "frontend"

function Wait-ForUrl {
    param([string]$Url, [int]$TimeoutSeconds = 60)
    $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 2 | Out-Null
            return
        } catch {
            Start-Sleep -Milliseconds 500
        }
    }
    throw "等待服务超时: $Url"
}

function Stop-PortListeners {
    param([int[]]$Ports)
    # netstat works in restricted shells where Get-NetTCPConnection may be blocked.
    $listeners = netstat -ano | Select-String -Pattern "LISTENING"
    foreach ($line in $listeners) {
        $parts = $line.ToString().Trim() -split "\s+"
        if ($parts.Length -lt 5) { continue }
        $owner = $parts[4]
        foreach ($port in $Ports) {
            if ($parts[1].EndsWith(":$port")) {
                Stop-Process -Id $owner -Force -ErrorAction SilentlyContinue
            }
        }
    }
}

$env:DEMO_MODE = "1"
$env:DATABASE_URL = "sqlite:///./e2e.db"
$env:PUBLIC_BASE_URL = "http://127.0.0.1:5173"
$env:SESSION_SECRET = "e2e-only-secret"
$env:PDF_ENABLED = "true"
$env:AUTH_ENABLED = "true"
$env:AUTH_DEV_CODE = "true"
$env:AUTH_RESEND_SECONDS = "0"
$env:ALLOWED_ORIGINS = "http://127.0.0.1:5173,http://localhost:5173"

# create_all never alters existing tables, so always start from a clean schema.
$e2eDb = Join-Path $root "backend\e2e.db"
if (Test-Path $e2eDb) { Remove-Item -LiteralPath $e2eDb -Force }

try {
    Start-Process -FilePath $python `
        -ArgumentList "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000" `
        -WorkingDirectory (Join-Path $root "backend") -WindowStyle Hidden | Out-Null
    Start-Process -FilePath "node" `
        -ArgumentList "./node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", "5173", "--strictPort" `
        -WorkingDirectory $frontendDir -WindowStyle Hidden | Out-Null

    Wait-ForUrl "http://127.0.0.1:8000/api/health"
    Wait-ForUrl "http://127.0.0.1:5173/"

    Push-Location $frontendDir
    try {
        npx playwright test
        $exitCode = $LASTEXITCODE
    } finally {
        Pop-Location
    }
} finally {
    Stop-PortListeners -Ports 8000, 5173
}

exit $exitCode
