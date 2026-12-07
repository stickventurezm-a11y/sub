# خطة تنفيذ المراحل التالية - صندوق الإشراف (ذوي محسن)

**الأساس:** مشروع Frontend مكتمل 100%، مختبر على Android، جاهز للربط بـ Firebase  
**المنهجية:** مراحل متسلسلة، كل مرحلة تبني على السابقة، مع اختبارات في كل خطوة  
**المبدأ:** لا كسر للوظائف الموجودة، لا حذف بيانات، تطور تدريجي  
**القيود المعتمدة:** Firebase Spark Plan فقط، لا Cloud Functions، Online-only، Client-side Transactions

---

## ملخص المراحل المحدث

| المرحلة | الاسم | المدة المتوقعة | الأولوية | الحالة | ملاحظات |
|---------|-------|---------------|----------|--------|---------|
| **المرحلة 0** | إعداد Firebase Project (Spark Plan) | 1-2 يوم | 🔴 حرجة | ⬜ غير بدأت | Auth + Firestore + Hosting فقط |
| **المرحلة 1** | نظام المصادقة (حسب الخيار المختار) | 2-4 أيام | 🔴 حرجة | ⬜ غير بدأت | **بانتظار قرار الخيار** |
| **المرحلة 2** | Firestore Schema + Security Rules + Indexes | 3-4 أيام | 🔴 حرجة | ⬜ غير بدأت | Security Rules صارمة (بديل Functions) |
| **المرحلة 3** | Migration Script (Mock Data → Firestore) | 1-2 يوم | 🔴 حرجة | ⬜ غير بدأت | تشغيل مرة واحدة |
| **المرحلة 4** | API Layer Implementation (14 Service Contracts) | 5-7 أيام | 🔴 حرجة | ⬜ غير بدأت | Client-side Transactions |
| **المرحلة 5** | State Management Migration (App.tsx → React Query) | 3-5 أيام | 🔴 حرجة | ⬜ غير بدأت | فصل State + Hooks |
| **المرحلة 6** | Real-time Sync (بدون Offline) | 2-3 أيام | 🟡 عالية | ⬜ غير بدأت | Firestore Listeners فقط |
| **المرحلة 7** | Performance Optimization | 2-3 أيام | 🟢 متوسطة | ⬜ غير بدأت | Code Splitting، Pagination |
| **المرحلة 8** | iOS Build + Testing | 2-3 أيام | 🟢 متوسطة | ⬜ غير بدأت | عند توفر Mac |
| **المرحلة 9** | Production Deployment + Monitoring | 1-2 يوم | 🟢 متوسطة | ⬜ غير بدأت | Firebase Hosting |

**المجموع التقديري:** 21-33 يوم عمل (بدون Cloud Functions = توفير 3-4 أيام)

---

## المرحلة 0: إعداد Firebase Project (Spark Plan) 🔴

### المهام:
- [ ] إنشاء Firebase Project جديد: `supervision-fund-prod` (أو اسم مختار)
- [ ] **تفعيل Authentication** (Email/Password) - **للخيار 1 فقط**
- [ ] **تفعيل Firestore Database** (Native mode، موقع: `eur3` أو `us-central1`)
- [ ] **تفعيل Hosting** (للويب)
- [ ] **تفعيل App Check** (reCAPTCHA v3) - إذا متاح على Spark
- [ ] إنشاء **Web App** في Firebase Console → الحصول على `firebaseConfig`
- [ ] إنشاء **Android App** → `com.abodcode.supervisionfund` → تحميل `google-services.json`
- [ ] إنشاء **iOS App** (عند توفر Mac) → `com.abodcode.supervisionfund` → تحميل `GoogleService-Info.plist`
- [ ] **عدم تفعيل:** Cloud Functions، Cloud Storage، Cloud Messaging، Remote Config، Extensions
- [ ] **تعطيل:** Firestore Offline Persistence (في إعدادات SDK)

### المخرجات:
- `google-services.json` في `android/app/`
- `GoogleService-Info.plist` في `ios/App/App/` (لاحقاً)
- `.env.local` مع مفاتيح Firebase (غير ملتزم في Git)
- Firebase Project ID موثق
- تأكيد: المشروع على **Spark Plan** (لا Blaze، لا بطاقة بنكية)

### أوامر:
```bash
# تثبيت Firebase CLI
npm install -g firebase-tools
firebase login
firebase use --add  # اختر المشروع

# تهيئة المشروع محلياً (للإعدادات فقط)
firebase init firestore  # firestore.rules, firestore.indexes.json
firebase init hosting    # public: dist
# لا firebase init functions
```

### قيود Spark Plan المهمة:
| المورد | الحد على Spark Plan |
|---------|---------------------|
| Firestore Reads/يوم | 50,000 |
| Firestore Writes/يوم | 20,000 |
| Firestore Deletes/يوم | 20,000 |
| Authentication (MAU) | 10,000 |
| Hosting Storage | 10 GB |
| Hosting Transfer/شهر | 360 MB/يوم |
| App Check | متاح (reCAPTCHA) |

---

## المرحلة 1: نظام المصادقة (حسب الخيار المختار) 🔴 **بانتظار القرار**

### الخيارات الثلاثة (موثقة في `auth-options-comparison.md`):

| الخيار | الوصف | المدة | التعقيد | الأمان | التكلفة |
|--------|-------|------|---------|-------|---------|
| **1. Firebase Auth** | Email/Password مدمج، Custom Claims | 2-3 أيام | منخفض | عالي (Google-managed) | مجاني على Spark |
| **2. Cloudflare Workers** | Worker يتحقق من الحسابات في Firestore | 3-4 أيام | متوسط | متوسط (يتطلب تنفيذ صحيح) | مجاني (100k req/يوم) |
| **3. Custom في Firestore** | Password Hash (Argon2id) في Firestore، تحقق من العميل | 4-5 أيام | عالي | **خطر** (Client-side verification) | مجاني |

### المهام المشتركة (بعد اتخاذ القرار):
- [ ] إزالة `authenticateMockUser` من `LoginPage.tsx`
- [ ] إنشاء `src/services/api/authService.ts` للتنفيذ المختار
- [ ] إنشاء `src/components/auth/LoadingScreen.tsx` (شاشة التحميل + تحقق اتصال)
- [ ] تحديث `App.tsx` لاستخدام `useAuth` hook الجديد
- [ ] تنفيذ "تغيير كلمة مرور" في `SettingsPage.tsx` للآلية المختارة
- [ ] اختبار: تسجيل دخول، خروج، جلسة مستمرة، تجديد توكن

### متطلبات شاشة التحميل (LoadingScreen):
1. ✅ ظهور شاشة تحميل احترافية متناسقة مع التصميم
2. ✅ التحقق من اتصال الإنترنت (`navigator.onLine` + `fetch` إلى Google/Firebase)
3. ✅ التحقق من إمكانية الوصول إلى Firestore (قراءة وثيقة اختبار `fund_settings/settings`)
4. ✅ التحقق من صلاحية جلسة المستخدم (`onAuthStateChanged` + token validation)
5. ✅ السماح بالدخول بعد نجاح جميع التحققات
6. ✅ عند الفشل: شاشة أنيقة مع رسالة خطأ واضحة + زر "إعادة المحاولة"
7. ❌ ممنوع الدخول لأي صفحة دون نجاح التحقق
8. ❌ ممنوع LocalStorage/SessionStorage/IndexedDB للبيانات
9. ❌ ممنوع Firebase Offline Persistence

---

## المرحلة 2: Firestore Schema + Security Rules + Indexes 🔴

### 2.1 إنشاء Collections في Firestore
استخدام `database-schema.md` كمرجع دقيق (12 Collection).

### 2.2 Security Rules (`firestore.rules`) - **البديل الوحيد عن Cloud Functions**
```javascript
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    
    function isFundManager() {
      return request.auth != null && request.auth.token.role == 'fund_manager';
    }
    function isGroupLeader() {
      return request.auth != null && request.auth.token.role == 'group_leader';
    }
    function isQittaManager() {
      return request.auth != null && request.auth.token.role == 'qitta_manager';
    }
    function userGroupId() {
      return request.auth.token.group_id;
    }
    function isOwner(uid) {
      return request.auth != null && request.auth.uid == uid;
    }

    // System Users
    match /system_users/{uid} {
      allow read: if isFundManager() || isOwner(uid);
      allow create: if isFundManager();
      allow update: if isFundManager() || (isOwner(uid) && !('role' in request.resource.data.diff(resource.data).affectedKeys()));
      allow delete: if false;
    }

    // Groups
    match /groups/{groupId} {
      allow read: if isFundManager() || (isGroupLeader() && groupId == userGroupId());
      allow create, update: if isFundManager();
      allow delete: if false;
    }

    // Members
    match /members/{memberId} {
      allow read: if isFundManager() || (isGroupLeader() && resource.data.group_id == userGroupId());
      allow create, update: if isFundManager();
      allow delete: if false;
    }

    // Year Configs
    match /year_configs/{year} {
      allow read: if request.auth != null;
      allow create, update: if isFundManager();
    }

    // Subscriptions
    match /member_year_subscriptions/{subId} {
      allow read: if isFundManager() || 
        (isGroupLeader() && 
         exists(/databases/$(database)/documents/members/$(resource.data.member_id)) &&
         get(/databases/$(database)/documents/members/$(resource.data.member_id)).data.group_id == userGroupId());
      allow create, update: if isFundManager();
    }

    // Payments - مع Idempotency enforcement
    match /payments/{paymentId} {
      allow read: if isFundManager();
      allow create: if isFundManager() && 
        request.resource.data.keys().hasAll(['idempotency_key']) &&
        !exists(/databases/$(database)/documents/payments/$(request.resource.data.idempotency_key));
      allow update: if isFundManager();
    }

    // Expenses
    match /expenses/{expenseId} {
      allow read: if isFundManager();
      allow create, update: if isFundManager();
    }

    // Qittat
    match /qittat/{qittaId} {
      allow read: if isFundManager() || isQittaManager();
      allow create, update: if isFundManager() || isQittaManager();
    }

    match /qittat/{qittaId}/participants/{participantId} {
      allow read: if isFundManager() || isQittaManager();
      allow create, update: if isFundManager() || isQittaManager();
    }

    // Marriage Aids
    match /marriage_aids/{aidId} {
      allow read: if isFundManager();
      allow create, update: if isFundManager();
    }

    // Users - Fund Manager فقط
    match /system_users/{userId} {
      allow read: if isFundManager() || userId == request.auth.uid;
      allow create, update: if isFundManager();
    }
    
    // Fund Settings
    match /fund_settings/{docId} {
      allow read: if request.auth != null;
      allow update: if isFundManager();
    }

    // Audit Logs (Append only)
    match /audit_logs/{logId} {
      allow read: if isFundManager();
      allow create: if isFundManager();
      allow update, delete: if false;
    }
  }
}
```

### 2.3 Composite Indexes (`firestore.indexes.json`)
استخدام الفهارس الموثقة في `database-schema.md` قسم 5 (15+ فهرس).

```bash
# نشر الفهارس
firebase deploy --only firestore:indexes
# قد تستغرق 5-15 دقيقة للبناء
```

### 2.4 اختبار القواعد (Emulator Suite)
```bash
firebase emulators:start --only firestore,auth
# تشغيل اختبارات محاكاة في Console
```

### المخرجات:
- ✅ Collections مُنشأة في Firestore
- ✅ Security Rules نشطة ومختبرة على Emulator
- ✅ Composite Indexes مبنية
- ✅ اختبارات قواعد تمر: fund_manager full access، group_leader scoped، qitta_manager restricted

---

## المرحلة 3: Migration Script (Mock Data → Firestore) 🔴

### 3.1 سكريبت النقل (`scripts/migrate-mock-data.ts`)
```typescript
// scripts/migrate-mock-data.ts
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore, WriteBatch, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import * as fs from 'fs';

import { 
  INITIAL_GROUPS, INITIAL_MEMBERS, INITIAL_YEAR_CONFIGS,
  INITIAL_SUBSCRIPTIONS, INITIAL_PAYMENTS, INITIAL_QITTAT,
  INITIAL_MARRIAGE_AIDS, INITIAL_EXPENSES, INITIAL_USERS,
  INITIAL_SETTINGS
} from '../src/data/mockData';

const serviceAccount = JSON.parse(fs.readFileSync('./service-account-key.json', 'utf8'));
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();
const auth = getAuth();

async function migrate() {
  const batch = db.batch();
  
  // 1. Year Configs (أولاً - مرجع للاشتراكات)
  for (const cfg of INITIAL_YEAR_CONFIGS) {
    batch.set(db.collection('year_configs').doc(String(cfg.year)), {
      ...cfg,
      founding_fee_halalas: Math.round(cfg.foundingFee * 100),
      monthly_fee_halalas: Math.round(cfg.monthlyFee * 100),
      created_at: Timestamp.now(),
      updated_at: Timestamp.now(),
    });
  }

  // 2. Groups
  for (const g of INITIAL_GROUPS) {
    const ref = db.collection('groups').doc();
    batch.set(ref, { ...g, created_at: Timestamp.fromDate(new Date(g.createdAt)) });
  }

  // 3. Members (مع group_id المحدث)
  // ... منطق مشابه

  // 4. System Users → Firebase Auth + Firestore
  for (const u of INITIAL_USERS) {
    const userRecord = await auth.createUser({
      uid: u.id,
      email: `${u.username}@supervision-fund.local`,
      password: 'TempPass123!', // مؤقت، سيتم تغييرها
      displayName: u.name,
      disabled: u.status === 'معطل',
    });
    
    // Custom Claims (للخيار 1) أو تخزين في Firestore (للخيار 2/3)
    await auth.setCustomUserClaims(u.id, {
      role: u.role === 'مدير الصندوق' ? 'fund_manager' : 
            u.role === 'رئيس المجموعة' ? 'group_leader' : 'qitta_manager',
      group_id: u.groupId || null,
      permissions: u.permissions,
    });

    batch.set(db.collection('system_users').doc(u.id), {
      ...u,
      created_at: Timestamp.fromDate(new Date(u.createdAt)),
      updated_at: Timestamp.now(),
    });
  }

  // 5. Subscriptions, Payments, Qittat, Marriage Aids, Expenses
  // ... تحويل المبالغ لهللة، تواريخ لـ Timestamp
  
  // 6. Fund Settings
  batch.set(db.collection('fund_settings').doc('settings'), {
    ...INITIAL_SETTINGS,
    updated_at: Timestamp.now(),
  });

  await batch.commit();
  console.log('Migration completed!');
}

migrate().catch(console.error);
```

### 3.2 تشغيل النقل
```bash
# إعداد Service Account Key
# Firebase Console > Project Settings > Service Accounts > Generate New Private Key
# احفظ كـ service-account-key.json (غير ملتزم في Git)

# تشغيل
npx tsx scripts/migrate-mock-data.ts

# التحقق
# Firebase Console > Firestore > تحقق من كل Collection
```

### 3.3 التحقق من سلامة البيانات
```typescript
// scripts/verify-migration.ts
// مقارنة إجمالات: إيرادات، مصروفات، رصيد، متأخرات
// يجب أن تطابق القيم في Mock Data تماماً (100%)
```

### المخرجات:
- ✅ جميع البيانات في Firestore
- ✅ مستخدمين في Firebase Auth مع Custom Claims (للخيار 1)
- ✅ المبالغ محولة لـ هللة (Integer)
- ✅ التواريخ محولة لـ Timestamp
- ✅ الإجمالات متطابقة 100% مع Mock Data

---

## المرحلة 4: API Layer Implementation (14 Service Contracts) 🔴

### 4.1 هيكل المجلد
```
src/services/api/
├── index.ts              // exports
├── authService.ts        // ✅ المرحلة 1
├── membersService.ts
├── groupsService.ts
├── subscriptionsService.ts
├── paymentsService.ts    // مع runTransaction
├── overdueService.ts
├── expensesService.ts    // مع runTransaction
├── qittatService.ts      // مع runTransaction
├── marriageAidService.ts
├── reportsService.ts     // Client-side generation
├── usersService.ts
├── settingsService.ts
└── helpers/
    ├── converters.ts     // Firestore Doc ↔ Domain Types
    ├── transactions.ts   // runTransaction helpers
    └── auditLog.ts       // Audit log writer (داخل Transaction)
```

### 4.2 Services الحرجة (Client-side Transactions)

**Payments Service:**
```typescript
// src/services/api/paymentsService.ts
import { runTransaction, doc, collection, getDoc, setDoc } from 'firebase/firestore';
import { db } from '../firebase/config';
import { computeMemberYearTotals, applyPaymentToSubscription, toHalalas } from '../../utils/formatters';

export const paymentsService = {
  async create(dto, currentUser) {
    return runTransaction(db, async (tx) => {
      // 1. قراءة الاشتراك الحالي
      const subRef = doc(db, 'member_year_subscriptions', `${dto.memberId}_${dto.year}`);
      const subSnap = await tx.get(subRef);
      const sub = subSnap.exists() ? subSnap.data() : createDefaultSubscription(dto.memberId, dto.year);
      
      // 2. قراءة Year Config
      const cfgSnap = await tx.get(doc(db, 'year_configs', String(dto.year)));
      const cfg = cfgSnap.data();
      
      // 3. تحقق الرصيد
      const totals = computeMemberYearTotals(sub, cfg);
      if (toHalalas(dto.amount) > toHalalas(totals.remaining)) {
        throw new Error('المبلغ يتجاوز المتبقي');
      }
      
      // 4. تطبيق السداد
      const updatedSub = applyPaymentToSubscription(sub, cfg, dto.amount, {
        allocatedToFounding: dto.allocatedToFounding,
        allocatedMonthIndices: dto.allocatedMonthIndices,
      });
      const afterTotals = computeMemberYearTotals(updatedSub, cfg);
      
      // 5. إنشاء سجل السداد مع Idempotency Key
      const paymentRef = doc(collection(db, 'payments'));
      const paymentData = {
        ...dto,
        id: paymentRef.id,
        due_halalas_snapshot: toHalalas(totals.remaining),
        amount_halalas: toHalalas(dto.amount),
        remaining_halalas_snapshot: toHalalas(afterTotals.remaining),
        status: afterTotals.remaining > 0 ? 'مدفوع جزئياً' : 'مكتمل',
        recorded_by_user_id: currentUser.id,
        recorded_by_name: currentUser.name,
        created_at: Timestamp.now(),
        idempotency_key: dto.idempotencyKey || `pay_${Date.now()}_${Math.random().toString(36).slice(2)}`,
      };
      tx.set(paymentRef, paymentData);
      
      // 6. تحديث الاشتراك
      tx.set(subRef, { ...updatedSub, updated_at: Timestamp.now() });
      
      // 7. Audit Log
      tx.set(doc(collection(db, 'audit_logs')), {
        action: 'PAYMENT',
        entity_type: 'payment',
        entity_id: paymentRef.id,
        after_json: paymentData,
        actor_user_id: currentUser.id,
        created_at: Timestamp.now(),
      });
      
      return paymentData;
    });
  },
  
  // Update: عكس السداد القديم + تطبيق الجديد في نفس Transaction
};
```

**Expenses Service (مع رصيد تراكمي):**
```typescript
// src/services/api/expensesService.ts
export const expensesService = {
  async create(dto, currentUser) {
    return runTransaction(db, async (tx) => {
      // 1. حساب إجمالي الإيرادات
      const paymentsSnap = await tx.get(query(collection(db, 'payments')));
      const totalRevenue = paymentsSnap.docs.reduce((sum, p) => sum + (p.data().amount_halalas || 0), 0);
      
      // 2. قراءة آخر مصروف للرصيد
      const lastExpenseSnap = await tx.get(
        query(collection(db, 'expenses'), orderBy('expense_date', 'desc'), limit(1))
      );
      const balanceBefore = lastExpenseSnap.empty ? totalRevenue : 
        totalRevenue - lastExpenseSnap.docs.reduce((sum, p) => sum + (p.data().amount_halalas || 0), 0);
      
      const balanceAfter = balanceBefore - toHalalas(dto.amount);
      
      // 3. إنشاء المصروف
      const expenseRef = doc(collection(db, 'expenses'));
      const expenseData = {
        ...dto,
        id: expenseRef.id,
        amount_halalas: toHalalas(dto.amount),
        balance_before_halalas: balanceBefore,
        balance_after_halalas: balanceAfter,
        recorded_by_user_id: currentUser.id,
        recorded_by_name: currentUser.name,
        created_at: Timestamp.now(),
      };
      tx.set(expenseRef, expenseData);
      
      // 4. Audit Log
      tx.set(doc(collection(db, 'audit_logs')), { ... });
      
      return expenseData;
    });
  },
  
  // Update: إعادة احتساب جميع المصروفات اللاحقة زمنياً
};
```

### 4.3 Reports Service (Client-side فقط)
```typescript
// src/services/api/reportsService.ts
// استخدام نفس منطق ReportsPage.tsx الحالي مع بيانات Firestore
// Excel: xlsx مع RTL
// PDF: html2canvas-pro + jsPDF (Client-side)
// لا Cloud Functions للتصدير
```

### المخرجات:
- ✅ 14 Service منفذة بالكامل
- ✅ العمليات المالية في `runTransaction` (Atomic)
- ✅ Audit Log لكل عملية حساسة داخل Transaction
- ✅ Idempotency Keys للسداد (ممنوع التكرار على مستوى Security Rules + Client)
- ✅ تحويل تلقائي: Firestore Doc ↔ Domain Types
- ✅ Error Handling موحد

---

## المرحلة 5: State Management Migration 🔴

### 5.1 إزالة State من App.tsx
```typescript
// App.tsx الجديد - نظيف، لا State (< 200 سطر)
import { useAuth } from './hooks/useAuth';
import { LoadingScreen } from './components/auth/LoadingScreen';

export default function App() {
  const { user, loading: authLoading, initialized } = useAuth();
  
  if (!initialized) return <LoadingScreen />;
  if (authLoading) return <LoadingScreen />;
  if (!user) return <LoginPage onLogin={handleLogin} />;
  
  return (
    // نفس JSX لكن مع data من hooks
  );
}
```

### 5.2 Custom Hooks مع React Query
```typescript
// hooks/useMembers.ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { membersService } from '../services/api/membersService';
import { Member, CreateMemberDTO, UpdateMemberDTO } from '../types';

export function useMembers(filters?) {
  return useQuery({
    queryKey: ['members', filters],
    queryFn: () => membersService.list(filters),
    staleTime: 30_000,
    enabled: !!filters, // أو شرط آخر
  });
}

export function useCreateMember() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: CreateMemberDTO) => membersService.create(dto, getCurrentUser()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['members'] });
      queryClient.invalidateQueries({ queryKey: ['subscriptions'] });
    },
  });
}

// hooks/useAuth.ts
import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from '../services/firebase/config';
import { getDoc, doc } from 'firebase/firestore';
import { db } from '../services/firebase/config';
import { SystemUser } from '../types';

export function useAuth() {
  const [user, setUser] = useState<SystemUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [initialized, setInitialized] = useState(false);
  
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        const userDoc = await getDoc(doc(db, 'system_users', fbUser.uid));
        setUser(userDoc.exists() ? userDoc.data() as SystemUser : null);
      } else {
        setUser(null);
      }
      setLoading(false);
      setInitialized(true);
    });
    return unsubscribe;
  }, []);
  
  return { user, loading, initialized };
}
```

### المخرجات:
- ✅ App.tsx نظيف (< 200 سطر)
- ✅ كل Domain له Hook خاص
- ✅ React Query للـ Caching، Invalidation، Optimistic Updates
- ✅ فصل المسؤوليات (Separation of Concerns)
- ✅ سهولة الاختبار والصيانة

---

## المرحلة 6: Real-time Sync (بدون Offline) 🟡

### 6.1 Real-time Listeners للبيانات الحرجة
```typescript
// hooks/useRealtimeDashboard.ts
import { useEffect, useState } from 'react';
import { collection, query, orderBy, limit, onSnapshot } from 'firebase/firestore';
import { db } from '../services/firebase/config';

export function useRealtimeDashboard() {
  const [payments, setPayments] = useState([]);
  const [expenses, setExpenses] = useState([]);
  const [subscriptions, setSubscriptions] = useState([]);
  const [loading, setLoading] = useState(true);
  
  useEffect(() => {
    const unsubPayments = onSnapshot(
      query(collection(db, 'payments'), orderBy('paid_at', 'desc'), limit(100)),
      (snap) => setPayments(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    );
    
    const unsubExpenses = onSnapshot(
      query(collection(db, 'expenses'), orderBy('expense_date', 'desc'), limit(50)),
      (snap) => setExpenses(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    );
    
    const unsubSubs = onSnapshot(
      collection(db, 'member_year_subscriptions'),
      (snap) => setSubscriptions(snap.docs.map(d => ({ id: d.id, ...d.data() })))
    );
    
    setLoading(false);
    
    return () => {
      unsubPayments();
      unsubExpenses();
      unsubSubs();
    };
  }, []);
  
  // حسابات مشتقة تتحدث تلقائياً
  const dashboardData = useMemo(() => computeDashboardKPIs(payments, expenses, subscriptions), 
    [payments, expenses, subscriptions]);
  
  return { ...dashboardData, loading };
}
```

### 6.2 لا Offline Persistence
```typescript
// src/services/firebase/config.ts
import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';
// ❌ لا persistentLocalCache، لا persistentMultipleTabManager

export const db = getFirestore(app); // Default: memory-only cache
```

### المخرجات:
- ✅ Real-time UI: تحديث فوري عند تغيير بيانات من مستخدم آخر
- ✅ لا Offline: يعمل فقط مع إنترنت
- ✅ Multi-tab support: تبويبات متعددة متزامنة عبر Listeners

---

## المرحلة 7: Performance Optimization 🟢

### 7.1 Code Splitting
```typescript
// main.tsx أو App.tsx
import { lazy, Suspense } from 'react';

const MembersPage = lazy(() => import('./pages/MembersPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
// ... باقي الصفحات

// في App.tsx
<Suspense fallback={<PageSkeleton />}>
  <Routes>
    <Route path="/members" element={<MembersPage />} />
    <Route path="/reports" element={<ReportsPage />} />
    // ...
  </Routes>
</Suspense>
```

### 7.2 Vite Bundle Analysis
```bash
npm run build
npx vite-bundle-analyzer dist
```

### 7.3 Memoization + Pagination + Virtualization
```typescript
// Virtualization للجداول الكبيرة
npm install @tanstack/react-virtual

// components/ui/VirtualTable.tsx
import { useVirtualizer } from '@tanstack/react-virtual';

export function VirtualTable({ rows, columns, rowHeight = 48 }) {
  const parentRef = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parentRef.current,
    estimateSize: rowHeight,
    overscan: 5,
  });
  
  return (
    <div ref={parentRef} className="h-[600px] overflow-auto">
      <div style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtualRow) => (
          <TableRow key={virtualRow.key} row={rows[virtualRow.index]} columns={columns} />
        ))}
      </div>
    </div>
  );
}
```

### المخرجات:
- ✅ Bundle Size محسن (Code Splitting)
- ✅ Initial Load < 3 ثوانٍ
- ✅ Tables تعمل بسلاسة مع 10,000+ صف
- ✅ Memory usage محسن

---

## المرحلة 8: iOS Build + Testing 🟢

### 8.1 متطلبات
- Mac مع macOS 14+ (Sonoma)
- Xcode 15+
- Apple Developer Account ($99/سنة) للنشر على App Store
- أو مجاني للاختبار على جهاز شخصي (Valid 7 أيام)

### 8.2 خطوات البناء
```bash
# على Mac
git clone <repo>
cd Supervision_Fund_mobile
npm install --legacy-peer-deps
npm run build
npx cap add ios
npx cap sync ios
npx cap open ios
```

### 8.3 في Xcode
1. اختيار Team (Apple Developer Account)
2. تفعيل Signing & Capabilities
3. تحديث Bundle Identifier: `com.abodcode.supervisionfund`
4. تحديث Display Name: `Supervision Fund`
5. إضافة Icons و Launch Screen (موجودة في Capacitor)
6. بناء وتشغيل على Simulator أو Device

### المخرجات:
- ✅ iOS App يعمل 100% مطابق لأندرويد
- ✅ Ready for TestFlight / App Store
- ✅ Capgo OTA يعمل على iOS أيضاً

---

## المرحلة 9: Production Deployment + Monitoring 🟢

### 9.1 Firebase Hosting (Web)
```bash
firebase deploy --only hosting
```

### 9.2 Android Release
```bash
cd android
./gradlew bundleRelease
# Output: android/app/build/outputs/bundle/release/app-release.aab
# Upload to Play Console
```

### 9.3 iOS Release
```bash
# Xcode > Product > Archive
# Distribute App > App Store Connect
```

### 9.4 Monitoring (بدون Crashlytics على Spark)
```typescript
// Performance Monitoring متاح
import { getPerformance, trace } from 'firebase/performance';
const perf = getPerformance(app);
const t = trace(perf, 'payment_submission');
t.start();
// ... process payment
t.stop();
```

### 9.5 Budget Alerts
- Firebase Console > Billing > Budgets & Alerts
- تنبيه عند 80% من حدود Spark Plan

### المخرجات:
- ✅ Web App على Firebase Hosting (HTTPS، CDN عالمي)
- ✅ Android App على Google Play
- ✅ iOS App على App Store (لاحقاً)
- ✅ Monitoring نشط
- ✅ Budget Alerts

---

## مصفوفة المخاطر والتخفيف (محدثة)

| المخاطر | الاحتمال | التأثير | التخفيف |
|---------|----------|---------|---------|
| **فشل Migration Data** | متوسط | عالي | اختبار على مشروع منفصل، Rollback plan، Verification script |
| **Security Rules تمنع عمليات صحيحة** | عالٍ | عالي | اختبار شامل في Emulator، Integration Tests، تدريج في النشر |
| **Performance على Firestore مع حدود Spark** | متوسط | متوسط | Pagination، Caching، Monitoring، تحسين Queries |
| **خيار مصادقة غير آمن** | عالٍ | عالي | مراجعة `auth-options-comparison.md`، اعتماد خيار آمن فقط |
| **iOS Build Issues** | متوسط | متوسط | اختبار مبكر على Mac |
| **Firebase Costs غير متوقعة** | منخفض | عالٍ | Budget Alerts، Monitoring، Spark Plan Hard Limits |
| **Custom Claims Propagation Delay** | عالٍ | منخفض | توثيق للمستخدمين (قد يستغرق دقائق) |
| **Idempotency Key Collision** | منخفض جداً | عالٍ | UUID v4 (122-bit random) |

---

## تعريف "Done" لكل مرحلة (محدث)

| المرحلة | معايير الإكمال (Definition of Done) |
|---------|--------------------------------------|
| **0** | Firebase Project على Spark Plan، Auth/Firestore/Hosting مفعلة، google-services.json في Android، `.env.local` جاهز |
| **1** | نظام المصادقة المختار يعمل: Login/Logout/Session/Change Password، LoadingScreen مع تحقق اتصال |
| **2** | Collections موجودة، Security Rules نشطة ومختبرة على Emulator، Indexes مبنية |
| **3** | جميع Mock Data في Firestore، إجمالات متطابقة 100%، Users في Auth (للخيار 1) |
| **4** | 14 Service منفذة، runTransaction للعمليات المالية، Audit Logs، Idempotency، Tests تمر |
| **5** | App.tsx < 200 سطر، Hooks لكل Domain، React Query يعمل، لا Prop Drilling |
| **6** | Real-time Listeners نشطة، تحديث فوري UI، لا Offline Persistence |
| **7** | Bundle < 200KB initial، Code splitting، Pagination، Virtualization، Lighthouse > 90 |
| **8** | iOS Build يمر، TestFlight يعمل، جميع الميزات مطابقة لأندرويد |
| **9** | Production URLs نشطة، Monitoring، Budget Alerts، Rollback موثق |

---

## التسلسل الزمني المقترح (محدث)

```
الأسبوع 1:  المرحلة 0 (Firebase Setup) + المرحلة 1 (Auth - بعد القرار)
الأسبوع 2:  المرحلة 2 (Firestore Rules + Indexes) + المرحلة 3 (Migration)
الأسبوع 3:  المرحلة 4 (API Layer - Core Services + Transactions)
الأسبوع 4:  المرحلة 4 (API Layer - Financial Services) + المرحلة 5 (State Migration)
الأسبوع 5:  المرحلة 5 (Complete) + المرحلة 6 (Real-time Sync)
الأسبوع 6:  المرحلة 7 (Performance) + المرحلة 8 (iOS Build - إذا متاح)
الأسبوع 7:  المرحلة 9 (Production Deploy) + Buffer للاختبارات
```

**إجمالي: 7 أسابيع (35 يوم عمل) مع Buffer 20% = ~42 يوم تقويمي**

---

## الخطوة الفورية التالية

**1. مراجعة `auth-options-comparison.md` واتخاذ قرار نظام المصادقة**
**2. البدء بالمرحلة 0: إنشاء Firebase Project على Spark Plan**

---

**ملاحظة:** تم إزالة مراحل Cloud Functions و Offline Support. تم تقليل المدة الإجمالية بـ ~1 أسبوع. جميع العمليات المالية تتم Client-side عبر `runTransaction` مع حماية Security Rules.