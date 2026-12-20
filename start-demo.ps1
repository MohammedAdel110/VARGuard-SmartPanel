<#
.SYNOPSIS
    Build the VARGuard Smart Panel frontend (if needed) and start FastAPI on 0.0.0.0:8000.
.DESCRIPTION
    Serves the entire application (Kiosk HMI, Engineer Mobile PWA, Simulator, WebSocket,
    REST API, Service Worker, and PWA manifest/icons) from a single HTTP port so a single
    Cloudflare Quick Tunnel exposes everything over HTTPS:

        cloudflared tunnel --url http://127.0.0.1:8000

.PARAMETER Rebuild
    Force a fresh `npm run build` of the frontend even if `frontend/dist/index.html` already exists.
.PARAMETER Port
    TCP port to bind Uvicorn on (default: 8000).
.PARAMETER BindHost
    Interface address to bind Uvicorn on (default: 0.0.0.0).
#>

[CmdletBinding()]
param(
    [switch]$Rebuild,
    [int]$Port = 8000,
    [string]$BindHost = "0.0.0.0"
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$FrontendDir = Join-Path $RepoRoot "frontend"
$BackendDir = Join-Path $RepoRoot "backend"
$DistIndex = Join-Path $FrontendDir "dist\index.html"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$BackendEnv = Join-Path $BackendDir ".env"

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  VARGuard Smart Panel - Single-Port Production Demo Runner" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan

# 1. Build frontend if needed (or when -Rebuild is passed)
if ($Rebuild -or -not (Test-Path $DistIndex)) {
    Write-Host "[1/2] Building frontend production bundle..." -ForegroundColor Yellow
    Push-Location $FrontendDir
    try {
        if (-not (Test-Path (Join-Path $FrontendDir "node_modules"))) {
            Write-Host "      Installing frontend npm dependencies..." -ForegroundColor DarkGray
            npm install
            if ($LASTEXITCODE -ne 0) {
                throw "npm install failed with exit code $LASTEXITCODE"
            }
        }
        npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "Frontend build failed with exit code $LASTEXITCODE"
        }
    }
    finally {
        Pop-Location
    }
    Write-Host "      Frontend bundle ready: frontend\dist" -ForegroundColor Green
}
else {
    Write-Host "[1/2] Using existing frontend bundle: frontend\dist (pass -Rebuild to force rebuild)" -ForegroundColor Green
}

# 2. Resolve backend Python executable
if (Test-Path $VenvPython) {
    $PythonExe = $VenvPython
}
else {
    $PythonExe = "python"
    Write-Warning "backend\.venv not found; falling back to system 'python'."
}

if (-not (Test-Path $BackendEnv)) {
    Write-Host ""
    Write-Host "  Tip: For real Web Push over HTTPS, generate VAPID keys into backend\.env:" -ForegroundColor DarkYellow
    Write-Host "       $PythonExe backend\scripts\generate_vapid.py" -ForegroundColor DarkYellow
}

Write-Host ""
Write-Host "[2/2] Starting FastAPI + SPA server on http://${BindHost}:${Port}" -ForegroundColor Yellow
Write-Host "      Kiosk HMI    : http://127.0.0.1:${Port}/kiosk" -ForegroundColor White
Write-Host "      Mobile PWA   : http://127.0.0.1:${Port}/mobile" -ForegroundColor White
Write-Host "      Simulator    : http://127.0.0.1:${Port}/simulator" -ForegroundColor White
Write-Host "      API Docs     : http://127.0.0.1:${Port}/docs" -ForegroundColor White
Write-Host ""
Write-Host "      Expose over HTTPS (in another terminal):" -ForegroundColor Cyan
Write-Host "      cloudflared tunnel --url http://127.0.0.1:${Port}" -ForegroundColor Green
Write-Host ""

Push-Location $BackendDir
try {
    & $PythonExe -m uvicorn app.main:app --host $BindHost --port $Port
    exit $LASTEXITCODE
}
finally {
    Pop-Location
}
