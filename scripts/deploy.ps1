# Production deployment script (Windows PowerShell)
# Usage: .\scripts\deploy.ps1

Write-Host "🚀 Starting production deployment..." -ForegroundColor Cyan

# Check if firebase-tools is installed
if (-not (Get-Command firebase -ErrorAction SilentlyContinue)) {
    Write-Host "❌ firebase-tools not found. Install with: npm install -g firebase-tools" -ForegroundColor Red
    exit 1
}

# 1. Build web app
Write-Host "📦 Building web app..." -ForegroundColor Yellow
npm run build

# 2. Build functions
Write-Host "🔧 Building Cloud Functions..." -ForegroundColor Yellow
cd functions
npm run build
cd ..

# 3. Deploy to Firebase
Write-Host "☁️ Deploying to Firebase..." -ForegroundColor Yellow
firebase deploy --project=supervision-fund

Write-Host ""
Write-Host "✅ Deployment complete!" -ForegroundColor Green
Write-Host "🌐 Hosting: https://supervision-fund.web.app"
Write-Host "🔥 Functions: https://console.firebase.google.com/project/supervision-fund/functions"
Write-Host "📊 Firestore: https://console.firebase.google.com/project/supervision-fund/firestore"