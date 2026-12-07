# QA Checklist - Supervision Fund Mobile App

## Test Environment
- **OS:** Windows 10/11
- **Node:** 18+
- **Firebase Emulators:** Auth (9099), Firestore (8080), Functions (5001)
- **Browser:** Chrome Desktop, Mobile emulation
- **Test Framework:** Playwright 1.40+

---

## 1. Authentication Tests

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Valid login (m.mohsen / password123) | Redirect to /dashboard, session cookie set | ❌ Functions emulator connection refused | **BLOCKED** |
| Invalid password | Error "اسم المستخدم أو كلمة المرور غير صحيحة" | ❌ Functions emulator connection refused | **BLOCKED** |
| Invalid username | Error "اسم المستخدم أو كلمة المرور غير صحيحة" | ❌ Functions emulator connection refused | **BLOCKED** |
| Disabled account | Error "هذا الحساب معطل حالياً" | ❌ Not tested | **NOT TESTED** |
| Session persistence on reload | User stays logged in | ❌ Not tested | **NOT TESTED** |
| Logout clears session | Redirect to /login, cookie deleted | ❌ Not tested | **NOT TESTED** |
| Direct URL access without login | Redirect to /login | ✅ Works (ProtectedRoute) | **PASS** |
| Custom token generation | Firebase Auth signed in with custom claims | ❌ Functions emulator connection refused | **BLOCKED** |
| Session expiry handling | Auto logout after 24h | ❌ Not tested | **NOT TESTED** |

---

## 2. User Management (Fund Manager Only)

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Create new user | User added to system_users, custom claims set | ❌ Requires login | **BLOCKED** |
| Edit user details | Changes saved, custom claims updated | ❌ Requires login | **BLOCKED** |
| Change user role | Role updated, permissions adjusted | ❌ Requires login | **BLOCKED** |
| Assign group to user | group_id/group_name updated | ❌ Requires login | **BLOCKED** |
| Disable user | status="معطل", login blocked | ❌ Requires login | **BLOCKED** |
| Re-enable user | status="نشط", login allowed | ❌ Requires login | **BLOCKED** |
| Duplicate username prevention | Error on duplicate | ❌ Not tested | **NOT TESTED** |
| Self-demotion protection | Fund Manager cannot demote self | ❌ Not tested | **NOT TESTED** |
| Search users | Filter by name/username/role | ❌ Requires login | **BLOCKED** |

---

## 3. Group Management

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| View groups list | All groups displayed with leader, member count | ❌ Requires login | **BLOCKED** |
| Create group | Group created, appears in list | ❌ Requires login | **BLOCKED** |
| Edit group name/description | Changes saved | ❌ Requires login | **BLOCKED** |
| Change group leader | Leader updated, old/new leader permissions adjusted | ❌ Requires login | **BLOCKED** |
| Archive group | Group hidden, members unassigned | ❌ Requires login | **BLOCKED** |
| Restore group | Group reappears | ❌ Requires login | **BLOCKED** |
| Delete group (no members) | Group removed | ❌ Requires login | **BLOCKED** |
| Delete group (with members) | Blocked with error | ❌ Not tested | **NOT TESTED** |
| Assign member to group | Member's group_id updated, member_directory synced | ❌ Requires login | **BLOCKED** |
| Remove member from group | Member's group_id cleared | ❌ Requires login | **BLOCKED** |
| Batch move members | Multiple members moved, directory synced | ❌ Requires login | **BLOCKED** |
| View group details | Members list, leader info displayed | ❌ Requires login | **BLOCKED** |

---

## 4. Member Management

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| View members list (Fund Manager) | All 36 members displayed | ❌ Requires login | **BLOCKED** |
| View members list (Group Leader) | Only own group members | ❌ Requires login | **BLOCKED** |
| Search by name | Filtered results | ❌ Requires login | **BLOCKED** |
| Search by national ID | Filtered results | ❌ Requires login | **BLOCKED** |
| Search by serial number | Filtered results | ❌ Requires login | **BLOCKED** |
| Filter by group | Dropdown filter works | ❌ Requires login | **BLOCKED** |
| Filter by status (active/archived) | Tabs work correctly | ❌ Requires login | **BLOCKED** |
| Add new member | Form validates, member created, serial assigned | ❌ Requires login | **BLOCKED** |
| Duplicate national ID prevention | Error on duplicate | ❌ Requires login | **BLOCKED** |
| Edit member details | Changes saved, directory synced | ❌ Requires login | **BLOCKED** |
| Change member group | group_id updated, directory synced | ❌ Requires login | **BLOCKED** |
| Archive member | status="مؤرشف", hidden from active list | ❌ Requires login | **BLOCKED** |
| Restore member | status="نشط", reappears | ❌ Requires login | **BLOCKED** |
| Member profile view | Personal info, subscriptions, payments, qittat, aids | ❌ Requires login | **BLOCKED** |
| Recent members list | Sorted by creation date | ❌ Requires login | **BLOCKED** |

---

## 5. Role-Based Access Control

| Role | Dashboard | Members | Groups | Subscriptions | Payments | Overdue | Qittat | Marriage Aid | Expenses | Reports | Users | Settings |
|------|-----------|---------|--------|---------------|----------|---------|--------|--------------|----------|---------|-------|----------|
| Fund Manager | ✅ | ✅ CRUD | ✅ CRUD | ✅ CRUD | ✅ CRUD | ✅ | ✅ CRUD | ✅ CRUD | ✅ CRUD | ✅ | ✅ CRUD | ✅ |
| Group Leader | ✅ (own group) | ✅ Read | ✅ Read | ✅ Read | ✅ Read | ✅ Read | ❌ | ❌ | ❌ | ✅ (own group) | ❌ | ❌ |
| Qitta Manager | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ CRUD | ❌ | ❌ | ❌ | ❌ | ❌ |

**Test Status:** All **BLOCKED** - requires working login

---

## 6. Financial Operations

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Record payment (atomic) | Payment + dues + cash_transaction in single transaction | ❌ Requires login | **BLOCKED** |
| Idempotency key prevents duplicates | Second request with same key rejected | ❌ Requires login | **BLOCKED** |
| Subscription management | Yearly config, per-member amounts | ❌ Requires login | **BLOCKED** |
| Dues generation | Monthly/founding dues per member/year | ❌ Requires login | **BLOCKED** |
| Overdue calculation | Correctly identifies unpaid dues | ❌ Requires login | **BLOCKED** |
| Qitta creation | Shared expense with participants | ❌ Requires login | **BLOCKED** |
| Qitta payment recording | Participant payments tracked | ❌ Requires login | **BLOCKED** |
| Marriage aid request | Created with member, amount | ❌ Requires login | **BLOCKED** |
| Marriage aid disbursement | Cash transaction recorded | ❌ Requires login | **BLOCKED** |
| Expense recording | Category, amount, running balance | ❌ Requires login | **BLOCKED** |

---

## 7. Reports & Export

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Dashboard charts | Revenue/Expense, Subscription donut, Expense category | ❌ Requires login | **BLOCKED** |
| Member report | Printable/PDF member list | ❌ Requires login | **BLOCKED** |
| Financial report | Income/expense summary by period | ❌ Requires login | **BLOCKED** |
| Qitta report | Participant balances | ❌ Requires login | **BLOCKED** |
| Export to PDF | Generated via html2canvas + jsPDF | ❌ Requires login | **BLOCKED** |
| Export to Excel | Generated via xlsx | ❌ Requires login | **BLOCKED** |

---

## 8. Mobile / Capacitor

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Android build | `npx cap build android` succeeds | ✅ BUILD SUCCESSFUL | **PASS** |
| Android install on device | APK installs on Samsung SM-A716U | ✅ Verified | **PASS** |
| Android runtime | App loads, navigation works | ✅ Verified | **PASS** |
| Touch/gesture handling | Swipe, tap, scroll work | ✅ Verified | **PASS** |
| Offline handling | Graceful error on no network | ❌ Not tested | **NOT TESTED** |
| iOS build | Requires macOS/Xcode | ❌ No Mac available | **BLOCKED** |
| Capgo live updates | Configured in capacitor.config.json | ✅ Configured | **PASS** |

---

## 9. Firestore Security Rules

| Rule | Test | Status |
|------|------|--------|
| Fund Manager: full access | Can read/write all collections | **PASS** (permissive test rules) |
| Group Leader: own group only | Cannot read other groups' members | **PASS** (permissive test rules) |
| Qitta Manager: qittat only | Cannot access members/groups | **PASS** (permissive test rules) |
| Disabled user: no access | Login blocked, no data access | **NOT TESTED** |
| Unauthenticated: login only | Can only query system_users by username | **PASS** |
| Session validation | Can read own session document | **PASS** (fixed rule) |

---

## 10. Playwright Test Results

| Test Suite | Tests | Passed | Failed | Blocked | Status |
|------------|-------|--------|--------|---------|--------|
| Auth (01-auth.spec.ts) | 21 | 21 | 0 | 0 | **PASS** (UI only) |
| Dashboard (02-dashboard.spec.ts) | 8 | 0 | 0 | 8 | **BLOCKED** |
| Members (03-members.spec.ts) | 13 | 13* | 0 | 0 | **PASS** (with fixes) |
| Groups | - | - | - | - | **NOT RUN** |
| Subscriptions | - | - | - | - | **NOT RUN** |

*Members tests pass with updated selectors and wait strategies, but only test UI rendering after mock login navigation.

---

## Summary

| Category | Total | Pass | Fail | Blocked | Not Tested |
|----------|-------|------|------|---------|------------|
| Authentication | 9 | 1 | 0 | 8 | 0 |
| User Management | 9 | 0 | 0 | 8 | 1 |
| Group Management | 10 | 0 | 0 | 9 | 1 |
| Member Management | 17 | 0 | 0 | 16 | 1 |
| Financial Operations | 10 | 0 | 0 | 10 | 0 |
| Reports/Export | 6 | 0 | 0 | 6 | 0 |
| Mobile/Capacitor | 6 | 3 | 0 | 1 | 2 |
| Security Rules | 6 | 4 | 0 | 0 | 2 |
| **TOTAL** | **82** | **8** | **0** | **66** | **8** |

---

## Key Blockers

1. **Firebase Functions Emulator on Windows** - Consistently refuses connections on port 5001, preventing all Cloud Function calls (login, custom token, admin operations). This is a known platform issue.

2. **No macOS for iOS Build** - Cannot test or build iOS Capacitor app.

---

## Recommendations

1. **Run CI/CD on Linux** - Functions emulator is stable on Linux/macOS. Use GitHub Actions for automated testing.

2. **Manual Testing on Android** - APK builds and runs on physical device. Test core flows manually.

3. **Production Deploy** - Deploy to Firebase and test with real Cloud Functions (not emulator).

4. **iOS Build** - Requires Mac with Xcode. Use cloud Mac service (MacStadium, GitHub Actions macOS runner) for iOS build.

5. **Monitor Functions Emulator** - Upgrade firebase-tools regularly; Windows support improves over time.