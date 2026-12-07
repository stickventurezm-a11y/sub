# Supervision Fund - Deployment Guide

## 📋 Overview
This guide covers deploying the Supervision Fund app to production using **only free Firebase services** (Spark plan).

---

## 🔥 Prerequisites

1. **Firebase Account** - Free tier (Spark plan)
2. **Node.js 20+** installed
3. **Firebase CLI** installed: `npm install -g firebase-tools`
4. **Git** for version control

---

## 🚀 Quick Start (Local Development)

```bash
# 1. Clone and install dependencies
git clone <your-repo>
cd Supervision_Fund_mobile
npm install
cd functions && npm install && cd ..

# 2. Start emulators (includes Auth, Firestore, Functions, Hosting)
./scripts/start-emulators.ps1  # Windows
# OR
./scripts/start-emulators.sh   # Linux/Mac

# 3. In another terminal, start Vite dev server
npm run dev

# 4. Open http://localhost:3000
# 5. Open Emulator UI at http://localhost:4000
```

---

## 👤 Initial Admin Setup (Run Once)

### Option A: Using Setup Script (Recommended)
```bash
# Windows PowerShell
.\scripts\setup-admin.ps1 -Email "admin@example.com" -Password "securePass123" -Username "m.mohsen" -DisplayName "محمد محسن"

# Linux/Mac
./scripts/setup-admin.sh admin@example.com 'securePass123' m.mohsen 'محمد محسن'
```

### Option B: Manual Setup
1. Create user in Firebase Console → Authentication → Add user
2. Copy the UID
3. In Firestore, create document `system_users/{UID}`:
```json
{
  "name": "محمد محسن",
  "username": "m.mohsen",
  "role": "مدير الصندوق",
  "groupName": "جميع المجموعات",
  "permissions": ["dashboard","members","groups","subscriptions","payments","overdue","qittat","marriage-aid","expenses","reports","users","settings"],
  "status": "نشط",
  "createdAt": "2026-01-15"
}
```
4. Call Cloud Function to initialize member directory:
```bash
firebase functions:call initializeMemberDirectory --project=supervision-fund
```

---

## 📦 Production Deployment

### 1. Build the Web App
```bash
npm run build
# Output: dist/ folder
```

### 2. Build Cloud Functions
```bash
cd functions
npm run build
cd ..
```

### 3. Deploy to Firebase (Free Tier)
```bash
# Deploy everything
firebase deploy --project=supervision-fund

# Or deploy selectively
firebase deploy --only hosting,firestore,rules,functions --project=supervision-fund
```

### 4. Verify Deployment
- Hosting: `https://supervision-fund.web.app`
- Functions: Check Firebase Console → Functions
- Firestore Rules: Check Firebase Console → Firestore → Rules
- Indexes: Check Firebase Console → Firestore → Indexes

---

## 💰 Free Tier Limits (Spark Plan)

| Service | Limit |
|---------|-------|
| **Firestore** | 1 GB storage, 50K reads/day, 20K writes/day, 20K deletes/day |
| **Auth** | Unlimited users, 10K email/password verifications/month |
| **Functions** | 2M invocations/month, 400K GB-seconds/month, 200K CPU-seconds/month, 5 GB outbound/month |
| **Hosting** | 10 GB storage, 360 MB/day transfer |
| **Emulators** | Unlimited local usage |

✅ **All well within limits for a family fund app**

---

## 🔐 Security Rules Summary

| Collection | Read Access | Write Access |
|------------|-------------|--------------|
| `system_users` | Owner, Admin | Admin only |
| `members` | Admin, Group Leader (own group) | Admin only |
| `member_directory` | All authenticated | Admin only |
| `groups` | Admin, Group Leader (own group), Qitta Manager | Admin only |
| `member_subscriptions` | Admin, Group Leader (own group) | Admin only |
| `dues` | Admin, Group Leader (own group) | Admin only |
| `payments` | Admin, Group Leader (own group) | Admin only |
| `cash_transactions` | Admin, Group Leader (own group) | Admin only |
| `qittat` | Admin, Qitta Manager | Admin, Qitta Manager |
| `marriage_aids` | Admin | Admin only |
| `expenses` | Admin | Admin only |
| `year_configs` | All authenticated | Admin only |
| `fund_settings` | All authenticated | Admin only |

---

## 👥 User Roles

| Role | Permissions | Description |
|------|-------------|-------------|
| **مدير الصندوق** (Admin) | All 12 pages | Full access |
| **رئيس المجموعة** (Group Leader) | Dashboard, Members, Groups, Subscriptions, Overdue, Reports | Own group only |
| **مسؤول القِطّات** (Qitta Manager) | Qittat only | Limited member data via `member_directory` |

---

## 🔧 Custom Claims Sync

Cloud Functions automatically sync `system_users` changes to Firebase Auth custom claims:

1. **On user create/update**: `syncCustomClaims` trigger updates claims
2. **Claims include**: `role`, `group_id`, `permissions`, `status`
3. **Client**: `AuthContext.syncCustomClaims()` forces token refresh on login

---

## 📱 Capacitor Mobile Build

### Android
```bash
# 1. Build web assets
npm run build

# 2. Sync to Capacitor
npx cap sync android

# 3. Open in Android Studio
npx cap open android

# 4. Build APK/AAB in Android Studio
# Note: Requires Java 21 (configured in android/app/build.gradle)
```

### iOS (Requires Mac)
```bash
npm run build
npx cap sync ios
npx cap open ios
# Build in Xcode
```

---

## 🧪 Testing Checklist

### Local Emulator Testing
- [ ] Login as Admin → verify all pages accessible
- [ ] Login as Group Leader → verify only own group data visible
- [ ] Login as Qitta Manager → verify only Qittat page + member_directory access
- [ ] Add member → verify appears in Firestore + member_directory
- [ ] Archive member → verify member_directory updated
- [ ] Create qitta → verify participant selection works for all roles

### Production Testing
- [ ] Deploy rules/indexes/functions
- [ ] Create test users for each role
- [ ] Verify custom claims sync (wait ~10 seconds after user update)
- [ ] Test Android APK on real device
- [ ] Verify offline behavior (Capacitor caches web assets)

---

## 🐛 Troubleshooting

### "Permission denied" on Firestore
- Check custom claims: `firebase auth:export users.json` → verify `role`, `group_id`, `permissions`
- Force token refresh: Call `syncCustomClaims()` in browser console
- Check rules in Firebase Console → Firestore → Rules

### Custom claims not updating
- Check Functions logs: `firebase functions:log --project=supervision-fund`
- Verify `syncCustomClaims` trigger deployed
- Wait 10-30 seconds for propagation

### Android build fails
- Ensure Java 21: `java -version` (should show 21.x)
- Check `android/app/build.gradle`: `sourceCompatibility JavaVersion.VERSION_21`
- Clean build: `cd android && ./gradlew clean && cd .. && npx cap sync android`

### Emulator not starting
- Check ports 4000, 5000, 5001, 8080, 9099 not in use
- Run `firebase emulators:start --project=demo-test` for demo project

---

## 📁 Project Structure

```
Supervision_Fund_mobile/
├── src/                    # React app
│   ├── components/         # UI components
│   ├── pages/              # 12 page components
│   ├── services/           # Firestore service
│   ├── contexts/           # Auth context
│   └── types/              # TypeScript types
├── functions/              # Cloud Functions (TypeScript)
│   └── src/index.ts        # Custom claims sync, member_directory init
├── scripts/                # Deployment/setup scripts
│   ├── start-emulators.ps1
│   ├── start-emulators.sh
│   ├── setup-admin.ps1
│   └── setup-admin.sh
├── android/                # Capacitor Android project
├── firestore.rules         # Security rules
├── firestore.indexes.json  # Composite indexes
├── firebase.json           # Firebase config
├── .firebaserc             # Project alias
└── capacitor.config.json   # Capacitor config
```

---

## 🔗 Useful Commands

```bash
# View function logs
firebase functions:log --project=supervision-fund

# Export users for backup
firebase auth:export users.json --project=supervision-fund

# Import users (restore)
firebase auth:import users.json --project=supervision-fund

# Test function locally
cd functions && npm run serve

# Deploy only functions
firebase deploy --only functions --project=supervision-fund

# Deploy only rules
firebase deploy --only firestore:rules --project=supervision-fund

# Open emulator UI
open http://localhost:4000
```

---

## ✅ Final Verification

After deployment, verify:
1. [ ] `https://your-project.web.app` loads
2. [ ] Login works for all 3 roles
3. [ ] Group Leader sees only own group
4. [ ] Qitta Manager sees only Qittat + member directory
5. [ ] Custom claims sync within 30 seconds
6. [ ] Android APK installs and runs
7. [ ] Firestore rules enforced (try unauthorized access)

---

**All services used are FREE on Firebase Spark plan. No billing account required.**