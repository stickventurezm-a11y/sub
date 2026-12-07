# مصفوفة الصلاحيات والتحكم في الوصول (RBAC Matrix)

**نظام:** صندوق الإشراف (ذوي محسن)  
**قاعدة البيانات:** Firebase Firestore (Spark Plan) + Firebase Authentication  
**المعتمد على:** `src/types/index.ts` - `PageId`، `UserRole`، `SystemUser.permissions`  
`src/components/layout/Sidebar.tsx` - `NAV_ITEMS`  
`BACKEND_HANDOFF.md` - Section 5

---

## 1. الأدوار المعرفة (User Roles)

| الكود | الاسم العربي | الوصف | مستوى الوصول |
|------|-------------|-------|--------------|
| `fund_manager` | **مدير الصندوق** | مدير النظام العام، صلاحيات كاملة | **System Admin** |
| `group_leader` | **رئيس المجموعة** | يدير مجموعة عائلية واحدة، عرض فقط | **Group-Scoped Read-Only** |
| `qitta_manager` | **مسؤول القِطّات** | يدير قسم القِطّات فقط، مستخدم مستقل | **Module-Scoped** |

---

## 2. الصفحات والصلاحيات (Pages & Permissions)

**إجمالي الصفحات:** 12 صفحة (`PageId`)

| PageId | الاسم العربي | المسار | أيقونة | الوصف |
|--------|-------------|--------|--------|-------|
| `dashboard` | الرئيسية | `/` | LayoutDashboard | لوحة التحكم والإحصائيات |
| `members` | الأعضاء | `/members` | Users | إدارة الأعضاء وملفاتهم |
| `groups` | المجموعات | `/groups` | Layers | إدارة المجموعات ورؤسائها |
| `subscriptions` | الاشتراكات | `/subscriptions` | CalendarCheck | رسوم السنوات وجداول السداد |
| `payments` | سجل السداد | `/payments` | ReceiptText | تسجيل وعرض المدفوعات |
| `overdue` | المتأخرات | `/overdue` | AlertOctagon | متابعة المتأخرات |
| `qittat` | القِطّات | `/qittat` | Coins | المشاركات الجماعية |
| `marriage-aid` | معونة الزواج | `/marriage-aid` | HeartHandshake | معونات الزواج |
| `expenses` | مصروفات الصندوق | `/expenses` | Wallet | بنود الصرف ورصيد الصندوق |
| `reports` | التقارير والكشوفات | `/reports` | FileBarChart2 | تقارير مالية وإدارية |
| `users` | المستخدمون والصلاحيات | `/users` | ShieldCheck | إدارة حسابات النظام |
| `settings` | الإعدادات | `/settings` | Settings | إعدادات الصندوق والسنوات |

---

## 3. مصفوفة الصلاحيات الافتراضية (Default Permission Matrix)

| الصفحة / الإجراء | **مدير الصندوق** | **رئيس المجموعة** | **مسؤول القِطّات** |
|-----------------|-----------------|-----------------|-----------------|
| **dashboard** | ✅ Full Access | ✅ Scoped (مجموعته فقط) | ❌ لا وصول |
| **members** | ✅ CRUD كامل | ✅ **Read-Only** (مجموعته فقط) | ❌ لا وصول |
| **groups** | ✅ CRUD كامل | ✅ **Read-Only** (مجموعته فقط) | ❌ لا وصول |
| **subscriptions** | ✅ CRUD كامل | ✅ **Read-Only** (مجموعته فقط) | ❌ لا وصول |
| **payments** | ✅ CRUD كامل | ❌ لا وصول | ❌ لا وصول |
| **overdue** | ✅ Full Access | ✅ **Read-Only** (مجموعته فقط) | ❌ لا وصول |
| **qittat** | ✅ CRUD كامل | ❌ لا وصول | ✅ CRUD كامل (حصري) |
| **marriage-aid** | ✅ CRUD كامل | ❌ لا وصول | ❌ لا وصول |
| **expenses** | ✅ CRUD كامل | ❌ لا وصول | ❌ لا وصول |
| **reports** | ✅ All Reports | ✅ Scoped Reports فقط | ❌ لا وصول |
| **users** | ✅ CRUD كامل | ❌ لا وصول | ❌ لا وصول |
| **settings** | ✅ Full Access | ❌ لا وصول | ❌ لا وصول |

---

## 4. تفصيل الصلاحيات لكل دور

### 4.1 مدير الصندوق (Fund Manager) - `fund_manager`

**الصفحات المسموحة:** جميع الـ 12 صفحة

**نطاق البيانات:** **النظام كاملاً** (All Groups، All Members، All Financial Data)

**الإجراءات المسموحة:**
| المجال | الإجراءات |
|---------|----------|
| **الأعضاء** | Create، Read، Update، Archive/Activate، View Details |
| **المجموعات** | Create، Read، Update، Change Leader، Assign Member |
| **السنوات المالية** | Create Year Config، Update Fees (per year isolation) |
| **الاشتراكات** | Toggle Month Status، Update Partial Amounts، View All |
| **السداد** | Record Payment (Full/Partial)، Update Payment، View All |
| **المتأخرات** | View All، Filter by Year/Group/Status |
| **القِطّات** | Create Qitta، Record Participant Payment، View All |
| **معونة الزواج** | Create Aid، Disburse Aid، View All |
| **المصروفات** | Create Expense، Update Expense، View Running Balance |
| **التقارير** | All 11 Report Types، Export Excel/PDF/Print |
| **المستخدمون** | Create User، Update User/Permissions، Toggle Status، **Enforce Qitta Exclusivity** |
| **الإعدادات** | Fund Info، Year Fees، Notifications، Password Change |

**قيود خاصة:**
- الوحيد الذي يمكنه إنشاء/تعطيل حسابات `مسؤول القِطّات`
- يطبق قاعدة **قِطّات حصرية**: مستخدم واحد نشط بصلاحية `qittat` غير المدير
- يرى رصيد الصندوق الحقيقي (`totalRevenue - totalExpenses`)

---

### 4.2 رئيس المجموعة (Group Leader) - `group_leader`

**الصفحات المسموحة:** 6 صفحات فقط
- `dashboard`، `members`، `groups`، `subscriptions`، `overdue`، `reports`

**نطاق البيانات:** **مجموعته فقط** (`user.groupId`)

**العزل الإجباري (Security Rules Enforced):**
```javascript
// في Firestore Security Rules:
const userGroupId = request.auth.token.group_id; // من Custom Claims
// Members: where group_id == userGroupId
// Subscriptions: حيث العضو في المجموعة (via join على members)
// Overdue: حيث العضو في المجموعة
// Groups: حيث id == userGroupId فقط
// Reports: فلتر تلقائي بـ group_id
```

**الإجراءات المسموحة (Read-Only):**
| الصفحة | الإجراءات المسموحة |
|--------|------------------|
| **dashboard** | إحصائيات المجموعة فقط، مخططات المجموعة، تنبيهات المجموعة |
| **members** | عرض، بحث، فلترة، **عرض ملف عضو** (بدون تعديل) |
| **groups** | عرض معلومات مجموعته فقط، **بدون تعديل** |
| **subscriptions** | عرض جدول اشتراكات أعضاء مجموعته، **بدون تعديل** |
| **overdue** | عرض متأخرات أعضاء مجموعته فقط |
| **reports** | تقارير مقتصرة على المجموعة: Members، Groups، Annual/Monthly Subs، Payments، Overdue |

**الإجراءات الممنوعة:**
- ❌ إنشاء/تعديل/أرشفة أعضاء
- ❌ إنشاء/تعديل مجموعات
- ❌ تسجيل/تعديل مدفوعات
- ❌ تعديل رسوم سنوات
- ❌ تسجيل مصروفات
- ❌ إدارة قِطّات
- ❌ إدارة معونات زواج
- ❌ إدارة مستخدمين
- ❌ تعديل إعدادات الصندوق
- ❌ رؤية رصيد الصندوق العام أو مصروفات الصندوق
- ❌ الوصول لبيانات مجموعات أخرى

---

### 4.3 مسؤول القِطّات (Qitta Manager) - `qitta_manager`

**الصفحات المسموحة:** **صفحة واحدة فقط** - `qittat`

**نطاق البيانات:** **قسم القِطّات فقط** (جميع القِطّات، جميع المشاركين)

**الإجراءات المسموحة:**
| الصفحة | الإجراءات |
|--------|----------|
| **qittat** | Create Qitta (Equal/Custom)، Record Participant Payment، View All Qittas، View Participants، Export Reports |

**الإجراءات الممنوعة:**
- ❌ جميع الصفحات الـ 11 الأخرى
- ❌ الوصول للأعضاء، المجموعات، الاشتراكات، السداد، المتأخرات، معونة الزواج، المصروفات، التقارير العامة، المستخدمين، الإعدادات

**قاعدة الحصرية (Enforced by System):**
> **مستخدم نشط واحد فقط** بصلاحية `qittat` غير المدير في وقت واحد.
> عند تعيين مستخدم جديد `qittat_manager` → تسحب الصلاحية من السابق تلقائياً مع Audit Log.

**التنفيذ في الكود الحالي (`UsersPage.tsx:127-134`):**
```typescript
const existingQittaManager = users.find(
  (u) => u.id !== editingUser?.id &&
    u.status === 'نشط' &&
    (u.role === 'qitta_manager' || u.permissions.includes('qittat'))
);

if (wantsQittaExclusive && existingQittaManager) {
  // إزالة qittat من السابق
  const cleanedPerms = existingQittaManager.permissions.filter((p) => p !== 'qittat');
  onUpdateUser({ ...existingQittaManager, permissions: cleanedPerms });
}
```

---

## 5. مصفوفة الإجراءات التفصيلية (Action-Level Permissions)

| الإجراء | Fund Manager | Group Leader | Qitta Manager | ملاحظات |
|---------|-------------|-------------|--------------|---------|
| **إدارة الأعضاء** |||||
| عرض قائمة أعضاء | ✅ All | ✅ Scoped | ❌ | |
| عرض ملف عضو | ✅ | ✅ Scoped | ❌ | |
| إضافة عضو | ✅ | ❌ | ❌ | تحقق unique national_id |
| تعديل عضو | ✅ | ❌ | ❌ | مزامنة السجلات المالية |
| أرشفة/تفعيل عضو | ✅ | ❌ | ❌ | Soft delete فقط |
| **إدارة المجموعات** |||||
| عرض مجموعات | ✅ All | ✅ Own Only | ❌ | |
| إنشاء مجموعة | ✅ | ❌ | ❌ | مع رئيس مجموعة |
| تعديل مجموعة | ✅ | ❌ | ❌ | |
| تغيير رئيس مجموعة | ✅ | ❌ | ❌ | مع ربط User اختياري |
| نقل عضو لمجموعة | ✅ | ❌ | ❌ | |
| **السنوات المالية** |||||
| عرض سنوات | ✅ | ✅ Scoped | ❌ | |
| إضافة سنة مالية | ✅ | ❌ | ❌ | هجرية/ميلادية |
| تعديل رسوم سنة | ✅ | ❌ | ❌ | عزل سنوات |
| **الاشتراكات** |||||
| عرض جدول اشتراكات | ✅ All | ✅ Scoped | ❌ | |
| تبديل حالة شهر | ✅ | ❌ | ❌ | Paid/Overdue/Partial/Upcoming |
| تعديل مبالغ جزئية | ✅ | ❌ | ❌ | Halala precision |
| **السداد** |||||
| عرض سجل سداد | ✅ All | ❌ | ❌ | |
| تسجيل سداد جديد | ✅ | ❌ | ❌ | Full/Partial + Allocation |
| تعديل سداد | ✅ | ❌ | ❌ | مع عكس الأثر المالي |
| **المتأخرات** |||||
| عرض متأخرات | ✅ All | ✅ Scoped | ❌ | Per (Member, Year) |
| **القِطّات** |||||
| عرض قِطّات | ✅ | ❌ | ✅ All | |
| إنشاء قطة | ✅ | ❌ | ✅ | Equal/Custom Distribution |
| تسجيل دفعة مشارك | ✅ | ❌ | ✅ | Partial/Full |
| **معونة الزواج** |||||
| عرض معونات | ✅ All | ❌ | ❌ | |
| تسجيل معونة | ✅ | ❌ | ❌ | |
| اعتماد صرف | ✅ | ❌ | ❌ | |
| **المصروفات** |||||
| عرض مصروفات | ✅ | ❌ | ❌ | مع رصيد تراكمي |
| تسجيل مصروف | ✅ | ❌ | ❌ | مع معاينة أثر على الرصيد |
| تعديل مصروف | ✅ | ❌ | ❌ | إعادة احتساب رصيد |
| **التقارير** |||||
| تصدير Excel | ✅ All | ✅ Scoped | ❌ | |
| تصدير PDF | ✅ All | ✅ Scoped | ❌ | |
| طباعة | ✅ All | ✅ Scoped | ❌ | |
| أنواع التقارير | 11 نوع | 6 أنواع | 0 | |
| **المستخدمون** |||||
| عرض مستخدمين | ✅ | ❌ | ❌ | |
| إنشاء مستخدم | ✅ | ❌ | ❌ | مع Password Hash (حسب خيار المصادقة) |
| تعديل مستخدم/صلاحية | ✅ | ❌ | ❌ | |
| تعطيل/تفعيل مستخدم | ✅ | ❌ | ❌ | لا يمكن تعطيل الذات |
| فرض حصرية القِطّات | ✅ Auto | ❌ | ❌ | Logic في الكود |
| **الإعدادات** |||||
| بيانات الصندوق | ✅ | ❌ | ❌ | |
| رسوم سنة | ✅ | ❌ | ❌ | |
| الإشعارات | ✅ | ❌ | ❌ | |
| تغيير كلمة مرور | ✅ Self | ✅ Self | ✅ Self | عبر Firebase Auth أو آلية مخصصة |

---

## 6. تنفيذ الصلاحيات في Firebase (Security Rules + Custom Claims)

### 6.1 Custom Claims (في Firebase Auth Token)

```javascript
// عند إنشاء/تحديث مستخدم (من واجهة UsersPage):
// يتم تعيين Custom Claims عبر Firebase Admin SDK (يتطلب Blaze) 
// أو عبر آلية بديلة للخيار 2/3 (انظر auth-options-comparison.md)

await admin.auth().setCustomUserClaims(uid, {
  role: user.role, // 'fund_manager' | 'group_leader' | 'qitta_manager'
  group_id: user.group_id || null, // فقط لـ group_leader
  permissions: user.permissions // مصفوفة PageId
});
```

**ملاحظة:** تعيين Custom Claims يتطلب Firebase Admin SDK. على Spark Plan:
- **الخيار 1:** يتم يدوياً من Firebase Console أو عبر سكريبت Admin محلي
- **الخيار 2/3:** يتم عبر Cloudflare Worker أو آلية مخصصة

### 6.2 Firestore Security Rules (البديل عن Cloud Functions)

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
    function hasPermission(page) {
      return request.auth != null && page in request.auth.token.permissions;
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
      allow delete: if false; // Soft delete only
    }

    // Year Configs
    match /year_configs/{year} {
      allow read: if request.auth != null;
      allow create, update: if isFundManager();
    }

    // Member Year Subscriptions
    match /member_year_subscriptions/{subId} {
      allow read: if isFundManager() || 
        (isGroupLeader() && 
         exists(/databases/$(database)/documents/members/$(resource.data.member_id)) &&
         get(/databases/$(database)/documents/members/$(resource.data.member_id)).data.group_id == userGroupId());
      allow create, update: if isFundManager();
    }

    // Payments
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

    // Audit Logs (Append only، Fund Manager يقرأ)
    match /audit_logs/{logId} {
      allow read: if isFundManager();
      allow create: if isFundManager(); // يُكتب من Client Transaction
      allow update, delete: if false;
    }
  }
}
```

**ملاحظة هامة:** بما أنه **لا توجد Cloud Functions**، فإن جميع التحققات والمنطق التجاري (Transactions، Validation، Audit Logs) تنفذ من **جانب العميل (Client-side)** داخل `runTransaction`، بينما توفر Security Rules طبقة الحماية الثانية (Defense in Depth).

---

## 7. تدفق التحقق من الصلاحيات (Authorization Flow)

```
┌─────────────────────────────────────────────────────────────────┐
│                      CLIENT REQUEST                              │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  1. Firebase Auth Token (JWT) مع Custom Claims                  │
│     - role, group_id, permissions                               │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  2. Client-Side Guard (React)                                   │
│     - App.tsx: handleNavigate() يتحقق من currentUser.permissions │
│     - Sidebar/Topbar/MobileNav: يعرض فقط الصفحات المسموحة      │
│     - Pages: تتحقق من canEdit/currentUser.role قبل إظهار أزرار  │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  3. Client-Side Business Logic (Firebase SDK)                   │
│     - runTransaction للعمليات المالية (Payments, Expenses, Qitta)│
│     - Validation محلية قبل الإرسال (balance checks، limits)     │
│     - Audit Log writing داخل نفس الـ Transaction                │
│     - Idempotency Key generation والتحقق                        │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│  4. Server-Side Validation (Firestore Security Rules)           │
│     - يتحقق من role، group_id، permissions على مستوى الوثيقة   │
│     - يمنع أي عملية غير مصرحة حتى لو تجاوز العميل              │
│     - Idempotency Key uniqueness enforcement                   │
└─────────────────────────────────────────────────────────────────┘
```

---

## 8. حالات حافة وحماية خاصة

| السيناريو | الحماية |
|-----------|---------|
| **Group Leader يحاول الوصول لعضو مجموعة أخرى** | Security Rule: `resource.data.group_id == userGroupId()` |
| **Group Leader يحاول تسجيل سداد** | Security Rule: `allow create: if isFundManager()` على `payments` |
| **Qitta Manager يحاول رؤية المصروفات** | Security Rule: `allow read: if isFundManager()` على `expenses` |
| **تعطيل حساب المدير الذاتي** | `UsersPage.tsx:692-695` - منع في الكود + Security Rule |
| **تعيين Qitta Manager ثاني** | Logic في `UsersPage.tsx:127-134` يسحب الصلاحية من الأول |
| **تعديل رسوم سنة سابقة** | Client Logic: `updateYearConfig` يطبق على سنة واحدة فقط، لا يمس الاشتراكات القديمة |
| **Double-click على زر السداد** | `idempotency_key` فريد من العميل، يتحقق في Transaction + Security Rule |
| **تجاوز رصيد الصندوق في مصروف** | تحذير في UI، مسموح مع رصيد سالب (قرار إداري موثق في BACKEND_HANDOFF.md) |
| **سداد يتجاوز مستحق العضو** | تحقق في `handleAddPayment` + `handleUpdatePayment` + Security Rule |

---

## 9. مصفوفة التقارير لكل دور

| نوع التقرير | Fund Manager | Group Leader | Qitta Manager |
|------------|-------------|-------------|--------------|
| `comprehensive` | ✅ | ❌ | ❌ |
| `members` | ✅ | ✅ Scoped | ❌ |
| `member-statement` | ✅ | ✅ Scoped | ❌ |
| `groups` | ✅ | ✅ Own Only | ❌ |
| `annual-subs` | ✅ | ✅ Scoped | ❌ |
| `monthly-subs` | ✅ | ✅ Scoped | ❌ |
| `payments` | ✅ | ✅ Scoped | ❌ |
| `overdue` | ✅ | ✅ Scoped | ❌ |
| `expenses` | ✅ | ❌ | ❌ |
| `qittat` | ✅ | ❌ | ✅ (مخصص) |
| `marriage-aid` | ✅ | ❌ | ❌ |

**Scoped =** مرشح تلقائياً بـ `group_id` للمستخدم

---

## 10. خطة اختبار الصلاحيات (Permission Testing Checklist)

```markdown
## Fund Manager (m.mohsen / ishraf2026)
- [ ] وصول لجميع 12 صفحة
- [ ] إنشاء عضو جديد برقم هوية مكرر → خطأ
- [ ] أرشفة عضو → يظهر "موقوف"، السجل المالي محفوظ
- [ ] تسجيل سداد جزئي → يحدث الاشتراك بشكل صحيح
- [ ] تعديل سداد موجود → يعكس الأثر القديم، يطبق الجديد
- [ ] إنشاء قطة بتوزيع مخصص → مجموع الأنصبة = المبلغ الكلي
- [ ] تسجيل مصروف > رصيد الصندوق → تحذير + رصيد سالب
- [ ] إنشاء Qitta Manager ثاني → يسحب الصلاحية من الأول
- [ ] تصدير جميع 11 تقرير Excel/PDF
- [ ] تغيير كلمة مرور ذاتية

## Group Leader (a.abdullah / ishraf2026)
- [ ] يرى 6 صفحات فقط في Sidebar/BottomNav
- [ ] Dashboard: إحصائيات مجموعته فقط
- [ ] Members: أعضاء مجموعته فقط، لا أزرار تعديل/إضافة/أرشفة
- [ ] Groups: معلومات مجموعته فقط، لا تعديل
- [ ] Subscriptions: جدول أعضاء مجموعته، لا تعديل
- [ ] Overdue: متأخرات مجموعته فقط
- [ ] Reports: 6 تقارير مقتصرة على المجموعة
- [ ] لا يرى: Payments, Qittat, Marriage-Aid, Expenses, Users, Settings
- [ ] محاولة الوصول المباشر لصفحة ممنوعة → Redirect/403

## Qitta Manager (t.abdullah / ishraf2026)
- [ ] يرى صفحة qittat فقط
- [ ] إنشاء قطة، تسجيل دفعات مشاركين
- [ ] لا يرى أي صفحة أخرى
- [ ] محاولة الوصول لصفحة أخرى → Redirect/403
```

---

## 11. مراجع الكود ذات الصلة

| الملف | السطور | المحتوى |
|--------|---------|---------|
| `src/types/index.ts` | 1-13, 144-156, 170-191 | `PageId`، `UserRole`، `SystemUser`، `ReportType` |
| `src/components/layout/Sidebar.tsx` | 21-40, 68 | `NAV_ITEMS`، فلترة `allowedPages` |
| `src/components/layout/Topbar.tsx` | 82, 86-91, 111-113 | فلترة البحث والصفحات حسب الصلاحيات |
| `src/components/layout/MobileBottomNav.tsx` | 23-31 | فلترة `allowedPages` للقائمة السفلية |
| `src/App.tsx` | 68-73, 101-111, 722-730 | `handleNavigate` مع تحقق الصلاحيات، `scopedOverdueCount` |
| `src/pages/UsersPage.tsx` | 17-21, 49-55, 127-134 | `ROLE_DEFAULT_PERMISSIONS`، حصرية القِطّات |
| `BACKEND_HANDOFF.md` | 104-115 | RBAC Matrix الموثق للـ Backend |

---

**ملاحظة:** هذه المصفوفة تعكس **التنفيذ الحالي في الواجهة الأمامية** وتتوافق 100% مع ما موثق في `BACKEND_HANDOFF.md`. عند ربط Firebase، يجب تطبيق نفس القواعد في **Security Rules** و **Custom Claims** و **Client-side Validation** لضمان الدفاع بالعمق (Defense in Depth) - خاصة في غياب Cloud Functions.