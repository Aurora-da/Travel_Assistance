# 在本地启动前后端，对其运行 Playwright 测试套件，
# 然后停止两个服务。
#
# `npm run e2e` 会让 Playwright 管理服务，这是常规流程。在受限的
# Windows 机器上，Playwright 有时无法终止它启动的服务（taskkill 被阻止），
# 因此此脚本自行管理服务生命周期。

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
    # netstat 可用于受限 shell，而 Get-NetTCPConnection 可能被阻止。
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

# create_all 不会修改已有表，因此始终从干净的结构开始。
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
