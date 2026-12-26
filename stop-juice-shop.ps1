#Requires -Version 7.0
<#
.SYNOPSIS
    停止本地 OWASP Juice Shop。
.DESCRIPTION
    通过 3000 端口监听进程和 logs\juice-shop.pid 查找目标。
    只有 node.exe 且命令行为 build/app 的进程才会被停止，避免误杀占用 3000 的其他程序。
    脚本可重复执行：未在运行时会正常退出并清理过期 PID 文件。
.PARAMETER TimeoutSeconds
    等待进程退出并释放 3000 端口的最长秒数，默认 10。
.EXAMPLE
    pwsh -File .\stop-juice-shop.ps1
#>
[CmdletBinding()]
param(
    [ValidateRange(1, 60)]
    [int]$TimeoutSeconds = 10
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
$LogDir = Join-Path $ProjectRoot 'logs'
$PidFile = Join-Path $LogDir 'juice-shop.pid'
$Port = 3000

function Get-ProcessRecord([int]$ProcessId) {
    return Get-CimInstance Win32_Process -Filter "ProcessId=$ProcessId" -ErrorAction SilentlyContinue
}

function Test-IsJuiceShopProcess([int]$ProcessId) {
    $process = Get-ProcessRecord $ProcessId
    if (-not $process) { return $false }
    if ($process.Name -ne 'node.exe') { return $false }
    return ([string]$process.CommandLine -match 'build[\\/]+app')
}

# 1. 找到 3000 端口监听进程，并确认它确实是本项目的 Juice Shop
$targetIds = @()
$listener = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($listener) {
    $listenerPid = [int]$listener.OwningProcess
    if (-not (Test-IsJuiceShopProcess $listenerPid)) {
        $owner = Get-ProcessRecord $listenerPid
        $ownerName = if ($owner) { $owner.Name } else { '未知进程' }
        Write-Host "端口 $Port 被其他进程占用：PID $listenerPid（$ownerName），它不是本项目的 Juice Shop，未停止任何进程。" -ForegroundColor Red
        exit 1
    }
    $targetIds += $listenerPid
}

# 2. 补充 PID 文件中的进程（正常情况下与端口监听进程相同）
if (Test-Path -LiteralPath $PidFile) {
    $raw = (Get-Content -LiteralPath $PidFile -Raw -ErrorAction SilentlyContinue)
    $filePid = 0
    if ($raw -and [int]::TryParse($raw.Trim(), [ref]$filePid) -and $filePid -gt 0) {
        if (($targetIds -notcontains $filePid) -and (Test-IsJuiceShopProcess $filePid)) {
            $targetIds += $filePid
        }
    }
}

if ($targetIds.Count -eq 0) {
    if (Test-Path -LiteralPath $PidFile) {
        Remove-Item -LiteralPath $PidFile -Force
        Write-Host '已清理过期的 PID 文件。'
    }
    Write-Host "Juice Shop 当前未在运行（$Port 端口无监听）。"
    exit 0
}

foreach ($targetId in $targetIds) {
    if (Get-Process -Id $targetId -ErrorAction SilentlyContinue) {
        Stop-Process -Id $targetId -Force -ErrorAction Stop
        Write-Host "已停止 Juice Shop 进程 PID $targetId。"
    }
}

# 3. 等进程退出并确认端口释放
$deadline = (Get-Date).AddSeconds($TimeoutSeconds)
do {
    $remaining = @($targetIds | Where-Object { Get-Process -Id $_ -ErrorAction SilentlyContinue })
    $stillListening = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue).Count -gt 0
    if ($remaining.Count -eq 0 -and -not $stillListening) { break }
    Start-Sleep -Milliseconds 300
} while ((Get-Date) -lt $deadline)

if ($remaining.Count -gt 0 -or $stillListening) {
    throw "停止超时：PID $($remaining -join ', ') 仍在运行，或 $Port 端口仍有监听。请检查权限后重试。"
}

if (Test-Path -LiteralPath $PidFile) { Remove-Item -LiteralPath $PidFile -Force }
Write-Host "Juice Shop 已停止，$Port 端口已释放。"