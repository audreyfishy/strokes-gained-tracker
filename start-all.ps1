<#
.SYNOPSIS
    SG Tracker v2 - Start All Services (Windows版)
.DESCRIPTION
    Backend (FastAPI) と Frontend (Vite) を同時に起動するスクリプト
.PARAMETER Background
    バックグラウンドモードで起動（ログ監視なし）
.PARAMETER LogDir
    ログファイルの出力先ディレクトリ（デフォルト: $env:TEMP）
.EXAMPLE
    .\start-all.ps1              # フォアグラウンドモード（Ctrl+Cで停止）
    .\start-all.ps1 -Background  # バックグラウンドモード
#>

param(
    [switch]$Background,
    [string]$LogDir = "$env:TEMP"
)

$ErrorActionPreference = "Stop"

# 色の設定
$Script:Colors = @{
    Green  = "Green"
    Blue   = "Cyan"
    Yellow = "Yellow"
    Red    = "Red"
}

function Write-Color {
    param([string]$Color, [string]$Text)
    Write-Host $Text -ForegroundColor $Color
}

# プロジェクトパス
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$BackendDir = Join-Path $ScriptDir "backend"
$FrontendDir = Join-Path $ScriptDir "frontend"

# Node.js の確認（PATH + よくあるインストール先を検索）
$nodePaths = @(
    (Get-Command node -ErrorAction SilentlyContinue).Source,
    "F:\Program Files\nodejs\node.exe",
    "$env:ProgramFiles\nodejs\node.exe",
    "${env:ProgramFiles(x86)}\nodejs\node.exe",
    "$env:LOCALAPPDATA\fnm\nodejs\*\node.exe"
)
$nodeExe = $null
foreach ($p in $nodePaths) {
    if ($p -and (Test-Path $p)) {
        $nodeExe = $p
        break
    }
}
if (-not $nodeExe) {
    Write-Color Red "Error: Node.js not found. Please install Node.js 18+ from https://nodejs.org/"
    exit 1
}
try {
    $nodeVersion = & $nodeExe --version 2>$null
    $majorVersion = [int]($nodeVersion -replace 'v', '' -split '\.')[0]
    if ($majorVersion -lt 18) {
        Write-Color Red "Error: Node.js 18+ required (current: $nodeVersion at $nodeExe)"
        exit 1
    }
    Write-Color Blue "  Using Node.js: $nodeVersion ($nodeExe)"
} catch {
    Write-Color Red "Error: Node.js 18 or higher is required"
    Write-Color Red "  Tried: $nodeExe"
    Write-Color Yellow "Please install Node.js from https://nodejs.org/"
    exit 1
}

Write-Color Green "========================================"
if ($Background) {
    Write-Color Green "  SG Tracker v2 - Starting Services (Background)"
} else {
    Write-Color Green "  SG Tracker v2 - Starting All Services"
}
Write-Color Green "========================================"
Write-Host ""

# ディレクトリ確認
if (-not (Test-Path $BackendDir)) {
    Write-Color Red "Error: Backend directory not found at $BackendDir"
    exit 1
}
if (-not (Test-Path $FrontendDir)) {
    Write-Color Red "Error: Frontend directory not found at $FrontendDir"
    exit 1
}

# Python 仮想環境の確認
$VenvDir = Join-Path $BackendDir "venv"
if (-not (Test-Path $VenvDir)) {
    Write-Color Red "Error: Backend virtual environment not found at $VenvDir"
    Write-Color Yellow "Please create venv first: cd backend && python -m venv venv"
    exit 1
}

# アクティベートスクリプトの確認
$ActivateScript = Join-Path $VenvDir "Scripts\Activate.ps1"
if (-not (Test-Path $ActivateScript)) {
    Write-Color Red "Error: venv activation script not found"
    exit 1
}

# ポート占有チェック（既存プロセスを終了）
$portsToCheck = @(8000, 5173, 5174)
foreach ($port in $portsToCheck) {
    $process = Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($process) {
        Write-Color Yellow "Warning: Port $port is already in use"
        try {
            $proc = Get-Process -Id $process.OwningProcess -ErrorAction SilentlyContinue
            if ($proc) {
                Write-Color Yellow "Killing existing process on port $port ($($proc.ProcessName) PID:$($proc.Id))..."
                Stop-Process -Id $process.OwningProcess -Force -ErrorAction SilentlyContinue
                Start-Sleep -Seconds 1
            }
        } catch {
            Write-Color Yellow "Could not kill process on port $port, trying anyway..."
        }
    }
}

# ログファイル
$BackendLog = Join-Path $LogDir "sg_backend.log"
$BackendErrLog = Join-Path $LogDir "sg_backend_err.log"
$FrontendLog = Join-Path $LogDir "sg_frontend.log"
$FrontendErrLog = Join-Path $LogDir "sg_frontend_err.log"

# 古いログをクリア
Remove-Item $BackendLog, $BackendErrLog, $FrontendLog, $FrontendErrLog -ErrorAction SilentlyContinue

# グローバル変数
$Script:BackendPid = $null
$Script:FrontendPid = $null
$Script:BackendTailJob = $null
$Script:FrontendTailJob = $null

# クリーンアップ関数
function Cleanup {
    Write-Host ""
    Write-Color Yellow "Shutting down services..."

    # Backend を停止
    if ($Script:BackendPid) {
        try {
            $proc = Get-Process -Id $Script:BackendPid -ErrorAction SilentlyContinue
            if ($proc) {
                Stop-Process -Id $Script:BackendPid -Force -ErrorAction SilentlyContinue
            }
        } catch {}
    }

    # Frontend を停止
    if ($Script:FrontendPid) {
        try {
            $proc = Get-Process -Id $Script:FrontendPid -ErrorAction SilentlyContinue
            if ($proc) {
                Stop-Process -Id $Script:FrontendPid -Force -ErrorAction SilentlyContinue
            }
        } catch {}
    }

    # バックグラウンドジョブを停止
    if ($Script:BackendTailJob) {
        Remove-Job $Script:BackendTailJob -Force -ErrorAction SilentlyContinue
    }
    if ($Script:FrontendTailJob) {
        Remove-Job $Script:FrontendTailJob -Force -ErrorAction SilentlyContinue
    }

    Write-Color Green "Services stopped"
}

# Ctrl+C のハンドラ
$Script:CleanupHandler = {
    Cleanup
    exit 0
}
Register-EngineEvent -SourceIdentifier PowerShell.Exiting -SupportEvent -Action $Script:CleanupHandler

# Ctrl+C シグナルハンドラ
# Ctrl+C / SIGINT ハンドラ（PowerShellクロスバージョン対応）
$Script:CtrlCPressed = $false
try {
    # PowerShell 7 では Set-CtrlHandler が使える
    if ($PSVersionTable.PSVersion.Major -ge 6) {
        [Console]::CancelKeyPress = {
            param($sender, $e)
            $e.Cancel = $true
            if (-not $Script:CtrlCPressed) {
                $Script:CtrlCPressed = $true
                Write-Host ""
                Write-Color Yellow "Ctrl+C detected..."
                Cleanup
                exit 0
            }
        }
    }
    # Windows PowerShell 5.1 では Register-EngineEvent による方法も併用
} catch {
    # エラーは無視（この機能が無くても動作には支障なし）
}

# Backend 起動
Write-Color Blue "[1/2] Starting Backend Server..."

# venv を有効化
. $ActivateScript

# uvicorn のパスを取得
$UvicornPath = try { (Get-Command uvicorn -ErrorAction Stop).Source } catch { $null }
if (-not $UvicornPath) {
    $UvicornPath = Join-Path $VenvDir "Scripts\uvicorn.exe"
}

Write-Color Blue "  Using uvicorn: $UvicornPath"

$backendArgs = @("app.main:app", "--reload", "--host", "0.0.0.0", "--port", "8000")
$backendProc = Start-Process -FilePath $UvicornPath -ArgumentList $backendArgs -NoNewWindow -RedirectStandardOutput $BackendLog -RedirectStandardError $BackendErrLog -PassThru -WorkingDirectory $BackendDir
$Script:BackendPid = $backendProc.Id
Write-Color Green "  Backend started (PID: $Script:BackendPid)"
Write-Color Green "  Log: $BackendLog"
Write-Host ""

# Backend 起動を少し待つ
Start-Sleep -Seconds 2

# Frontend 起動
Write-Color Blue "[2/2] Starting Frontend Server..."

# Frontend 起動（node.exe と同じディレクトリの npm.cmd を使う）
$npmPath = $nodeExe -replace 'node\.exe', 'npm.cmd'
if (-not (Test-Path $npmPath)) {
    $npmPath = "npm.cmd"  # PATH通ってない場合のフォールバック
}
$frontendProc = Start-Process -FilePath $npmPath -ArgumentList "run dev" -NoNewWindow -RedirectStandardOutput $FrontendLog -RedirectStandardError $FrontendErrLog -PassThru -WorkingDirectory $FrontendDir
$Script:FrontendPid = $frontendProc.Id
Write-Color Green "  Frontend started (PID: $Script:FrontendPid)"
Write-Color Green "  Log: $FrontendLog"
Write-Host ""

if ($Background) {
    Write-Color Green "========================================"
    Write-Color Green "  Services Started in Background"
    Write-Color Green "========================================"
    Write-Color Blue  "Backend:  http://localhost:8000"
    Write-Color Yellow "Frontend: http://localhost:5173 (or 5174)"
    Write-Color Green "========================================"
    Write-Host ""
    Write-Color Yellow "To stop services:"
    Write-Color Yellow "  Stop-Process -Id $Script:BackendPid -Force"
    Write-Color Yellow "  Stop-Process -Id $Script:FrontendPid -Force"
    Write-Color Yellow ""
    Write-Color Yellow "To view logs:"
    Write-Color Yellow "  Get-Content -Path '$BackendLog' -Tail 50"
    Write-Color Yellow "  Get-Content -Path '$FrontendLog' -Tail 50"
    return
}

Write-Color Green "========================================"
Write-Color Green "  All Services Running"
Write-Color Green "========================================"
Write-Color Blue  "Backend:  http://localhost:8000"
Write-Color Yellow "Frontend: http://localhost:5173 (or 5174)"
Write-Color Green "========================================"
Write-Host ""
Write-Color Yellow "Displaying logs (Press Ctrl+C to stop all services)"
Write-Color Yellow "Or run '.\start-all.ps1 -Background' for background mode"
Write-Host ""

# ログ監視（バックグラウンドジョブ）
$Script:BackendTailJob = Start-Job -Name "BackendLogTail" -ScriptBlock {
    param($logPath)
    Get-Content -Path $logPath -Wait -Tail 0
} -ArgumentList $BackendLog

$Script:FrontendTailJob = Start-Job -Name "FrontendLogTail" -ScriptBlock {
    param($logPath)
    Get-Content -Path $logPath -Wait -Tail 0
} -ArgumentList $FrontendLog

# ログを交互に表示
try {
    while ($true) {
        # Backend ログ
        $backendLines = Receive-Job $Script:BackendTailJob -ErrorAction SilentlyContinue
        foreach ($line in $backendLines) {
            Write-Host "[BACKEND] " -ForegroundColor Cyan -NoNewline
            Write-Host "$line"
        }

        # Frontend ログ
        $frontendLines = Receive-Job $Script:FrontendTailJob -ErrorAction SilentlyContinue
        foreach ($line in $frontendLines) {
            Write-Host "[FRONTEND] " -ForegroundColor Yellow -NoNewline
            Write-Host "$line"
        }

        Start-Sleep -Milliseconds 200
    }
} catch {
    # 何かあっても静かに終了
}
