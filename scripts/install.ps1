<#
.SYNOPSIS
  Install or update agy-copilot-patch (upstream unveroleone/copilot-mcp + copilot-director plugin) on Windows.

.EXAMPLE
  .\scripts\install.ps1
  .\scripts\install.ps1 -Model "gpt-6-astra" -Link
  .\scripts\install.ps1 -SkipMcpBuild -Link
#>
[CmdletBinding()]
param(
  [string]$Model = "gpt-6-astra",
  [string]$CopilotMcpDir = (Join-Path $env:USERPROFILE ".gemini\antigravity\scratch\copilot-mcp"),
  [switch]$Link,
  [switch]$SkipMcpBuild,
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
$gitBin  = Require-Command "git"  "Install Git from https://git-scm.com/"
$agyBin  = Require-Command "agy"  "Install Google Antigravity CLI first."
$copilotCmd = Get-Command "copilot" -ErrorAction SilentlyContinue
$copilotBin = if ($copilotCmd) {
  $copilotCmd.Source
} elseif (Test-Path "$env:LOCALAPPDATA\GitHubCopilotCLI\copilot.exe") {
  "$env:LOCALAPPDATA\GitHubCopilotCLI\copilot.exe"
} else {
  throw "GitHub Copilot CLI ('copilot') not found. Run: npm install -g @github/copilot && copilot login"
}

Write-Host "  node:    $nodeBin"
Write-Host "  git:     $gitBin"
Write-Host "  agy:     $agyBin"
Write-Host "  copilot: $copilotBin"

if (-not $SkipMcpBuild) {
  Write-Host "[2/5] Cloning / updating upstream unveroleone/copilot-mcp..." -ForegroundColor Cyan
  if (Test-Path (Join-Path $CopilotMcpDir ".git")) {
    Push-Location $CopilotMcpDir
    try {
      git pull --ff-only
    } finally {
      Pop-Location
    }
  } else {
    $parent = Split-Path -Parent $CopilotMcpDir
    if (-not (Test-Path $parent)) { New-Item -ItemType Directory -Force -Path $parent | Out-Null }
    git clone https://github.com/unveroleone/copilot-mcp.git $CopilotMcpDir
  }

  Write-Host "  Installing dependencies and building..."
  Push-Location $CopilotMcpDir
  try {
    # Note: pnpm v11 may exit non-zero on ERR_PNPM_IGNORED_BUILDS (esbuild devDependency),
    # which does not affect TypeScript compilation via `pnpm build`.
    $prevPref = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    npx -y pnpm install --frozen-lockfile
    $ErrorActionPreference = $prevPref

    npx -y pnpm build
    if ($LASTEXITCODE -ne 0) { throw "pnpm build failed with exit code $LASTEXITCODE" }
  } finally {
    Pop-Location
  }
} else {
  Write-Host "[2/5] Skipping upstream copilot-mcp clone/build (-SkipMcpBuild)." -ForegroundColor Yellow
}

$distIndex = Join-Path $CopilotMcpDir "dist\index.js"
if (-not (Test-Path $distIndex)) {
  throw "Compiled entrypoint not found: $distIndex"
}

Write-Host "[3/5] Registering global 'copilot' MCP server in agy..." -ForegroundColor Cyan
& $agyBin mcp add `
  --env "COPILOT_MCP_BIN=$copilotBin" `
  --env "COPILOT_MODEL=$Model" `
  copilot `
  $nodeBin `
  $distIndex
if ($LASTEXITCODE -ne 0) { throw "agy mcp add failed with exit code $LASTEXITCODE" }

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

Write-Host "[5/5] Validating plugin and verifying registration..." -ForegroundColor Cyan
& $agyBin plugin validate $pluginDest --strict
if ($LASTEXITCODE -ne 0) { throw "agy plugin validate failed with exit code $LASTEXITCODE" }

& $agyBin mcp list
& $agyBin plugin list

Write-Host "`nDone! Start a new Antigravity conversation (or reload VS Code) to activate." -ForegroundColor Green
