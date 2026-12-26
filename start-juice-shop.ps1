#Requires -Version 7.0
<#
.SYNOPSIS
    启动本地 OWASP Juice Shop，并等待首页可访问。
.DESCRIPTION
    运行已解压的 Juice Shop v20.5.0 预编译包（node build/app）。
    - 如果 Juice Shop 已在 3000 端口运行，不会重复启动。
    - 后台进程 PID 写入 logs\juice-shop.pid，日志写入 logs\。
.PARAMETER OpenBrowser
    启动并就绪后，用默认浏览器打开 http://localhost:3000。
.PARAMETER TimeoutSeconds
    等待首页就绪的最长秒数，默认 60。
.EXAMPLE
    pwsh -File .\start-juice-shop.ps1
.EXAMPLE
    pwsh -File .\start-juice-shop.ps1 -OpenBrowser
#>
[CmdletBinding()]
param(
    [switch]$OpenBrowser,
    [ValidateRange(5, 300)]
    [int]$TimeoutSeconds = 60
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
$AppDir = Join-Path $ProjectRoot 'juice-shop\juice-shop_20.5.0'
$AppEntry = Join-Path $AppDir 'build\app.js'
$LogDir = Join-Path $ProjectRoot 'logs'
$OutLog = Join-Path $LogDir 'juice-shop.out.log'
$ErrLog = Join-Path $LogDir 'juice-shop.err.log'
$PidFile = Join-Path $LogDir 'juice-shop.pid'
$Url = 'http://localhost:3000'
$HealthUrl = 'http://127.0.0.1:3000/'

function Test-JuiceShopReady {
    try {
        $response = Invoke-WebRequest -Uri $HealthUrl -TimeoutSec 3 -UseBasicParsing
        return ($response.StatusCode -eq 200 -and $response.Content -match 'OWASP Juice Shop')
    }
    catch { return $false }
}

if (-not (Test-Path -LiteralPath $AppEntry)) {
    throw "找不到 $AppEntry。请确认已将 Juice Shop 预编译包解压到 juice-shop\juice-shop_20.5.0\。"
}
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) { throw '找不到 node 命令，请先安装 Node.js 22 并确保它在 PATH 中。' }

# 已在运行就不重复启动
$listener = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $ownerPid = $listener.OwningProcess
    if (Test-JuiceShopReady) {
        Write-Host 'Juice Shop 已在运行，无需重复启动。'
        Write-Host "  地址: $Url"
        Write-Host "  PID : $ownerPid"
        if ($OpenBrowser) { Start-Process $Url }
        exit 0
    }
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$ownerPid" -ErrorAction SilentlyContinue
    $ownerName = if ($owner) { $owner.Name } else { '未知进程' }
    throw "端口 3000 已被其他进程占用：PID $ownerPid（$ownerName）。请先关闭该进程，再运行本脚本。"
}

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force }

Write-Host '正在启动 Juice Shop...'
$process = Start-Process -FilePath $node.Source -ArgumentList 'build/app' -WorkingDirectory $AppDir -RedirectStandardOutput $OutLog -RedirectStandardError $ErrLog -PassThru -WindowStyle Hidden
$process.Id | Set-Content -LiteralPath $PidFile -Encoding ascii

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
$ready = $false
while ((Get-Date) -lt $deadline) {
    if ($process.HasExited) { break }
    if (Test-JuiceShopReady) { $ready = $true; break }
    Start-Sleep -Milliseconds 500
}

if (-not $ready) {
    Write-Host "启动失败：$TimeoutSeconds 秒内首页未就绪（PID $($process.Id)）。" -ForegroundColor Red
    if ($process.HasExited) { Write-Host "进程已退出，退出码: $($process.ExitCode)" -ForegroundColor Red }
    foreach ($log in @($ErrLog, $OutLog)) {
        if ((Test-Path -LiteralPath $log) -and (Get-Item -LiteralPath $log).Length -gt 0) {
            Write-Host "--- $(Split-Path $log -Leaf) 最后 15 行 ---"
            Get-Content -LiteralPath $log -Tail 15
        }
    }
    throw 'Juice Shop 启动失败，请根据上面的日志排查。'
}

Write-Host ''
Write-Host 'Juice Shop 已启动' -ForegroundColor Green
Write-Host "  地址: $Url"
Write-Host "  PID : $($process.Id)"
Write-Host "  日志: $OutLog"
Write-Host "  PID 文件: $PidFile"
Write-Host "  停止: Stop-Process -Id $($process.Id)"
if ($OpenBrowser) { Start-Process $Url }