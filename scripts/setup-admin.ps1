# Admin user setup script (Windows PowerShell)
# Usage: .\scripts\setup-admin.ps1 -Email <email> -Password <password> -Username <username> -DisplayName <displayName>

param(
    [Parameter(Mandatory=$true)]
    [string]$Email,
    
    [Parameter(Mandatory=$true)]
    [string]$Password,
    
    [Parameter(Mandatory=$true)]
    [string]$Username,
    
    [Parameter(Mandatory=$true)]
    [string]$DisplayName
)

Write-Host "🔧 Setting up admin user..." -ForegroundColor Cyan

# Check if firebase-tools is installed
if (-not (Get-Command firebase -ErrorAction SilentlyContinue)) {
    Write-Host "❌ firebase-tools not found. Install with: npm install -g firebase-tools" -ForegroundColor Red
    exit 1
}

# Create user in Firebase Auth
Write-Host "Creating user in Firebase Auth..." -ForegroundColor Yellow
$UserRecord = firebase auth:import --project=supervision-fund --format=json @"
{
  "users": [{
    "email": "$Email",
    "password": "$Password",
    "displayName": "$DisplayName",
    "emailVerified": true
  }]
}
"@

$Uid = ($UserRecord | ConvertFrom-Json).successResults[0].localId
Write-Host "✅ User created with UID: $Uid" -ForegroundColor Green

# Create system_user document
Write-Host "Creating system_user document..." -ForegroundColor Yellow
$AdminUser = @{
    name = $DisplayName
    username = $Username
    role = "مدير الصندوق"
    groupName = "جميع المجموعات"
    permissions = @(
        "dashboard", "members", "groups", "subscriptions", 
        "payments", "overdue", "qittat", "marriage-aid", 
        "expenses", "reports", "users", "settings"
    )
    status = "نشط"
    createdAt = (Get-Date).ToString("yyyy-MM-dd")
} | ConvertTo-Json -Depth 5

$AdminUser | Out-File -FilePath "$env:TEMP\admin-user.json" -Encoding UTF8
firebase firestore:set --project=supervision-fund "system_users/$Uid" "$env:TEMP\admin-user.json"
Write-Host "✅ system_user document created" -ForegroundColor Green

# Initialize member directory
Write-Host "Initializing member directory..." -ForegroundColor Yellow
firebase functions:call initializeMemberDirectory --project=supervision-fund
Write-Host "✅ Member directory initialized" -ForegroundColor Green

Write-Host ""
Write-Host "🎉 Admin user setup complete!" -ForegroundColor Cyan
Write-Host "Email: $Email"
Write-Host "Username: $Username"
Write-Host "Role: مدير الصندوق"
Write-Host ""
Write-Host "You can now login at http://localhost:3000 (or your deployed URL)"