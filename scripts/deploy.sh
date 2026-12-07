#!/bin/bash
# Production deployment script
# Usage: ./scripts/deploy.sh

set -e

echo "🚀 Starting production deployment..."

# Check if firebase-tools is installed
if ! command -v firebase &> /dev/null; then
    echo "❌ firebase-tools not found. Install with: npm install -g firebase-tools"
    exit 1
fi

# 1. Build web app
echo "📦 Building web app..."
npm run build

# 2. Build functions
echo "🔧 Building Cloud Functions..."
cd functions
npm run build
cd ..

# 3. Deploy to Firebase
echo "☁️ Deploying to Firebase..."
firebase deploy --project=supervision-fund

echo ""
echo "✅ Deployment complete!"
echo "🌐 Hosting: https://supervision-fund.web.app"
echo "🔥 Functions: https://console.firebase.google.com/project/supervision-fund/functions"
echo "📊 Firestore: https://console.firebase.google.com/project/supervision-fund/firestore"