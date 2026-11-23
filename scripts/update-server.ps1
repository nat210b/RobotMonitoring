<#
  Updates the Robot Monitoring app on the server from this deploy folder, with a backup and automatic rollback.
  Copied into the deploy folder as update.ps1 by `npm run deploy`. Run it from that folder, as Administrator:

    powershell -ExecutionPolicy Bypass -File .\update.ps1

  Steps: stop the service -> back up the current app folder -> copy this version in (the server's .env is kept)
  -> start the service -> check the app answers -> roll back to the backup if it does not -> keep the newest backups.
  Windows PowerShell 5.1 compatible; ASCII only (5.1 reads scripts without a BOM as ANSI).
#>
param(
  [string]$AppDir = "D:\apps\robot-monitoring",
  [string]$ServiceExe = "C:\services\RobotMonitoring\RobotMonitoring.exe",
  [string]$BackupRoot = "D:\apps\robot-monitoring-backups",
  [int]$Keep = 5,
  [int]$WaitSeconds = 60
)
$ErrorActionPreference = "Stop"
$Source = $PSScriptRoot

function Write-Step([string]$text) { Write-Host ""; Write-Host "> $text" -ForegroundColor Cyan }

function Invoke-Robocopy([string]$from, [string]$to, [string[]]$extra) {
  & robocopy $from $to /MIR /R:2 /W:2 /NFL /NDL /NJH /NJS /NP @extra | Out-Host
  # robocopy: 0-7 = success (files copied / extra files removed), 8 and up = failure
  if ($LASTEXITCODE -ge 8) { throw "robocopy $from -> $to failed (exit code $LASTEXITCODE)" }
}

function Invoke-Service([string]$command) {
  # WinSW writes to stderr for harmless cases (e.g. "stop" when already stopped). In PowerShell 5.1 that
  # becomes an error record, which would end the script under ErrorActionPreference = Stop.
  $saved = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try { $out = & $ServiceExe $command 2>&1 | Out-String } finally { $ErrorActionPreference = $saved }
  return $out.Trim()
}

function Get-AppPort {
  $envFile = Join-Path $AppDir ".env"
  if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
      if ($line -match '^\s*PORT\s*=\s*"?(\d+)"?') { return $Matches[1] }
    }
  }
  return "3000"
}

function Get-AppVersion([string]$dir) {
  # Package version from the deploy package.json, build ID from .next/BUILD_ID (both written by npm run deploy)
  $version = "?"
  $buildId = "?"
  try { $version = (Get-Content (Join-Path $dir "package.json") -Raw | ConvertFrom-Json).version } catch { }
  try { $buildId = (Get-Content (Join-Path $dir ".next\BUILD_ID") -Raw).Trim() } catch { }
  return "v$version | BuildID: $buildId"
}

function Test-AppUp {
  $port = Get-AppPort
  $deadline = (Get-Date).AddSeconds($WaitSeconds)
  while ((Get-Date) -lt $deadline) {
    try {
      $res = Invoke-WebRequest -Uri "http://localhost:$port/" -UseBasicParsing -TimeoutSec 5
      if ($res.StatusCode -eq 200) { return $true }
    } catch { }
    Start-Sleep -Seconds 2
  }
  return $false
}

# --- checks ---------------------------------------------------------------------------------------
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
  throw "Run this script as Administrator (it stops and starts the Windows service)."
}
if (-not (Test-Path (Join-Path $Source "server.js"))) { throw "No server.js next to update.ps1: run it from the new deploy folder." }
if ((Resolve-Path $Source).Path.TrimEnd('\') -eq [IO.Path]::GetFullPath($AppDir).TrimEnd('\')) {
  throw "update.ps1 is running from the app folder itself. Copy the new deploy folder somewhere else and run it from there."
}
if (-not (Test-Path $ServiceExe)) { throw "Service wrapper not found: $ServiceExe (set -ServiceExe)." }

# --- stop -----------------------------------------------------------------------------------------
Write-Step "Stopping the service"
Write-Host (Invoke-Service "stop")

# --- backup ---------------------------------------------------------------------------------------
$backup = $null
if (Test-Path (Join-Path $AppDir "server.js")) {
  $backup = Join-Path $BackupRoot ("backup-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
  Write-Step "Backing up $AppDir -> $backup"
  New-Item -ItemType Directory -Force $backup | Out-Null
  Invoke-Robocopy $AppDir $backup @()
} else {
  Write-Step "No app in $AppDir yet: first install, nothing to back up"
  New-Item -ItemType Directory -Force $AppDir | Out-Null
}

# --- copy the new version ---------------------------------------------------------------------------
Write-Step "Installing the new version into $AppDir"
$exclude = @("/XF", "update.ps1")
if (Test-Path (Join-Path $AppDir ".env")) {
  $exclude += ".env"   # keep the server's own settings
  Write-Host "Keeping the server's .env"
}
Invoke-Robocopy $Source $AppDir $exclude

# --- start and check ----------------------------------------------------------------------------------
Write-Step "Starting the service"
Write-Host (Invoke-Service "start")
if (Test-AppUp) {
  Write-Host "The app answers on port $(Get-AppPort)." -ForegroundColor Green
} elseif ($backup) {
  Write-Host "The app did not answer within $WaitSeconds s: rolling back to $backup" -ForegroundColor Yellow
  Write-Host (Invoke-Service "stop")
  Invoke-Robocopy $backup $AppDir @()
  Write-Host (Invoke-Service "start")
  if (Test-AppUp) { Write-Host "Rolled back: the previous version is running again." -ForegroundColor Yellow }
  else { Write-Host "The previous version does not answer either. Check the service logs." -ForegroundColor Red }
  exit 1
} else {
  Write-Host "The app did not answer within $WaitSeconds s and there is no backup (first install). Check the service logs and .env." -ForegroundColor Red
  exit 1
}

# --- keep the newest backups ----------------------------------------------------------------------------
if (Test-Path $BackupRoot) {
  $old = Get-ChildItem $BackupRoot -Directory -Filter "backup-*" | Sort-Object Name -Descending | Select-Object -Skip $Keep
  foreach ($dir in $old) {
    Write-Host "Removing old backup $($dir.FullName)"
    Remove-Item -Recurse -Force $dir.FullName
  }
}

Write-Step "Done"
Write-Host "Status:  $(Invoke-Service 'status')"
Write-Host "Version: $(Get-AppVersion $AppDir)" -ForegroundColor Green
if ($backup) {
  Write-Host "Before:  $(Get-AppVersion $backup)"
  Write-Host "Backup of the previous version: $backup"
}
