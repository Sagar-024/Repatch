<# 
.SYNOPSIS
    Install Repatch - Autonomous Bug Fixing Agent

.DESCRIPTION
    Downloads and installs the Repatch binary for Windows.
    Adds to PATH for current user.

.EXAMPLE
    irm repatch.dev/install.ps1 | iex
#>

param(
    [string]$Version = "latest",
    [string]$InstallDir = "$env:USERPROFILE\.repatch\bin"
)

$ErrorActionPreference = "Stop"

Write-Host "Installing Repatch..." -ForegroundColor Cyan

# Create install directory
if (-not (Test-Path $InstallDir)) {
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
}

# Determine download URL
$baseUrl = "https://github.com/Sagar-024/Repatch/releases/download"
if ($Version -eq "latest") {
    $releaseInfo = Invoke-RestMethod "https://api.github.com/repos/Sagar-024/Repatch/releases/latest"
    $Version = $releaseInfo.tag_name
}
$downloadUrl = "$baseUrl/$Version/repatch-win.exe"

Write-Host "Downloading Repatch $Version..." -ForegroundColor Yellow
$outputPath = Join-Path $InstallDir "repatch.exe"

try {
    Invoke-WebRequest -Uri $downloadUrl -OutFile $outputPath -UseBasicParsing
} catch {
    Write-Error "Failed to download binary. Please check: $downloadUrl"
    exit 1
}

# Add to PATH
$currentPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($currentPath -notlike "*$InstallDir*") {
    [Environment]::SetEnvironmentVariable("Path", "$currentPath;$InstallDir", "User")
    Write-Host "Added $InstallDir to user PATH" -ForegroundColor Green
    Write-Host "Restart your terminal or run: refreshenv" -ForegroundColor Yellow
} else {
    Write-Host "$InstallDir already in PATH" -ForegroundColor Green
}

Write-Host "`nRepatch installed successfully!" -ForegroundColor Cyan
Write-Host "Run 'repatch --help' to get started." -ForegroundColor Cyan