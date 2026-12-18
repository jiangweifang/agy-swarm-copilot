<#
.SYNOPSIS
  Install or update agy-copilot-patch (zero-MCP @github/copilot-sdk copilot-director v2) on Windows.

.EXAMPLE
  .\scripts\install.ps1
  .\scripts\install.ps1 -Link
#>
[CmdletBinding()]
param(
  [switch]$Link,
  [switch]$FixPythonPath
)

$ErrorActionPreference = "Stop"

function Require-Command([string]$Name, [string]$Hint) {
  $cmd = Get-Command $Name -ErrorAction SilentlyContinue
  if (-not $cmd) {
    throw "Required command '$Name' not found on PATH. $Hint"
  }
  return $cmd.Source
}

$repoRoot = Split-Path -Parent $PSScriptRoot
$pluginSrc = Join-Path $repoRoot "plugins\copilot-director"
$pluginDestRoot = Join-Path $env:USERPROFILE ".gemini\config\plugins"
$pluginDest = Join-Path $pluginDestRoot "copilot-director"

Write-Host "[1/5] Checking prerequisites..." -ForegroundColor Cyan
$nodeBin = Require-Command "node" "Install Node.js 20+ from https://nodejs.org/"
$npmBin  = Require-Command "npm"  "Install Node.js 20+ (includes npm) from https://nodejs.org/"
$agyBin  = Require-Command "agy"  "Install Google Antigravity CLI first."
$copilotCmd = Get-Command "copilot" -ErrorAction SilentlyContinue
$copilotBin = if ($copilotCmd) {
  $copilotCmd.Source
} elseif (Test-Path "$env:LOCALAPPDATA\GitHubCopilotCLI\copilot.exe") {
  "$env:LOCALAPPDATA\GitHubCopilotCLI\copilot.exe"
} else {
  Write-Warning "Global 'copilot' CLI not found on PATH. Ensure you have authenticated via 'copilot login' (or npm install -g @github/copilot && copilot login)."
  "(bundled via @github/copilot-sdk)"
}

Write-Host "  node:    $nodeBin"
Write-Host "  npm:     $npmBin"
Write-Host "  agy:     $agyBin"
Write-Host "  copilot: $copilotBin"

Write-Host "[2/5] Cleaning up legacy global 'copilot' MCP registration (if present)..." -ForegroundColor Cyan
$prevPref = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $agyBin mcp remove copilot *> $null
$removed = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = $prevPref
if ($removed) {
  Write-Host "  Removed legacy 'copilot' MCP server from agy."
} else {
  Write-Host "  No legacy 'copilot' MCP server registered."
}

Write-Host "[3/5] Installing dependencies and building copilot-director (@github/copilot-sdk)..." -ForegroundColor Cyan
Push-Location $pluginSrc
try {
  & $npmBin install
  if ($LASTEXITCODE -ne 0) { throw "npm install failed with exit code $LASTEXITCODE" }

  & $npmBin run build
  if ($LASTEXITCODE -ne 0) { throw "npm run build failed with exit code $LASTEXITCODE" }
} finally {
  Pop-Location
}

Write-Host "[4/5] Installing 'copilot-director' plugin..." -ForegroundColor Cyan
if (-not (Test-Path $pluginDestRoot)) {
  New-Item -ItemType Directory -Force -Path $pluginDestRoot | Out-Null
}

if ($Link) {
  if (Test-Path $pluginDest) {
    $item = Get-Item $pluginDest -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      cmd /c rmdir "$pluginDest"
    } else {
      Remove-Item -Recurse -Force $pluginDest
    }
  }
  New-Item -ItemType Junction -Path $pluginDest -Target $pluginSrc | Out-Null
  Write-Host "  Linked (Junction): $pluginDest -> $pluginSrc"
} else {
  if (Test-Path $pluginDest) {
    $item = Get-Item $pluginDest -Force
    if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) {
      cmd /c rmdir "$pluginDest"
    }
  }
  # Use robocopy /MIR so in-place updates succeed even if Antigravity holds a read lock on unchanged files.
  $null = & robocopy $pluginSrc $pluginDest /MIR /R:2 /W:1 /NFL /NDL /NJH /NJS /NP
  if ($LASTEXITCODE -ge 8) { throw "robocopy failed with exit code $LASTEXITCODE" }
  Write-Host "  Synced: $pluginSrc -> $pluginDest"
}

if ($FixPythonPath) {
  $condaDirs = @("C:\ProgramData\miniconda3", "C:\ProgramData\miniconda3\Scripts")
  if ((Test-Path $condaDirs[0]) -and (Test-Path $condaDirs[1])) {
    $current = [Environment]::GetEnvironmentVariable("Path", "User")
    $parts = @($current -split ';' | Where-Object { $_ -and $_.Trim() -ne "" })
    $filtered = @($parts | Where-Object {
      $norm = $_.TrimEnd('\').ToLowerInvariant()
      $norm -ne "c:\programdata\miniconda3" -and $norm -ne "c:\programdata\miniconda3\scripts"
    })
    [Environment]::SetEnvironmentVariable("Path", (($condaDirs + $filtered) -join ';'), "User")
    Write-Host "  Prepended Miniconda3 to User PATH."
  } else {
    Write-Warning "Miniconda3 not found at C:\ProgramData\miniconda3; skipping -FixPythonPath."
  }
}

Write-Host "[5/5] Validating plugin..." -ForegroundColor Cyan
& $agyBin plugin validate $pluginDest --strict
if ($LASTEXITCODE -ne 0) { throw "agy plugin validate failed with exit code $LASTEXITCODE" }

& $agyBin plugin list

Write-Host "`nDone! Start a new Antigravity conversation (or reload VS Code) to activate." -ForegroundColor Green
