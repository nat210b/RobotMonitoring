<#
  Updates the Robot Monitoring app on the server from a release folder, with a backup and automatic rollback.
  Copied next to package\ as update.ps1 by `npm run deploy`:

    <root>\releases\<release name>\update.ps1
    <root>\releases\<release name>\package\

  Paths are found from where the script is: <root> is the folder above releases\, the service XML is searched
  in <root>, and the app folder is the XML's <workingdirectory>. Every path can also be given as a parameter.

    powershell -ExecutionPolicy Bypass -File .\update.ps1 -CheckOnly   # show the paths, change nothing
    powershell -ExecutionPolicy Bypass -File .\update.ps1              # update (as Administrator)

  Only the files and folders that are in package\ are replaced in the app folder; anything else there
  (releases\, logs\, the service files) is left alone, and an existing .env is never overwritten.
  Windows PowerShell 5.1 compatible; ASCII only (5.1 reads scripts without a BOM as ANSI).
#>
param(
  [string]$Root,
  [string]$AppDir,
  [string]$ServiceExe,
  [string]$BackupRoot,
  [int]$Keep = 5,
  [int]$WaitSeconds = 60,
  [switch]$CheckOnly,
  # for a test on a copy of the folders: copy and back up, but do not touch any service
  [switch]$SkipService
)
$ErrorActionPreference = "Stop"
$Source = Join-Path $PSScriptRoot "package"

function Write-Step([string]$text) { Write-Host ""; Write-Host "> $text" -ForegroundColor Cyan }

function Get-FullDir([string]$path) { return [IO.Path]::GetFullPath($path).TrimEnd('\') }

# Copies one file or folder of $from into $to (a folder is mirrored)
function Copy-Entry([string]$from, [string]$to, [string]$name) {
  $item = Join-Path $from $name
  if (Test-Path -LiteralPath $item -PathType Container) {
    & robocopy $item (Join-Path $to $name) /MIR /R:2 /W:2 /NFL /NDL /NJH /NJS /NP | Out-Host
    # robocopy: 0-7 = success, 8 and up = failure
    if ($LASTEXITCODE -ge 8) { throw "robocopy $item failed (exit code $LASTEXITCODE)" }
  } else {
    Copy-Item -LiteralPath $item -Destination (Join-Path $to $name) -Force
  }
}

function Find-ServiceXml([string]$dir) {
  $files = @(Get-ChildItem -LiteralPath $dir -Filter *.xml -File)
  foreach ($sub in Get-ChildItem -LiteralPath $dir -Directory | Where-Object { @("releases", "node_modules", "logs", ".next") -notcontains $_.Name }) {
    $files += @(Get-ChildItem -LiteralPath $sub.FullName -Filter *.xml -File)
  }
  $found = @($files | Where-Object { (Get-Content -LiteralPath $_.FullName -Raw) -match "<service>" })
  if ($found.Count -gt 1) { throw "More than one service XML under $dir ($($found.Name -join ', ')): give -ServiceExe." }
  if ($found.Count -eq 1) { return $found[0].FullName }
  return $null
}

function Invoke-Service([string]$command) {
  if ($SkipService) { return "(service skipped: $command)" }
  # WinSW writes to stderr for harmless cases (e.g. "stop" when already stopped). In PowerShell 5.1 that
  # becomes an error record, which would end the script under ErrorActionPreference = Stop.
  $saved = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  try { $out = & $ServiceExe $command 2>&1 | Out-String } finally { $ErrorActionPreference = $saved }
  return $out.Trim()
}

function Get-AppPort {
  # PORT in the service XML wins over the app's .env, as it does at runtime
  if ($script:XmlFile -and (Test-Path $script:XmlFile)) {
    $node = ([xml](Get-Content $script:XmlFile -Raw)).SelectSingleNode("/service/env[@name='PORT']")
    if ($node) { return $node.value }
  }
  $envFile = Join-Path $AppDir ".env"
  if (Test-Path $envFile) {
    foreach ($line in Get-Content $envFile) {
      if ($line -match '^\s*PORT\s*=\s*"?(\d+)"?') { return $Matches[1] }
    }
  }
  return "3000"
}

function Get-AppVersion([string]$dir) {
  $version = "?"
  $buildId = "?"
  try { $version = (Get-Content (Join-Path $dir "package.json") -Raw | ConvertFrom-Json).version } catch { }
  try { $buildId = (Get-Content (Join-Path $dir ".next\BUILD_ID") -Raw).Trim() } catch { }
  return "v$version | BuildID: $buildId"
}

function Test-AppUp {
  if ($SkipService) { return $true }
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

# --- find the paths ---------------------------------------------------------------------------------
if (-not (Test-Path (Join-Path $Source "server.js"))) { throw "No package\server.js next to update.ps1: extract the whole zip into one folder." }
if (-not $Root) {
  $parent = Split-Path $PSScriptRoot -Parent
  if ($parent -and (Split-Path $parent -Leaf) -eq "releases") { $Root = Split-Path $parent -Parent }
  elseif ($parent -and (Split-Path $PSScriptRoot -Leaf) -like "update-*") { $Root = $parent }  # Server 35: <root>\update-<app>-<date>\
  elseif (-not $AppDir) { throw "update.ps1 is not under <root>\releases\<release>\ or <root>\update-*\: give -Root or -AppDir." }
  else { $Root = $AppDir }
}
$Root = Get-FullDir $Root

if ($ServiceExe) { $XmlFile = [IO.Path]::ChangeExtension($ServiceExe, ".xml") }
else {
  $XmlFile = Find-ServiceXml $Root
  if ($XmlFile) { $ServiceExe = [IO.Path]::ChangeExtension($XmlFile, ".exe") }
}
if (-not $AppDir) {
  $AppDir = $Root
  if ($XmlFile -and (Test-Path $XmlFile)) {
    $node = ([xml](Get-Content $XmlFile -Raw)).SelectSingleNode("/service/workingdirectory")
    if ($node) { $AppDir = $node.InnerText.Replace("%BASE%", (Split-Path $XmlFile -Parent)) }
  }
}
$AppDir = Get-FullDir $AppDir
if (-not $BackupRoot) { $BackupRoot = $Root + "_backups" }

# never replaced, even if the package has them
$protected = @("releases", "logs", "update.ps1")
if ($ServiceExe) {
  $base = [IO.Path]::GetFileNameWithoutExtension($ServiceExe)
  $protected += "$base.exe", "$base.xml"
}
$entries = @(Get-ChildItem -LiteralPath $Source -Force | ForEach-Object { $_.Name } | Where-Object { $protected -notcontains $_ -and $_ -ne ".env" })
$installed = Test-Path (Join-Path $AppDir "server.js")

Write-Step "Paths"
Write-Host "Root:       $Root"
Write-Host "App folder: $AppDir"
Write-Host "Service:    $(if ($ServiceExe) { $ServiceExe } else { '(not found)' })"
Write-Host "Port:       $(Get-AppPort)"
Write-Host "Backups:    $BackupRoot"
Write-Host "Installed:  $(if ($installed) { Get-AppVersion $AppDir } else { 'no server.js in the app folder' })"
Write-Host "New:        $(Get-AppVersion $Source)"
Write-Host "Replaces:   $($entries -join ', ')"

# --- checks ---------------------------------------------------------------------------------------
$problems = @()
if (-not $installed) { $problems += "No server.js in the app folder $AppDir : check the paths (give -AppDir)." }
if ($AppDir -eq (Get-FullDir $Source)) { $problems += "The app folder is the package folder itself." }
if (-not $SkipService) {
  if (-not $ServiceExe -or -not (Test-Path $ServiceExe)) { $problems += "Service wrapper not found: give -ServiceExe <path to the service .exe>." }
  $principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
  if (-not $CheckOnly -and -not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    $problems += "Run this script as Administrator (it stops and starts the Windows service)."
  }
}
if ($problems) {
  Write-Host ""
  $problems | ForEach-Object { Write-Host "PROBLEM: $_" -ForegroundColor Red }
  exit 1
}
if ($CheckOnly) {
  Write-Step "Check only: nothing was changed"
  exit 0
}

# --- stop and back up ---------------------------------------------------------------------------------
Write-Step "Stopping the service"
Write-Host (Invoke-Service "stop")

$backup = Join-Path $BackupRoot ("backup-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
Write-Step "Backing up -> $backup"
New-Item -ItemType Directory -Force $backup | Out-Null
try {
  foreach ($name in $entries) {
    if (Test-Path -LiteralPath (Join-Path $AppDir $name)) { Copy-Entry $AppDir $backup $name }
  }
} catch {
  Write-Host (Invoke-Service "start")
  throw
}

# --- install, start and check -------------------------------------------------------------------------
$ok = $false
try {
  Write-Step "Installing the new version into $AppDir"
  foreach ($name in $entries) { Copy-Entry $Source $AppDir $name }
  if ((Test-Path (Join-Path $Source ".env")) -and -not (Test-Path (Join-Path $AppDir ".env"))) {
    Copy-Entry $Source $AppDir ".env"
  }
  Write-Step "Starting the service"
  Write-Host (Invoke-Service "start")
  $ok = Test-AppUp
} catch {
  Write-Host "$_" -ForegroundColor Red
}
if (-not $ok) {
  Write-Host "The new version did not start: rolling back to $backup" -ForegroundColor Yellow
  Write-Host (Invoke-Service "stop")
  foreach ($item in Get-ChildItem -LiteralPath $backup -Force) { Copy-Entry $backup $AppDir $item.Name }
  Write-Host (Invoke-Service "start")
  if (Test-AppUp) { Write-Host "Rolled back: the previous version is running again." -ForegroundColor Yellow }
  else { Write-Host "The previous version does not answer either. Check the service logs." -ForegroundColor Red }
  exit 1
}

# --- keep the newest backups ----------------------------------------------------------------------------
$old = Get-ChildItem $BackupRoot -Directory -Filter "backup-*" | Sort-Object Name -Descending | Select-Object -Skip $Keep
foreach ($dir in $old) {
  Write-Host "Removing old backup $($dir.FullName)"
  Remove-Item -Recurse -Force $dir.FullName
}

Write-Step "Done"
Write-Host "Status:  $(Invoke-Service 'status')"
Write-Host "Version: $(Get-AppVersion $AppDir)" -ForegroundColor Green
Write-Host "Before:  $(Get-AppVersion $backup)"
Write-Host "Backup of the previous version: $backup"
