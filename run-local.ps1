<#
.SYNOPSIS
    Single-command local launcher for FitCheck AI on http://localhost:8000.

.DESCRIPTION
    Prepares the Python virtual environment and frontend dependencies as needed,
    builds the React + Vite frontend bundle, applies Alembic database migrations,
    seeds initial sample items, starts the durable try-on worker in the background,
    and serves both the SPA and FastAPI (/api/v1, /docs, /openapi.json) on port 8000.
    Fails fast with a clear message if port 8000 is occupied or any step fails.
#>

[CmdletBinding()]
param()

# Use Continue so native tools that log informational output to stderr (alembic, uvicorn, npm)
# do not raise terminating PowerShell 5.1 ErrorRecords; every step checks $LASTEXITCODE explicitly.
$ErrorActionPreference = "Continue"

$RepoRoot = $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$FrontendDir = Join-Path $RepoRoot "frontend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$RequirementsFile = Join-Path $BackendDir "requirements.txt"
$ReqStampFile = Join-Path $VenvDir ".fitcheck-req.sha256"
$SeedScript = Join-Path $RepoRoot "scripts\seed.py"
$EnvFile = Join-Path $RepoRoot ".env"
$Port = 8000

function Write-Step {
    param([string]$Message)
    Write-Host "[FitCheck AI] $Message" -ForegroundColor Cyan
}

function Fail-Startup {
    param([string]$Message)
    [Console]::Error.WriteLine("[FitCheck AI] ERROR: $Message")
    exit 1
}

function Import-DotEnvIfPresent {
    param([string]$Path)
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) {
        return
    }
    foreach ($rawLine in (Get-Content -LiteralPath $Path -Encoding UTF8)) {
        $line = $rawLine.Trim()
        if (-not $line -or $line.StartsWith("#") -or -not $line.Contains("=")) {
            continue
        }
        $parts = $line.Split("=", 2)
        $key = $parts[0].Trim()
        $val = $parts[1].Trim().Trim('"').Trim("'")
        if ($key -and [string]::IsNullOrEmpty([Environment]::GetEnvironmentVariable($key, "Process"))) {
            [Environment]::SetEnvironmentVariable($key, $val, "Process")
        }
    }
}

function Test-PortOccupied {
    param([int]$TargetPort)
    try {
        $props = [System.Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties()
        foreach ($ep in $props.GetActiveTcpListeners()) {
            if ($ep.Port -eq $TargetPort) {
                return $true
            }
        }
    } catch {
        # Fall back to socket probes below if network table inspection fails.
    }

    foreach ($addr in @("127.0.0.1", "::1")) {
        $client = New-Object System.Net.Sockets.TcpClient
        try {
            $async = $client.BeginConnect($addr, $TargetPort, $null, $null)
            if ($async.AsyncWaitHandle.WaitOne(200)) {
                $client.EndConnect($async)
                return $true
            }
        } catch {
            # Not listening on this address.
        } finally {
            $client.Close()
        }
    }
    return $false
}

function Resolve-BasePython {
    $pyCmd = Get-Command "py" -ErrorAction SilentlyContinue
    if ($pyCmd) {
        & $pyCmd.Source -3.12 -c "import sys; print(sys.executable)" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            return (& $pyCmd.Source -3.12 -c "import sys; print(sys.executable)").Trim()
        }
        & $pyCmd.Source -3 -c "import sys; print(sys.executable)" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            return (& $pyCmd.Source -3 -c "import sys; print(sys.executable)").Trim()
        }
    }

    foreach ($candidate in (Get-Command "python" -All -ErrorAction SilentlyContinue)) {
        if ($candidate.Source -like "*WindowsApps\python.exe") {
            continue
        }
        & $candidate.Source -c "import sys; assert sys.version_info >= (3, 11)" 2>$null | Out-Null
        if ($LASTEXITCODE -eq 0) {
            return $candidate.Source
        }
    }

    Fail-Startup "Python 3.11+ was not found on PATH. Install Python 3.12 and re-run .\run-local.ps1."
}

function Resolve-NpmCommand {
    foreach ($name in @("npm.cmd", "npm")) {
        $cmd = Get-Command $name -ErrorAction SilentlyContinue
        if ($cmd) {
            return $cmd.Source
        }
    }
    Fail-Startup "Node.js / npm was not found on PATH. Install Node.js 20+ and re-run .\run-local.ps1."
}

if (-not (Test-Path -LiteralPath (Join-Path $BackendDir "app\main.py") -PathType Leaf)) {
    Fail-Startup "Could not locate FastAPI backend at '$BackendDir'."
}
if (-not (Test-Path -LiteralPath (Join-Path $FrontendDir "package.json") -PathType Leaf)) {
    Fail-Startup "Could not locate React frontend at '$FrontendDir'."
}

if (Test-PortOccupied -TargetPort $Port) {
    Fail-Startup "Port $Port is already in use. Stop the process using port $Port and re-run .\run-local.ps1 (port switching is disabled)."
}

Import-DotEnvIfPresent -Path $EnvFile

# Force single-origin combined local configuration unless caller explicitly overrides database/providers.
if ([string]::IsNullOrEmpty($env:APP_ENV)) { $env:APP_ENV = "development" }
if ([string]::IsNullOrEmpty($env:PAGE_FETCHER_PROVIDER)) { $env:PAGE_FETCHER_PROVIDER = "http" }
if ([string]::IsNullOrEmpty($env:ALLOWED_RETAILER_HOSTS)) { $env:ALLOWED_RETAILER_HOSTS = "*" }
if ([string]::IsNullOrEmpty($env:TRYON_PROVIDER)) { $env:TRYON_PROVIDER = "local_composite" }
$env:SERVE_FRONTEND = "true"
$env:FRONTEND_DIST_DIR = ""
$env:VITE_API_MODE = "live"
$env:VITE_API_BASE_URL = ""

Write-Step "Checking Python virtual environment in backend\.venv..."
$CreatedVenv = $false
if (-not (Test-Path -LiteralPath $VenvPython -PathType Leaf)) {
    $BasePython = Resolve-BasePython
    Write-Step "Creating Python virtual environment using $BasePython..."
    & $BasePython -m venv $VenvDir
    if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $VenvPython -PathType Leaf)) {
        Fail-Startup "Failed to create Python virtual environment at '$VenvDir'."
    }
    $CreatedVenv = $true
}

$ReqHash = (Get-FileHash -LiteralPath $RequirementsFile -Algorithm SHA256).Hash
$InstalledHash = if (Test-Path -LiteralPath $ReqStampFile -PathType Leaf) {
    (Get-Content -LiteralPath $ReqStampFile -TotalCount 1 -ErrorAction SilentlyContinue).Trim()
} else {
    ""
}

$NeedsPipInstall = $CreatedVenv -or ($ReqHash -ne $InstalledHash)
if (-not $NeedsPipInstall) {
    & $VenvPython -c "import fastapi, uvicorn, alembic, sqlalchemy, pydantic, PIL, multipart" 2>$null
    if ($LASTEXITCODE -ne 0) {
        $NeedsPipInstall = $true
    }
}

if ($NeedsPipInstall) {
    Write-Step "Installing backend dependencies from requirements.txt..."
    & $VenvPython -m pip install --disable-pip-version-check -r $RequirementsFile
    if ($LASTEXITCODE -ne 0) {
        if ($CreatedVenv -and (Test-Path -LiteralPath $VenvDir)) {
            Remove-Item -LiteralPath $VenvDir -Recurse -Force -ErrorAction SilentlyContinue
        }
        Fail-Startup "Failed to install backend Python dependencies from '$RequirementsFile'."
    }
    Set-Content -LiteralPath $ReqStampFile -Value $ReqHash -Encoding UTF8
}

$NpmCmd = Resolve-NpmCommand
$NodeModulesVite = Join-Path $FrontendDir "node_modules\.bin\vite.cmd"
if (-not (Test-Path -LiteralPath $NodeModulesVite -PathType Leaf)) {
    Write-Step "Installing frontend npm dependencies..."
    Push-Location $FrontendDir
    try {
        if (Test-Path -LiteralPath (Join-Path $FrontendDir "package-lock.json") -PathType Leaf) {
            & $NpmCmd ci
        } else {
            & $NpmCmd install
        }
        if ($LASTEXITCODE -ne 0) {
            Fail-Startup "Frontend dependency installation failed."
        }
    } finally {
        Pop-Location
    }
}

Write-Step "Building React + Vite frontend bundle for single-origin serving..."
Push-Location $FrontendDir
try {
    & $NpmCmd run build
    if ($LASTEXITCODE -ne 0) {
        Fail-Startup "Frontend production build failed (`npm run build`). Fix the build error and retry."
    }
} finally {
    Pop-Location
}

$BuiltIndex = Join-Path $FrontendDir "dist\index.html"
if (-not (Test-Path -LiteralPath $BuiltIndex -PathType Leaf)) {
    Fail-Startup "Frontend build did not produce '$BuiltIndex'."
}

Write-Step "Applying Alembic database migrations and seeding sample products..."
Push-Location $BackendDir
try {
    & $VenvPython -m alembic upgrade head
    if ($LASTEXITCODE -ne 0) {
        Fail-Startup "Database migration (`alembic upgrade head`) failed."
    }

    & $VenvPython $SeedScript
    if ($LASTEXITCODE -ne 0) {
        Fail-Startup "Sample fixture seeding (`scripts/seed.py`) failed."
    }
} finally {
    Pop-Location
}

if (Test-PortOccupied -TargetPort $Port) {
    Fail-Startup "Port $Port became occupied during startup. Free port $Port and re-run .\run-local.ps1."
}

$WorkerLogDir = Join-Path $BackendDir "tmp"
New-Item -ItemType Directory -Force -Path $WorkerLogDir | Out-Null
$WorkerOutLog = Join-Path $WorkerLogDir "tryon-worker.stdout.log"
$WorkerErrLog = Join-Path $WorkerLogDir "tryon-worker.stderr.log"

$WorkerProc = $null
Push-Location $BackendDir
try {
    Write-Step "Starting FitCheck AI durable try-on background worker..."
    $WorkerProc = Start-Process `
        -FilePath $VenvPython `
        -ArgumentList @("-m", "app.workers.tryon_worker") `
        -WorkingDirectory $BackendDir `
        -NoNewWindow `
        -RedirectStandardOutput $WorkerOutLog `
        -RedirectStandardError $WorkerErrLog `
        -PassThru

    Start-Sleep -Milliseconds 400
    if ($WorkerProc.HasExited) {
        $ErrText = if (Test-Path -LiteralPath $WorkerErrLog) {
            Get-Content -LiteralPath $WorkerErrLog -Raw
        } else {
            ""
        }
        Fail-Startup "Background try-on worker exited unexpectedly. Details: $ErrText"
    }

    Write-Host ""
    Write-Host "  FitCheck AI is starting on http://localhost:$Port" -ForegroundColor Green
    Write-Host "  App & login : http://localhost:$Port/app  |  http://localhost:$Port/login" -ForegroundColor Gray
    Write-Host "  API & docs  : http://localhost:$Port/api/v1/session  |  http://localhost:$Port/docs  |  http://localhost:$Port/openapi.json" -ForegroundColor Gray
    Write-Host "  Worker PID  : $($WorkerProc.Id) (stops automatically when you press Ctrl+C)" -ForegroundColor Gray
    Write-Host ""

    & $VenvPython -m uvicorn app.main:app --host localhost --port $Port
    if ($LASTEXITCODE -ne 0) {
        Fail-Startup "FastAPI exited with code $LASTEXITCODE."
    }
} finally {
    if ($WorkerProc -and -not $WorkerProc.HasExited) {
        Write-Step "Stopping background try-on worker (PID $($WorkerProc.Id))..."
        & taskkill /F /T /PID $WorkerProc.Id 2>$null | Out-Null
        if (-not $WorkerProc.HasExited) {
            Stop-Process -Id $WorkerProc.Id -Force -ErrorAction SilentlyContinue
        }
    }
    Pop-Location
}
