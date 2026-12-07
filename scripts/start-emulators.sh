#!/bin/bash
# Firebase Emulator startup script for local development
# Usage: ./scripts/start-emulators.sh

set -e

echo "🔥 Starting Firebase Emulators..."

# Check if firebase-tools is installed
if ! command -v firebase &> /dev/null; then
    echo "❌ firebase-tools not found. Install with: npm install -g firebase-tools"
    exit 1
fi

# Start emulators
firebase emulators:start --project=supervision-fund