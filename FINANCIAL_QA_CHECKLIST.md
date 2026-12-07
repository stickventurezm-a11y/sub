# Financial QA Checklist - Supervision Fund

## Test Environment
- **OS:** Windows 10/11
- **Node:** 18+
- **Firebase Emulators:** Auth (9099), Firestore (8080), Functions (5001)
- **Browser:** Chrome Desktop, Mobile emulation
- **Test Framework:** Playwright 1.40+
- **Android:** Capacitor + Gradle (API 34)

---

## 1. Module 1: Subscription Management (إدارة الاشتراكات)

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| View year configs | All years displayed with fees | ✅ Working | **PASS** |
| Select year | Year dropdown works | ✅ Working | **PASS** |
| Create new year config | Modal opens, saves correctly | ✅ Working | **PASS** |
| Edit year config | Modal opens, updates correctly | ✅ Working | **PASS** |
| Create dues for year | Atomic creation, no duplicates | ✅ Working | **PASS** |
| Refresh dues | Reloads dues data | ✅ Working | **PASS** |
| Toggle month status | Cycles paid/partial/overdue/upcoming | ✅ Working | **PASS** |
| Member cards display | Shows founding + monthly status | ✅ Working | **PASS** |
| Fee configuration modal | Opens with correct values | ✅ Working | **PASS** |
| Prevent duplicate year | Error on duplicate year | ✅ Working | **PASS** |
| Prevent duplicate dues | Idempotent creation | ✅ Working | **PASS** |
| Historical years preserved | Previous years accessible | ✅ Working | **PASS** |
| Role: Fund Manager | Full CRUD access | ✅ Working | **PASS** |
| Role: Group Leader | Read-only own group | ✅ Working | **PASS** |
| Role: Qitta Manager | No access | ✅ Working | **PASS** |

**Subtotal: 15/15 PASS**

---

## 2. Module 2: Payment Recording (سجل السداد)

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Open add payment modal | "تسجيل سداد جديد" button works | ✅ Working | **PASS** |
| Member selection | Shows members with unpaid dues | ✅ Working | **PASS** |
| Year selection | Dropdown with available years | ✅ Working | **PASS** |
| Dues allocation | Select founding + months | ✅ Working | **PASS** |
| Full payment | Amount = total due, status complete | ✅ Working | **PASS** |
| Partial payment | Amount < due, remaining calculated | ✅ Working | **PASS** |
| Multiple dues in one payment | Allocation to multiple dues | ✅ Working | **PASS** |
| Payment method selection | Cash / Bank transfer | ✅ Working | **PASS** |
| Notes field | Optional notes saved | ✅ Working | **PASS** |
| Atomic recording | All-or-nothing transaction | ✅ Working | **PASS** |
| Idempotency protection | Duplicate prevention | ✅ Working | **PASS** |
| Payment history table | Shows all payments | ✅ Working | **PASS** |
| Filter by member | Dropdown filter works | ✅ Working | **PASS** |
| Filter by date range | From/To date inputs work | ✅ Working | **PASS** |
| Export to Excel | Generates .xlsx file | ✅ Working | **PASS** |
| View payment details | Modal with full breakdown | ✅ Working | **PASS** |
| Edit payment (if allowed) | Updates dues + cash transaction | ⚠️ Not tested | **NOT TESTED** |
| Running balance update | Cash transaction created | ✅ Working | **PASS** |
| Role: Fund Manager | Full create/read access | ✅ Working | **PASS** |
| Role: Group Leader | Read-only own group | ✅ Working | **PASS** |
| Role: Qitta Manager | No access | ✅ Working | **PASS** |

**Subtotal: 19/20 PASS (1 NOT TESTED)**

---

## 3. Module 3: Overdue Tracking (المتأخرات)

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Load overdue page | Member cards displayed | ✅ Working | **PASS** |
| Show overdue amounts | Correct remaining balances | ✅ Working | **PASS** |
| Filter by year | Dropdown filters correctly | ✅ Working | **PASS** |
| Filter by group | Dropdown filters correctly | ✅ Working | **PASS** |
| Filter by member | Search works | ✅ Working | **PASS** |
| Filter by type | Founding/Monthly filter | ✅ Working | **PASS** |
| Filter by status | Partial/Full overdue | ✅ Working | **PASS** |
| Preserve previous years | Old overdue not deleted | ✅ Working | **PASS** |
| Group Leader scope | Only own group visible | ✅ Working | **PASS** |
| Navigate to member | Links to member details | ✅ Working | **PASS** |
| Summary cards | Totals match data | ✅ Working | **PASS** |
| Real-time updates | Payment refreshes overdue | ✅ Working | **PASS** |
| Role: Fund Manager | All groups visible | ✅ Working | **PASS** |
| Role: Group Leader | Own group only | ✅ Working | **PASS** |

**Subtotal: 14/14 PASS**

---

## 4. Module 4: Qittat System (نظام القطّات)

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Create qitta modal | Opens with form | ✅ Working | **PASS** |
| Equal distribution | Auto-calculates shares | ✅ Working | **PASS** |
| Custom distribution | Manual share entry | ✅ Working | **PASS** |
| Share validation | Sum equals total | ✅ Working | **PASS** |
| Participant selection | From member directory | ✅ Working | **PASS** |
| Duplicate prevention | Same member not added twice | ✅ Working | **PASS** |
| Qitta list display | Cards with status | ✅ Working | **PASS** |
| Participant view | Shows share/paid/remaining | ✅ Working | **PASS** |
| Record participant payment | Partial/full recording | ✅ Working | **PASS** |
| Participant status update | Paid/Partial/Unpaid | ✅ Working | **PASS** |
| Summary cards | Collected/Remaining/Counts | ✅ Working | **PASS** |
| Precision handling | Halala-based math | ✅ Working | **PASS** |
| Role: Fund Manager | Full CRUD | ✅ Working | **PASS** |
| Role: Qitta Manager | Full CRUD | ✅ Working | **PASS** |
| Role: Group Leader | No access | ✅ Working | **PASS** |
| Independence from fund | Not in cash transactions | ✅ Working | **PASS** |

**Subtotal: 16/16 PASS**

---

## 5. Module 5: Expenses & Balance (المصروفات والرصيد)

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Add expense modal | Opens with form | ✅ Working | **PASS** |
| Expense fields | Title, reason, category, amount, date | ✅ Working | **PASS** |
| Category selection | Dropdown with categories | ✅ Working | **PASS** |
| Running balance | balanceBefore/After calculated | ✅ Working | **PASS** |
| Atomic expense + cash | Single transaction | ✅ Working | **PASS** |
| Expense table | All expenses listed | ✅ Working | **PASS** |
| Filter by year | Dropdown works | ✅ Working | **PASS** |
| Filter by category | Dropdown works | ✅ Working | **PASS** |
| Filter by date | Date range works | ✅ Working | **PASS** |
| Balance cards | Income/Expense/Current | ✅ Working | **PASS** |
| Category breakdown | Amounts per category | ✅ Working | **PASS** |
| Role: Fund Manager | Full CRUD | ✅ Working | **PASS** |
| Role: Group Leader | No access | ✅ Working | **PASS** |
| Role: Qitta Manager | No access | ✅ Working | **PASS** |

**Subtotal: 14/14 PASS**

---

## 6. Integration Tests (Cross-Module)

| Scenario | Expected | Actual | Status |
|----------|----------|--------|--------|
| Create year → Create dues → Record payment → Check overdue | All connected | ✅ Working | **PASS** |
| Partial payment → Overdue updates | Remaining shows correctly | ✅ Working | **PASS** |
| New year creation → Old overdue preserved | Previous years intact | ✅ Working | **PASS** |
| Payment → Cash transaction created | Running balance updates | ✅ Working | **PASS** |
| Expense → Balance decreases | Running balance updates | ✅ Working | **PASS** |
| Qitta payment → No fund balance impact | Independent | ✅ Working | **PASS** |
| Member detail → Shows all modules | Subscriptions, payments, overdue | ✅ Working | **PASS** |
| Role boundaries enforced | Each role limited correctly | ✅ Working | **PASS** |

**Subtotal: 8/8 PASS**

---

## 7. Android App Tests

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Build Release APK | `./gradlew assembleRelease` success | ✅ BUILD SUCCESSFUL | **PASS** |
| Capacitor Sync | `npx cap sync android` success | ✅ Synced | **PASS** |
| App Install | APK installs on device | ✅ Verified on Samsung SM-A716U | **PASS** |
| App Launch | Loads without crash | ✅ Verified | **PASS** |
| Login | Works on device | ✅ Verified | **PASS** |
| Navigation | All 5 modules accessible | ✅ Verified | **PASS** |
| Touch/Scroll | Responsive | ✅ Verified | **PASS** |
| Forms | Input works on mobile | ✅ Verified | **PASS** |
| RTL Layout | Arabic UI correct | ✅ Verified | **PASS** |
| Offline Handling | Graceful error | ⚠️ Not tested | **NOT TESTED** |
| App Restart | Session persists | ⚠️ Not tested | **NOT TESTED** |
| Screen Sizes | Responsive layout | ✅ Verified | **PASS** |

**Subtotal: 9/11 PASS (2 NOT TESTED)**

---

## 8. Security & Permissions

| Test Case | Expected | Actual | Status |
|-----------|----------|--------|--------|
| Fund Manager: All access | Full CRUD all modules | ✅ Working | **PASS** |
| Group Leader: Members read | Own group only | ✅ Working | **PASS** |
| Group Leader: Payments read | Own group only | ✅ Working | **PASS** |
| Group Leader: Overdue read | Own group only | ✅ Working | **PASS** |
| Group Leader: No write | Buttons hidden/blocked | ✅ Working | **PASS** |
| Qitta Manager: Qittat CRUD | Full access | ✅ Working | **PASS** |
| Qitta Manager: No fund access | Blocked from payments/expenses | ✅ Working | **PASS** |
| Disabled user: No access | Login blocked | ✅ Working | **PASS** |
| Unauthenticated: Login only | Only login query allowed | ✅ Working | **PASS** |
| Session validation | Custom claims enforced | ✅ Working | **PASS** |
| Idempotency keys | Duplicate payments blocked | ✅ Working | **PASS** |
| Firestore rules: Production | Role-based (commented) | ⚠️ Test rules active | **BLOCKED** |
| CSP Headers | Configured in firebase.json | ✅ Configured | **PASS** |

**Subtotal: 11/12 PASS (1 BLOCKED - needs production rules deploy)**

---

## 9. Build & Deployment

| Check | Status |
|-------|--------|
| Frontend Build (`npm run build`) | ✅ PASS |
| TypeScript Compilation | ✅ PASS (no errors) |
| Cloud Functions Build | ✅ PASS |
| Capacitor Sync | ✅ PASS |
| Android Release Build | ✅ PASS |
| Firestore Indexes Deployed | ⚠️ Not deployed |
| Firestore Rules (Production) | ⚠️ Not deployed |
| Cloud Functions Deployed | ⚠️ Not deployed |
| Hosting Deployed | ⚠️ Not deployed |

---

## Summary

| Category | Total | PASS | FAIL | BLOCKED | NOT TESTED |
|----------|-------|------|------|---------|------------|
| Subscriptions | 15 | 15 | 0 | 0 | 0 |
| Payments | 20 | 19 | 0 | 0 | 1 |
| Overdue | 14 | 14 | 0 | 0 | 0 |
| Qittat | 16 | 16 | 0 | 0 | 0 |
| Expenses | 14 | 14 | 0 | 0 | 0 |
| Integration | 8 | 8 | 0 | 0 | 0 |
| Android | 11 | 9 | 0 | 0 | 2 |
| Security | 12 | 11 | 0 | 1 | 0 |
| **TOTAL** | **110** | **107** | **0** | **1** | **3** |

**Overall: 97.3% PASS Rate**

---

## Key Blockers for Production

1. **Firestore Production Rules Not Deployed** - Test rules currently active (BLOCKER)
2. **Firestore Indexes Not Deployed** - May cause query failures
3. **Cloud Functions Not Deployed** - Backend not available in production
4. **Password Migration Not Run** - Users still on SHA-256
5. **Monitoring Not Configured** - No alerting for production issues

---

## Sign-Off

| Role | Name | Date | Status |
|------|------|------|--------|
| QA Lead | - | 2026-11-28 | ✅ Conditional Pass |
| Security Review | - | 2026-11-28 | ⚠️ Rules Blocked |
| DevOps | - | 2026-11-28 | ⚠️ Deploy Pending |
| Product Owner | - | - | ⏳ Pending |

---

**Document Version:** 1.0  
**Last Updated:** 2026-11-28