#!/bin/bash
# Admin user setup script
# Usage: ./scripts/setup-admin.sh <email> <password> <username> <displayName>

set -e

if [ $# -lt 4 ]; then
    echo "Usage: $0 <email> <password> <username> <displayName>"
    echo "Example: $0 admin@example.com 'securePass123' 'm.mohsen' 'محمد محسن'"
    exit 1
fi

EMAIL=$1
PASSWORD=$2
USERNAME=$3
DISPLAY_NAME=$4

echo "🔧 Setting up admin user..."

# Check if firebase-tools is installed
if ! command -v firebase &> /dev/null; then
    echo "❌ firebase-tools not found. Install with: npm install -g firebase-tools"
    exit 1
fi

# Create user in Firebase Auth
echo "Creating user in Firebase Auth..."
USER_RECORD=$(firebase auth:import --project=supervision-fund --format=json <<EOF
{
  "users": [{
    "email": "$EMAIL",
    "password": "$PASSWORD",
    "displayName": "$DISPLAY_NAME",
    "emailVerified": true
  }]
}
EOF
)

UID=$(echo $USER_RECORD | jq -r '.successResults[0].localId')
echo "✅ User created with UID: $UID"

# Create system_user document
echo "Creating system_user document..."
cat > /tmp/admin-user.json <<EOF
{
  "name": "$DISPLAY_NAME",
  "username": "$USERNAME",
  "role": "مدير الصندوق",
  "groupName": "جميع المجموعات",
  "permissions": [
    "dashboard",
    "members",
    "groups",
    "subscriptions",
    "payments",
    "overdue",
    "qittat",
    "marriage-aid",
    "expenses",
    "reports",
    "users",
    "settings"
  ],
  "status": "نشط",
  "createdAt": "$(date -I)"
}
EOF

firebase firestore:set --project=supervision-fund "system_users/$UID" /tmp/admin-user.json
echo "✅ system_user document created"

# Initialize member directory
echo "Initializing member directory..."
firebase functions:call initializeMemberDirectory --project=supervision-fund
echo "✅ Member directory initialized"

echo ""
echo "🎉 Admin user setup complete!"
echo "Email: $EMAIL"
echo "Username: $USERNAME"
echo "Role: مدير الصندوق"
echo ""
echo "You can now login at http://localhost:3000 (or your deployed URL)"