# وثيقة المعمارية - صندوق الإشراف (ذوي محسن)

**الإصدار:** 1.1  
**التاريخ:** 2026-11-21  
**الحالة الحالية:** Frontend-only SPA (React 19 + TypeScript + Vite + Tailwind 4)  
**الهدف:** تحويل لتطبيق موبايل عبر Capacitor + ربط Firebase Backend (Spark Plan، Online-only، لا Cloud Functions)

---

## 1. نظرة عامة على المعمارية (Architecture Overview)

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                        SUPERVISION FUND ARCHITECTURE                         │
├─────────────────────────────────────────────────────────────────────────────┤
│                                                                              │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐                │
│  │   WEB APP    │     │  ANDROID APP │     │   iOS APP    │   (Capacitor)  │
│  │  (React SPA) │     │  (WebView)   │     │  (WebView)   │                │
│  └──────┬───────┘     └──────┬───────┘     └──────┬───────┘                │
│         │                    │                    │                         │
│         └────────────────────┼────────────────────┘                         │
│                              ▼                                              │
│                    ┌─────────────────────┐                                 │
│                    │   SHARED CODEBASE   │                                 │
│                    │  (React + TypeScript)│                                │
│                    └──────────┬──────────┘                                 │
│                               │                                            │
│              ┌────────────────┼────────────────┐                          │
│              ▼                ▼                ▼                          │
│    ┌─────────────────┐ ┌───────────────┐ ┌───────────────┐               │
│    │  PRESENTATION   │ │   BUSINESS    │ │    DATA       │               │
│    │    LAYER        │ │    LOGIC      │ │    LAYER      │               │
│    │                 │ │               │ │               │               │
│    │ • Pages (12)    │ │ • Formatters  │ │ • Firebase    │  (Target)     │
│    │ • Components    │ │ • Contracts   │ │   Firestore   │               │
│    │ • Layout        │ │ • Types       │ │ • Firebase    │               │
│    │ • Charts        │ │ • Validators  │ │   Auth        │               │
│    │ • UI Library    │ │               │ │               │               │
│    └─────────────────┘ └───────────────┘ └───────────────┘               │
│              │                │                │                          │
│              │                │                ▼                          │
│              │                │      ┌─────────────────┐                 │
│              │                │      │  FIREBASE       │  (Spark Plan)   │
│              │                │      │  • Auth         │  (Email/Pass)   │
│              │                │      │  • Firestore    │  (Security      │
│              │                │      │  • Hosting      │   Rules فقط)    │
│              │                │      │                 │                 │
│              │                │      │  ❌ NO Functions│                 │
│              │                │      │  ❌ NO Storage  │                 │
│              │                │      │  ❌ NO Offline  │                 │
│              │                │      └─────────────────┘                 │
│              └────────────────┴─────────────────────────────────────────┘
```

**قرارات معمارية محدثة (2026-11-21):**
- ✅ **Firebase Spark Plan فقط** - لا Blaze، لا بطاقة بنكية
- ✅ **لا Cloud Functions** - جميع منطق العمل Client-side
- ✅ **Online-only** - لا Offline Persistence، لا LocalStorage للبيانات
- ✅ **Client-side Transactions** - `runTransaction` للعمليات المالية
- ✅ **Security Rules كبديل** - حماية على مستوى الوثيقة بدلاً من Functions

---

## 2. طبقة العرض (Presentation Layer)

### 2.1 هيكل الصفحات (Pages) - 12 صفحة

```
src/pages/
├── DashboardPage.tsx       # لوحة التحكم - إحصائيات، مخططات، تنبيهات
├── MembersPage.tsx         # إدارة الأعضاء - CRUD، ملف تفصيلي، فلترة
├── GroupsPage.tsx          # المجموعات - CRUD، أعضاء، نقل، رئيس
├── SubscriptionsPage.tsx   # الاشتراكات - جدول 12 شهر، سنوات، مبالغ جزئية
├── PaymentsPage.tsx        # السداد - تسجيل/تعديل، تخصيص، فلترة
├── OverduePage.tsx         # المتأخرات - Per (Member, Year)، فلترة
├── QittatPage.tsx          # القِطّات - إنشاء، توزيع، دفعات مشاركين
├── MarriageAidPage.tsx     # معونة الزواج - تسجيل، اعتماد صرف
├── ExpensesPage.tsx        # المصروفات - رصيد تراكمي، تصنيفات
├── ReportsPage.tsx         # التقارير - 11 نوع، Excel/PDF/Print
├── UsersPage.tsx           # المستخدمون - RBAC، حصرية القِطّات
└── SettingsPage.tsx        # الإعدادات - صندوق، سنوات، إشعارات، باسوورد
```

### 2.2 مكونات التخطيط (Layout Components)

```
src/components/layout/
├── Sidebar.tsx             # الشريط الجانبي (Desktop) + Drawer (Mobile)
├── Topbar.tsx              # الشريط العلوي - بحث، إشعارات، مستخدم
└── MobileBottomNav.tsx     # التنقل السفلي (Mobile فقط - 5 عناصر)
```

### 2.3 مكونات UI المشتركة (Shared UI)

```
src/components/ui/SharedUI.tsx
├── LogoMark                # شعار الصندوق (SVG مخصص)
├── StatusIndicator         # مؤشرات الحالة (Success/Danger/Warning/Info/Neutral)
├── StatCard                # بطاقات الإحصائيات (مع أيقونة ولون)
├── PageHeader              # رأس الصفحة مع إجراءات
├── Modal                   # مودال عام مع ESC/Backdrop
├── ConfirmModal            # مودال تأكيد (Danger/Warning/Primary)
├── EmptyState              # حالة فارغة مع إجراء
└── ToastBanner             # إشعارات توست (ثابتة أسفل)
```

### 2.4 المخططات (Charts)

```
src/components/charts/DashboardCharts.tsx
├── RevenueExpenseChart     # أعمدة إيرادات/مصروفات شهرية
├── SubscriptionDonutChart  # دونت حالة الاشتراكات (مسدد/جزئي/متأخر)
└── ExpenseCategoryChart    # أشرطة تصنيفات المصروفات
```

### 2.5 المصادقة (Auth) - تحتاج تحديث للخيار المختار

```
src/components/auth/LoginPage.tsx
├── Mock Authentication     # username + password (ishraf2026) - مؤقت
├── Show/Hide Password
├── Executive Info Section  # إحصائيات الصندوق
└── على أساس users[] من App.tsx
```

**جديد: شاشة التحميل والتحقق من الاتصال (LoadingScreen.tsx)**
```
src/components/auth/LoadingScreen.tsx
├── شاشة تحميل احترافية متناسقة مع التصميم
├── تحقق من اتصال الإنترنت (navigator.onLine + fetch)
├── تحقق من الوصول إلى Firestore (قراءة وثيقة اختبار)
├── تحقق من صلاحية جلسة المستخدم (onAuthStateChanged)
├── زر "إعادة المحاولة" عند الفشل
└── لا يسمح بالدخول دون نجاح جميع التحققات
```

---

## 3. طبقة منطق العمل (Business Logic Layer)

### 3.1 المحرك المالي (`src/utils/formatters.ts` - 515 سطر) ⭐ **Core Engine**

**الوظائف الأساسية:**
```typescript
// وحدة الحساب الدقيقة (Halala Integer Math)
toHalalas(sar: number): number           // SAR → هللة (×100، round)
fromHalalas(halalas: number): number     // هللة → SAR (/100)
roundCurrency(sar: number): number       // تقريب لـ 2 decimal
addCurrency(...values): number           // جمع دقيق بالهللة
subtractCurrency(a, b): number           // طرح دقيق بالهللة
distributeAmountExactly(total, count)    // توزيع هللات بدون كسور مفقودة

// حسابات الاشتراكات
createDefaultSubscription(memberId, year)
computeMemberYearTotals(sub, config)     // إجماليات: مستحق، مسدد، متبقي، أشهر
deriveSubscriptionCellStatuses(sub, config)  // تحديث حالات الأشهر من المبالغ
deriveMemberOverallStatus(memberId, subs, configs)  // حالة عضو عامة

// تطبيق/عكس السداد (دعم تخصيص صريح)
applyPaymentToSubscription(sub, config, amount, {allocatedToFounding, allocatedMonthIndices})
reversePaymentFromSubscription(sub, config, amount, options)

// المصروفات
recalculateExpensesRunningBalance(expenses, totalRevenue)  // رصيد تراكمي زمني

// تقارير
buildMonthlyFinancialSeries(payments, expenses, year)
```

**المبادئ الحسابية:**
- **كل المبالغ مخزنة ومحسوبة بالهللة (Integer)** - يمنع Floating-point errors
- **السداد:** تأسيس أولاً، ثم أشهر بالتسلسل أو فهارس صريحة
- **عزل السنوات:** كل سنة مالية مستقلة بحساباتها
- **المتأخرات:** على مستوى `(memberId, year)` - لا دمج بين سنوات

### 3.2 العقود والواجهات (`src/services/contracts.ts` - 256 سطر)

**14 عقدة خدمة معرفة:**
```typescript
// DTOs
LoginCredentialsDTO, AuthSessionDTO, ChangePasswordDTO
CreateMemberDTO, UpdateMemberDTO
CreateGroupDTO
CreatePaymentDTO, UpdatePaymentDTO
CreateExpenseDTO, UpdateExpenseDTO
CreateQittaDTO
CreateUserDTO, UpdateUserDTO

// Service Contracts (Interfaces)
AuthServiceContract           // login, logout, getCurrentUser, changePassword
MembersServiceContract        // list, getById, create, update, toggleArchive
GroupsServiceContract         // list, create, update, changeLeader, assignMember
SubscriptionsServiceContract  // listYearConfigs, createYearConfig, updateYearConfig, listSubscriptions
PaymentsServiceContract       // list, create, update
OverdueServiceContract        // list (per member-year)
ExpensesServiceContract       // list, create, update
QittatServiceContract         // list, create, recordPayment
MarriageAidServiceContract    // list, create, disburse
ReportsServiceContract        // generateReport, exportPdf, exportExcel
UsersServiceContract          // list, create, update, toggleStatus
SettingsServiceContract       // get, save
```

**Mock Auth Adapter (مؤقت):**
```typescript
authenticateMockUser(users, credentials)  // يتحقق من username + password موحدة (ishraf2026)
```

### 3.3 نماذج البيانات (`src/types/index.ts` - 192 سطر)

**الأنواع الأساسية:**
```typescript
PageId (12 قيمة)
SubscriptionStatus: 'مسدد' | 'متأخر' | 'مسدد جزئياً'
MonthCellStatus: 'paid' | 'overdue' | 'partial' | 'upcoming'
MemberStatus: 'نشط' | 'موقوف'
UserRole: 'مدير الصندوق' | 'رئيس المجموعة' | 'مسؤول القطات'

Interfaces:
Member, Group, YearConfig, MemberYearSubscription
PaymentRecord, Qitta, QittaParticipant, MarriageAid, Expense
SystemUser, FundSettings, ReportFilterDTO
```

### 3.4 البيانات التأسيسية (`src/data/mockData.ts` - 957 سطر)

```
INITIAL_GROUPS: 5 مجموعات
INITIAL_MEMBERS: 16 عضو
INITIAL_YEAR_CONFIGS: 10 سنوات (2026-2035)
INITIAL_SUBSCRIPTIONS: 160 سجل (16 عضو × 10 سنوات)
INITIAL_PAYMENTS: 16 عملية سداد
INITIAL_QITTAT: 3 قِطّات مع مشاركين
INITIAL_MARRIAGE_AIDS: 5 معونات
INITIAL_EXPENSES: 6 مصروفات مع رصيد تراكمي
INITIAL_USERS: 5 مستخدمين (3 أدوار)
INITIAL_SETTINGS: إعدادات الصندوق
```

---

## 4. طبقة البيانات (Data Layer)

### 4.1 الحالة الحالية: In-Memory State (App.tsx)

```typescript
// App.tsx - مصدر الحقيقة الوحيد (945 سطر)
const [members, setMembers] = useState<Member[]>(INITIAL_MEMBERS);
const [groups, setGroups] = useState<Group[]>(INITIAL_GROUPS);
const [yearConfigs, setYearConfigs] = useState<YearConfig[]>(INITIAL_YEAR_CONFIGS);
const [subscriptions, setSubscriptions] = useState<MemberYearSubscription[]>(INITIAL_SUBSCRIPTIONS);
const [payments, setPayments] = useState<PaymentRecord[]>(INITIAL_PAYMENTS);
const [qittat, setQittat] = useState<Qitta[]>(INITIAL_QITTAT);
const [marriageAids, setMarriageAids] = useState<MarriageAid[]>(INITIAL_MARRIAGE_AIDS);
const [expenses, setExpenses] = useState<Expense[]>(INITIAL_EXPENSES);
const [users, setUsers] = useState<SystemUser[]>(INITIAL_USERS);
const [settings, setSettings] = useState<FundSettings>(INITIAL_SETTINGS);

// جميع Handlers في App.tsx:
// handleAddMember, handleUpdateMember, handleToggleArchiveMember
// handleCreateGroup, handleUpdateGroup, handleChangeGroupLeader, handleAssignMemberToGroup
// handleAddYearConfig, handleUpdateYearConfig, handleToggleMonthStatus, handleUpdateSubscriptionDetails
// handleAddPayment, handleUpdatePayment
// handleCreateQitta, handleRecordParticipantPayment
// handleAddMarriageAid, handleDisburseAid
// handleAddExpense, handleUpdateExpense
// handleAddUser, handleUpdateUser, handleToggleUserStatus
// handleSaveSettings
```

**المشكلة:** State ضخم في مكون واحد → إعادةRendering غير ضرورية، صعوبة اختبار، لا Persistence.

### 4.2 الحالة المستهدفة: Firebase Firestore + React Query (Client-side فقط)

```
src/services/api/           # طبقة تنفيذ العقود (Client-side)
├── authService.ts          // Firebase Auth أو بديل (حسب الخيار المختار)
├── membersService.ts       // Firestore CRUD + Real-time listeners
├── groupsService.ts
├── subscriptionsService.ts
├── paymentsService.ts      // مع runTransaction
├── overdueService.ts
├── expensesService.ts      // مع runTransaction
├── qittatService.ts        // مع runTransaction
├── marriageAidService.ts
├── reportsService.ts       // Client-side generation
├── usersService.ts
├── settingsService.ts
└── helpers/
    ├── converters.ts       // Firestore Doc ↔ Domain Types
    ├── transactions.ts     // Transaction helpers (runTransaction)
    └── auditLog.ts         // Audit log writer (داخل Transaction)

hooks/
├── useAuth.ts              // Auth state + listeners
├── useMembers.ts           // React Query + Firestore sync
├── useGroups.ts
├── useSubscriptions.ts
├── usePayments.ts
├── useQittat.ts
├── useMarriageAids.ts
├── useExpenses.ts
├── useReports.ts
└── useSettings.ts
```

**ملاحظة:** لا Cloud Functions - كل منطق العمل (Transactions، Validation، Audit Logs) في **Client-side Services** باستخدام `runTransaction`.

---

## 5. تكامل Capacitor (Mobile)

### 5.1 التكوين الحالي
```json
// capacitor.config.json
{
  "appId": "com.abodcode.supervisionfund",
  "appName": "Supervision Fund",
  "webDir": "dist"
}
```

### 5.2 Android
- ✅ `npx cap add android` مكتمل
- ✅ `npx cap sync` مكتمل
- ✅ Build ناجح (Gradle 8.13، JBR-21 JDK)
- ✅ يعمل على جهاز حقيقي (Samsung SM-A716U)
- ✅ Splash screens + Icons مُعدة
- ✅ Capgo OTA Updater مُعد (`version.json` v1.0.13)

### 5.3 iOS
- ❌ لم يُبنَ (يتطلب Mac + Xcode)
- نفس `webDir: dist` سيعمل عند توفر Mac

### 5.3 Capacitor Plugins المستخدمة
```json
"@capacitor/core": "^8.6.2",
"@capacitor/app": "^8.1.2",
"@capacitor/filesystem": "^8.1.5",
"@capacitor/android": "^8.6.2",
"@capgo/capacitor-updater": "^8.54.2"
```

### 5.4 Main Activity (Android)
```java
// android/app/src/main/java/com/abodcode/supervisionfund/MainActivity.java
// يمتد من BridgeActivity، لا تعديلات مخصصة
```

---

## 6. التصدير والتقارير (Export System)

### 6.1 Excel (`src/utils/exportReports.ts`)
```typescript
buildReportWorkbook(options)  // يستخدم xlsx مع RTL
downloadReportExcel(options)  // يحفظ ملف .xlsx

// ميزات:
// - RTL: workbook.Workbook.Views = [{ RTL: true }]
// - rightToLeft على ورقة العمل
// - أعمدة ديناميكية العرض
// - Meta lines + Summary rows + Headers + Data rows
```

### 6.2 PDF
```typescript
downloadReportPdfFromElement(element, filename)
// يستخدم html2canvas-pro + jsPDF
// Multi-page A4 تلقائي
// Scale 2x للجودة
// يدعم الخطوط العربية
```

---

## 7. الأمان (Security Architecture) - محدث

### 7.1 الحالية (Frontend Only)
- Mock Auth مع كلمة مرور موحدة `ishraf2026`
- RBAC على مستوى UI فقط (`currentUser.permissions`)
- لا تشفير، لا جلسات حقيقية، لا حماية خادم

### 7.2 المستهدفة (Firebase Spark Plan - Defense in Depth)

```
┌────────────────────────────────────────────────────────────┐
│                    DEFENSE IN DEPTH                         │
├────────────────────────────────────────────────────────────┤
│  1. Client-Side Guards (React)                             │
│     - Route/Component level permission checks               │
│     - UI hide/disable unauthorized actions                  │
│                                                              │
│  2. Authentication Layer (حسب الخيار المختار)              │
│     الخيار 1: Firebase Auth (Email/Password)               │
│     الخيار 2: Cloudflare Workers验证                        │
│     الخيار 3: Custom Password Hashing + Firestore          │
│     - Argon2id/bcrypt password hashing                      │
│     - لا كلمات مرور بنص صريح                                │
│                                                              │
│  3. Firestore Security Rules (البديل عن Cloud Functions)   │
│     - Document-level read/write based on Custom Claims     │
│     - Group Leader: scoped to group_id                      │
│     - Qitta Manager: qittat collection only                 │
│     - Audit Logs: append-only                               │
│     - Idempotency Key enforcement                           │
│                                                              │
│  4. Client-Side Business Logic (Firebase SDK)              │
│     - runTransaction للعمليات المالية                       │
│     - Validation محلية قبل الإرسال (balance checks، limits) │
│     - Audit Log writing داخل نفس الـ Transaction            │
│     - Idempotency Key generation والتحقق                    │
│                                                              │
│  5. Network Security                                        │
│     - HTTPS only، CSP headers                               │
│     - لا مفاتيح سرية في Frontend                             │
│     - Firebase App Check (reCAPTCHA) - إذا متاح على Spark   │
└────────────────────────────────────────────────────────────┘
```

**ملاحظة هامة:** بما أنه **لا توجد Cloud Functions**، فإن Security Rules هي **الطبقة الوحيدة** للحماية على مستوى الخادم. يجب أن تكون صارمة وشاملة.

---

## 8. الأداء والتحسين (Performance)

### 8.1 المشاكل الحالية
| المشكلة | الموقع | التأثير |
|----------|---------|---------|
| App.tsx ضخم (945 سطر) | Root Component | Re-renders كاملة، صعوبة صيانة |
| لا Code Splitting | Vite Build | Bundle واحد ~500KB+ |
| لا Memoization | Derived calculations | حسابات متكررة كل render |
| لا Pagination | Tables | DOM كبير، تمرير بطيء |
| لا Virtualization | Large Lists | Memory/CPU عالي |

### 8.2 خطة التحسين
```typescript
// 1. Code Splitting (Vite يدعمها تلقائياً مع dynamic import)
const MembersPage = lazy(() => import('./pages/MembersPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));

// 2. State Management - فصل حسب المجال
// useMembersStore (Zustand) / React Query
// useGroupsStore
// useSubscriptionsStore
// إلخ...

// 3. Memoization للحسابات المشتقة
const totals = useMemo(() => computeMemberYearTotals(sub, config), [sub, config]);
const filtered = useMemo(() => members.filter(...), [members, filters]);

// 4. Pagination / Infinite Query
const { data } = useQuery(['payments', filters], fetchPayments, { 
  keepPreviousData: true 
});

// 5. Virtualization للجداول الكبيرة
import { FixedSizeList } from 'react-window';
```

---

## 9. بيئة التطوير والبناء (DevOps)

### 9.1 Scripts المتاحة
```json
// package.json
"dev": "vite --port=3000 --host=0.0.0.0",
"build": "vite build",
"preview": "vite preview",
"clean": "rm -rf dist server.js",
"lint": "tsc --noEmit"
```

### 9.2 متغيرات البيئة
```env
# .env.example (يحتاج إنشاء)
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
VITE_FIREBASE_MEASUREMENT_ID=

# للخيار 2 (Cloudflare Workers)
VITE_CF_WORKER_URL=

# للخيار 3 (Custom Auth)
# لا متغيرات إضافية مطلوبة

# Capgo
VITE_CAPGO_APP_ID=
VITE_CAPGO_CHANNEL=
```

### 9.3 بناء الموبايل
```bash
# Development
npm run build
npx cap sync android
npx cap open android

# Production Release
# في Android Studio: Build > Generate Signed Bundle/APK
# أو: ./gradlew bundleRelease
```

---

## 10. مخطط المجلدات الكامل (Project Structure)

```
Supervision_Fund_mobile/
├── public/
│   └── assets/                 # صور/أصول ثابتة
├── src/
│   ├── components/
│   │   ├── auth/
│   │   │   ├── LoginPage.tsx
│   │   │   └── LoadingScreen.tsx    # جديد - شاشة التحميل والتحقق
│   │   ├── charts/
│   │   │   └── DashboardCharts.tsx
│   │   ├── layout/
│   │   │   ├── Sidebar.tsx
│   │   │   ├── Topbar.tsx
│   │   │   └── MobileBottomNav.tsx
│   │   └── ui/
│   │       └── SharedUI.tsx
│   ├── pages/                  # 12 صفحة
│   │   ├── DashboardPage.tsx
│   │   ├── MembersPage.tsx
│   │   ├── GroupsPage.tsx
│   │   ├── SubscriptionsPage.tsx
│   │   ├── PaymentsPage.tsx
│   │   ├── OverduePage.tsx
│   │   ├── QittatPage.tsx
│   │   ├── MarriageAidPage.tsx
│   │   ├── ExpensesPage.tsx
│   │   ├── ReportsPage.tsx
│   │   ├── UsersPage.tsx
│   │   └── SettingsPage.tsx
│   ├── services/
│   │   ├── contracts.ts        # واجهات Backend (14 خدمة)
│   │   └── api/                # جديد - طبقة تنفيذ العقود
│   │       ├── authService.ts
│   │       ├── membersService.ts
│   │       ├── groupsService.ts
│   │       ├── subscriptionsService.ts
│   │       ├── paymentsService.ts
│   │       ├── overdueService.ts
│   │       ├── expensesService.ts
│   │       ├── qittatService.ts
│   │       ├── marriageAidService.ts
│   │       ├── reportsService.ts
│   │       ├── usersService.ts
│   │       ├── settingsService.ts
│   │       └── helpers/
│   │           ├── converters.ts
│   │           ├── transactions.ts
│   │           └── auditLog.ts
│   ├── hooks/                  # جديد - Custom Hooks
│   │   ├── useAuth.ts
│   │   ├── useMembers.ts
│   │   ├── useGroups.ts
│   │   ├── useSubscriptions.ts
│   │   ├── usePayments.ts
│   │   ├── useQittat.ts
│   │   ├── useMarriageAids.ts
│   │   ├── useExpenses.ts
│   │   ├── useReports.ts
│   │   └── useSettings.ts
│   ├── utils/
│   │   ├── formatters.ts       # محرك مالي (515 سطر) ⭐
│   │   └── exportReports.ts    # Excel/PDF Export
│   ├── data/
│   │   └── mockData.ts         # بيانات تأسيسية (957 سطر)
│   ├── types/
│   │   └── index.ts            # جميع Types (192 سطر)
│   ├── App.tsx                 # Root + State + Handlers (945 سطر) - يحتاج تنظيف
│   ├── main.tsx                # Entry + Capacitor Updater
│   ├── index.css               # Tailwind + Custom CSS
│   └── vite-env.d.ts
├── android/                    # Capacitor Android Project
│   ├── app/
│   ├── gradle/
│   ├── build.gradle
│   ├── variables.gradle
│   └── gradle.properties
├── docs/
│   └── project-blueprint/      # التوثيق المُنشأ
│       ├── project-audit.md
│       ├── database-schema.md
│       ├── permissions-matrix.md
│       ├── architecture.md
│       ├── implementation-plan.md
│       ├── auth-options-comparison.md      # جديد - مقارنة خيارات المصادقة
│       └── firebase-project-requirements.md # جديد - متطلبات مشروع Firebase
├── scripts/                    # جديد - سكريبتات النقل
│   ├── migrate-mock-data.ts
│   └── verify-migration.ts
├── .env.example
├── capacitor.config.json
├── package.json
├── tsconfig.json
├── vite.config.ts
├── version.json                # Capgo OTA version
├── BACKEND_HANDOFF.md          # توثيق ربط Backend
└── README.md (يحتاج إنشاء)
```

---

## 11. قرارات معمارية موثقة (Architecture Decision Records) - محدث

| ADR | القرار | التبرير | الحالة |
|-----|---------|---------|--------|
| ADR-001 | Capacitor WebView بدلاً من Flutter/RN | الحفاظ على تصميم Tailwind 100%، سرعة الإنجاز | ✅ مطبّق |
| ADR-002 | Halala Integer Math للعملات | منع Floating-point errors في الحسابات المالية | ✅ مطبّق في formatters.ts |
| ADR-003 | عزل السنوات المالية المستقل | تعديل رسوم سنة لا يؤثر على سابقاتها | ✅ مطبّق في YearConfig + Subscriptions |
| ADR-004 | Soft Delete للأعضاء (موقوف) | الحفاظ على السجل المالي والتاريخي | ✅ مطبّق |
| ADR-005 | توزيع قِطّات دقيق بالهللة | `distributeAmountExactly` يضمن المجموع 100% | ✅ مطبّق |
| ADR-006 | رصيد تراكمي زمني للمصروفات | `recalculateExpensesRunningBalance` يعيد الحساب تسلسلياً | ✅ مطبّق |
| ADR-007 | Mock Auth للتصميم/التطوير | `ishraf2026` كلمة مرور موحدة، يستبدل بنظام حقيقي | ✅ مؤقت |
| ADR-008 | In-Memory State في App.tsx | بساطة التطوير الأولي، يحتاج فصل لـ Firebase | ⚠️ مؤقت |
| ADR-009 | RBAC على 3 أدوار مع عزل بيانات | Group Leader: scoped، Qitta Manager: exclusive | ✅ مطبّق |
| ADR-010 | Firebase Firestore للـ Backend | Real-time، Scalable، Serverless | 🎯 مخطط |
| ADR-011 | **Spark Plan فقط** | مجانية، لا بطاقة بنكية، لا Cloud Functions | ✅ معتمد |
| ADR-012 | **لا Cloud Functions** | تتطلب Blaze - مستبعدة، بديل: Client-side + Security Rules | ✅ معتمد |
| ADR-013 | **Online-only Application** | لا Offline، لا LocalStorage، لا Persistence | ✅ معتمد |
| ADR-014 | **Client-side Transactions** | `runTransaction` للعمليات المالية الذرية | 🎯 مخطط |
| ADR-015 | **Security Rules كحماية وحيدة** | بديل Cloud Functions، يجب أن تكون صارمة | 🎯 مخطط |
| ADR-016 | **نظام مصادقة - قيد الدراسة** | 3 خيارات موثقة، بانتظار القرار | 🔄 قيد الدراسة |

---

## 12. التبعيات الخارجية (External Dependencies)

### Production Dependencies (حالية)
```json
{
  "@capacitor/android": "^8.6.2",
  "@capacitor/app": "^8.1.2",
  "@capacitor/cli": "^8.6.2",
  "@capacitor/core": "^8.6.2",
  "@capacitor/filesystem": "^8.1.5",
  "@capgo/capacitor-updater": "^8.54.2",
  "@google/genai": "^2.4.0",
  "@tailwindcss/vite": "^4.3.3",
  "@vitejs/plugin-react": "^6.1.1",
  "dotenv": "^17.2.3",
  "express": "^4.21.2",
  "fflate": "^0.8.3",
  "html2canvas-pro": "^2.6.4",
  "jspdf": "^4.2.1",
  "lucide-react": "^0.546.0",
  "motion": "^12.23.24",
  "react": "^19.0.1",
  "react-dom": "^19.0.1",
  "vite": "^8.3.0",
  "xlsx": "^0.18.5"
}
```

### Dev Dependencies
```json
{
  "@types/express": "^4.17.21",
  "@types/node": "^22.14.0",
  "@types/react": "^19.3.0",
  "@types/react-dom": "^19.3.0",
  "autoprefixer": "^10.4.21",
  "esbuild": "^0.25.0",
  "tailwindcss": "^4.3.3",
  "tsx": "^4.21.0",
  "typescript": "^7.0.2"
}
```

### المطلوب إضافته حسب خيار المصادقة المختار:

**الخيار 1 (Firebase Auth):**
```json
{
  "firebase": "^10.x"           // Firebase SDK فقط
}
```

**الخيار 2 (Cloudflare Workers):**
```json
{
  "firebase": "^10.x",          // Firestore فقط
  // لا firebase-auth
}
```

**الخيار 3 (Custom Auth):**
```json
{
  "firebase": "^10.x",          // Firestore فقط
  "@noble/hashes": "^1.x",      // Argon2id/bcrypt (Web Crypto API)
  // أو استخدام Web Crypto API الأصلي
}
```

**مشترك (React Query + Validation):**
```json
{
  "@tanstack/react-query": "^5.x",  // State management + caching
  "zod": "^3.x"                     // Validation schemas
}
```

---

**ملاحظة:** هذه الوثيقة تعكس المعمارية **الحالية** (Frontend-only) و **المستهدفة** (Firebase Spark Plan + Capacitor). القرارات الجديدة (ADR-011 إلى ADR-016) معتمدة وموثقة. نظام المصادقة (ADR-016) لا يزال قيد الدراسة - راجع `auth-options-comparison.md` للتفاصيل.