# Firebase Emulator startup script for local development (Windows PowerShell)
# Usage: .\scripts\start-emulators.ps1

Write-Host "🔥 Starting Firebase Emulators..." -ForegroundColor Cyan

# Check if firebase-tools is installed
if (-not (Get-Command firebase -ErrorAction SilentlyContinue)) {
    Write-Host "❌ firebase-tools not found. Install with: npm install -g firebase-tools" -ForegroundColor Red
    exit 1
}

# Start emulators
firebase emulators:start --project=supervision-fund