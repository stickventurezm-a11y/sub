# مخطط قاعدة البيانات - صندوق الإشراف (ذوي محسن)

**قاعدة البيانات المستهدفة:** Firebase Firestore (Spark Plan)  
**نموذج البيانات:** NoSQL Document-based مع Collections فرعية  
**وحدة التخزين المالية:** **هللة (BIGINT)** - `amount_halalas = Math.round(amount_sar * 100)`  
**العملة:** ريال سعودي (ر.س) - عرض للمستخدم، هللة للتخزين والحساب

---

## 1. Collections Structure Overview

```
firestore/
├── system_users/           # المستخدمين وصلاحياتهم
├── groups/                 # المجموعات العائلية
├── members/                # أعضاء الصندوق
├── year_configs/           # إعدادات السنوات المالية
├── member_year_subscriptions/  # اشتراكات عضو-سنة
├── payments/               # سجلات السداد
├── expenses/               # المصروفات
├── qittat/                 # القِطّات (الرئيسية)
│   └── {qittaId}/participants/  # مشاركو القطة (sub-collection)
├── marriage_aids/          # معونات الزواج
├── fund_settings/          # إعدادات الصندوق (وثيقة وحيدة)
└── audit_logs/             # سجل التدقيق (Append-only)
```

---

## 2. Collections تفصيلية

### 2.1 `system_users` - المستخدمين

**Document ID:** `uid` (من Firebase Auth UID)

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `name` | string | نعم | الاسم الكامل |
| `username` | string | نعم | اسم مستخدم فريد (lowercase، unique) |
| `password_hash` | string | لا | **فقط للخيار الثالث** - Argon2id/bcrypt hash (لا يُخزن في العميل) |
| `role` | string | نعم | `مدير الصندوق` \| `رئيس المجموعة` \| `مسؤول القطات` |
| `group_id` | string | لا | FK → `groups.id` (لـ رئيس المجموعة فقط) |
| `group_name` | string | لا | اسم المجموعة (denormalized للعرض السريع) |
| `permissions` | array<string> | نعم | مصفوفة `PageId` المسموحة |
| `status` | string | نعم | `نشط` \| `معطل` |
| `created_at` | timestamp | نعم | تاريخ الإنشاء |
| `last_login_at` | timestamp | لا | آخر تسجيل دخول |
| `must_change_password` | boolean | لا | إجبار تغيير كلمة المرور عند الدخول القادم |

**فهارس مطلوبة:**
- `username` (Unique)
- `group_id` + `status`
- `role` + `status`

**قواعد أمنية (Security Rules):**
```javascript
// النظام يقرأ مستخدميه فقط
match /system_users/{uid} {
  allow read: if request.auth != null && request.auth.uid == uid;
  allow write: if request.auth != null && 
    (request.auth.uid == uid || get(/databases/$(database)/documents/system_users/$(request.auth.uid)).data.role == 'مدير الصندوق');
}
```

**ملاحظة هامة:** اعتماداً على خيار المصادقة المختار (انظر `auth-options-comparison.md`):
- **الخيار 1 (Firebase Auth):** لا يُخزن `password_hash` في Firestore، المصادقة عبر Firebase Auth فقط
- **الخيار 2 (Cloudflare Workers):** لا يُخزن `password_hash` في Firestore، التحقق عبر Worker
- **الخيار 3 (Custom في Firestore):** يُخزن `password_hash` مشفر بـ Argon2id، التحقق من جانب العميل/Worker

---

### 2.2 `groups` - المجموعات العائلية

**Document ID:** Auto-generated

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `name` | string | نعم | اسم المجموعة (Unique) |
| `leader_member_id` | string | نعم | FK → `members.id` |
| `leader_user_id` | string | لا | FK → `system_users.uid` (اختياري، للربط التلقائي) |
| `leader_name` | string | نعم | اسم الرئيس (denormalized) |
| `description` | string | لا | وصف المجموعة |
| `created_at` | timestamp | نعم | تاريخ الإنشاء |
| `base_member_count` | number | لا | عدد الأعضاء الأساسي (للإحصائيات) |

**فهارس مطلوبة:**
- `name` (Unique)
- `leader_member_id`
- `leader_user_id`

---

### 2.3 `members` - الأعضاء

**Document ID:** Auto-generated

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `serial` | number | نعم | رقم تسلسلي فريد (1, 2, 3...) |
| `name` | string | نعم | الاسم الكامل |
| `national_id` | string | نعم | رقم الهوية (Unique، 10 أرقام) |
| `birth_date` | timestamp | نعم | تاريخ الميلاد |
| `group_id` | string | نعم | FK → `groups.id` |
| `group_name` | string | نعم | اسم المجموعة (denormalized) |
| `join_date` | timestamp | نعم | تاريخ الانضمام للصندوق |
| `member_status` | string | نعم | `نشط` \| `موقوف` (Soft delete) |
| `subscription_status` | string | نعم | `مسدد` \| `متأخر` \| `مسدد جزئياً` (محسوب) |
| `phone` | string | لا | رقم جوال (اختياري) |
| `created_at` | timestamp | نعم | تاريخ إنشاء السجل |
| `updated_at` | timestamp | نعم | آخر تحديث |

**فهارس مطلوبة:**
- `national_id` (Unique)
- `group_id` + `member_status`
- `serial` (Unique)

**قواعد مهمة:**
- **لا حذف فيزيائي (Hard Delete)** - يستخدم `member_status = 'موقوف'` للحفاظ على السجلات المالية
- `subscription_status` محسوب من `member_year_subscriptions`، يخزن للقراءة السريعة

---

### 2.4 `year_configs` - إعدادات السنوات المالية

**Document ID:** `year` (string أو number، مثال: `"2026"` أو `"1447"`)

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `year` | number | نعم | السنة (ميلادية أو هجرية) - Primary Key |
| `founding_fee_halalas` | number | نعم | رسوم التأسيس بالهللة (BIGINT ≥ 0) |
| `monthly_fee_halalas` | number | نعم | الاشتراك الشهري بالهللة (BIGINT > 0) |
| `months_count` | number | نعم | عدد الأشهر (افتراضي 12) |
| `is_hijri` | boolean | لا | هل السنة هجرية؟ (للعرض فقط) |
| `created_at` | timestamp | نعم | تاريخ الإنشاء |
| `updated_at` | timestamp | نعم | آخر تعديل للرسوم |

**قاعدة حرجة - عزل السنوات:**
- تعديل رسوم سنة معينة (`founding_fee`، `monthly_fee`) **يطبق فقط على سجلات تلك السنة**
- لا يمس سجلات السنوات السابقة أو اللاحقة
- كل سنة مستقلة بحساباتها

---

### 2.5 `member_year_subscriptions` - اشتراكات عضو-سنة

**Document ID:** `{memberId}_{year}` (Composite key، مثال: `"mem-1_2026"`)

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `member_id` | string | نعم | FK → `members.id` |
| `year` | number | نعم | FK → `year_configs.year` |
| `founding_paid_halalas` | number | نعم | مدفوع التأسيس بالهللة (افتراضي 0) |
| `month_paid_halalas` | array<number> | نعم | مصفوفة 12 عنصر، مدفوع كل شهر بالهللة |
| `founding_status` | string | نعم | `paid` \| `overdue` \| `partial` (محسوب) |
| `months` | array<string> | نعم | مصفوفة 12 حالة: `paid` \| `overdue` \| `partial` \| `upcoming` |
| `created_at` | timestamp | نعم | تاريخ إنشاء الاشتراك |
| `updated_at` | timestamp | نعم | آخر تحديث (سداد/تعديل) |

**قيد فريد:** `member_id` + `year` (Unique)

**فهارس مطلوبة:**
- `member_id` + `year` (Unique)
- `year` + `founding_status`
- `member_id` (للاستعلامات بالعضو)

**ملاحظة هامة:** `month_paid_halalas` يخزن المبالغ الدقيقة بالهللة لكل شهر، مما يدعم السداد الجزئي الدقيق (ليس فقط عد الخانات).

---

### 2.6 `payments` - سجلات السداد

**Document ID:** Auto-generated

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `member_id` | string | نعم | FK → `members.id` |
| `member_name` | string | نعم | اسم العضو (denormalized) |
| `national_id` | string | نعم | رقم الهوية (denormalized) |
| `group_id` | string | نعم | FK → `groups.id` |
| `group_name` | string | نعم | اسم المجموعة (denormalized) |
| `year` | number | نعم | السنة المالية |
| `months_label` | string | نعم | وصف النصي (مثال: "التأسيس + يناير - مارس") |
| `allocated_to_founding_halalas` | number | لا | مبلغ موجه للتأسيس بالهللة |
| `allocated_month_indices` | array<number> | لا | فهارس الأشهر الموجهة (0-11) |
| `due_halalas_snapshot` | number | نعم | المستحق قبل السداد (snapshot بالهللة) |
| `amount_halalas` | number | نعم | المبلغ المدفوع بالهللة (> 0) |
| `remaining_halalas_snapshot` | number | نعم | المتبقي بعد السداد (snapshot بالهللة) |
| `payment_method` | string | نعم | `تحويل بنكي` \| `نقدي` \| `شيك` |
| `paid_at` | timestamp | نعم | تاريخ السداد |
| `status` | string | نعم | `مكتمل` \| `مدفوع جزئياً` |
| `notes` | string | لا | ملاحظات (رقم حوالة، إلخ) |
| `recorded_by_user_id` | string | نعم | FK → `system_users.uid` |
| `recorded_by_name` | string | نعم | اسم المسجل (denormalized) |
| `created_at` | timestamp | نعم | تاريخ إنشاء السجل |
| `idempotency_key` | string | لا | مفتاح منع التكرار (UUID من العميل) |

**فهارس مطلوبة:**
- `member_id` + `year` + `paid_at`
- `group_id` + `year` + `paid_at`
- `idempotency_key` (Unique، لمنع التكرار)
- `recorded_by_user_id` + `created_at`
- `paid_at` (للترتيب الزمني)

**قواعد العمل (Client-side Transactions):**
- يتم إنشاؤها داخل **Firestore Client Transaction** (`runTransaction`) مع تحديث `member_year_subscriptions`
- `idempotency_key` مرسل من العميل لمنع تسجيل السداد مرتين
- `due_halalas_snapshot` و `remaining_halalas_snapshot` لقطات لحظية للتدقيق
- **لا Cloud Functions** - كل منطق العمل من جانب العميل ضمن Transaction

---

### 2.7 `expenses` - المصروفات

**Document ID:** Auto-generated

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `operation_number` | string | نعم | رقم عملية فريد: `EXP-{year}-{NNNN}` |
| `year` | number | نعم | السنة المالية |
| `title` | string | نعم | عنوان المصروف |
| `reason` | string | نعم | سبب/تفصيل المصروف |
| `category` | string | نعم | `ضيافة ومناسبات` \| `مساعدات عاجلة` \| `تشغيل وإدارة` \| `صيانة ومرافق` \| `دعم أسري` |
| `amount_halalas` | number | نعم | المبلغ بالهللة (> 0) |
| `balance_before_halalas` | number | نعم | رصيد الصندوق قبل المصروف (بالهللة) |
| `balance_after_halalas` | number | نعم | رصيد الصندوق بعد المصروف (بالهللة) |
| `expense_date` | timestamp | نعم | تاريخ المصروف |
| `recorded_by_user_id` | string | نعم | FK → `system_users.uid` |
| `recorded_by_name` | string | نعم | اسم المسجل (denormalized) |
| `notes` | string | لا | ملاحظات (رقم فاتورة، إلخ) |
| `created_at` | timestamp | نعم | تاريخ إنشاء السجل |

**فهارس مطلوبة:**
- `year` + `expense_date`
- `operation_number` (Unique)
- `category` + `year`
- `recorded_by_user_id` + `created_at`

**قاعدة الرصيد التراكمي (Client-side):**
- `totalRevenue = sum(payments.amount_halalas)` (جميع المدفوعات المسجلة)
- المصروفات مرتبة زمنياً (الأقدم للأحدث)
- `balanceBefore` = الرصيد الجاري قبل هذا المصروف
- `balanceAfter` = `balanceBefore - amount_halalas`
- عند إضافة/تعديل/حذف أي مصروف أو دفعة → **إعادة احتساب كامل** لجميع المصروفات اللاحقة زمنياً
- يتم داخل **Client-side Transaction** لضمان Atomicity

---

### 2.8 `qittat` - القِطّات (الرئيسية)

**Document ID:** Auto-generated

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `name` | string | نعم | اسم القطة |
| `reason` | string | نعم | السبب (مثال: "إيجار استراحة") |
| `description` | string | لا | وصف تفصيلي |
| `created_at` | timestamp | نعم | تاريخ الإنشاء |
| `total_amount_halalas` | number | نعم | المبلغ الكلي بالهللة (> 0) |
| `distribution_mode` | string | نعم | `equal` \| `custom` |
| `status` | string | نعم | `جديدة` \| `قيد التحصيل` \| `مكتملة` |
| `created_by_user_id` | string | نعم | FK → `system_users.uid` |
| `created_by_name` | string | نعم | اسم المنشئ (denormalized) |

---

### 2.9 `qittat/{qittaId}/participants` - مشاركو القطة (Sub-collection)

**Document ID:** `{memberId}`

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `member_id` | string | نعم | FK → `members.id` |
| `member_name` | string | نعم | اسم العضو (denormalized) |
| `share_amount_halalas` | number | نعم | نصيب العضو بالهللة (≥ 0) |
| `paid_amount_halalas` | number | نعم | المسدد بالهللة (≥ 0) |
| `status` | string | نعم | `لم يدفع` \| `دفع جزئياً` \| `سدد كامل المبلغ` (محسوب) |
| `last_payment_at` | timestamp | لا | آخر تاريخ سداد |
| `updated_at` | timestamp | نعم | آخر تحديث |

**قيد فريد:** `qitta_id` + `member_id` (Unique ضمن الـ sub-collection)

**خوارزمية التوزيع المتساوي (`distributeAmountExactly`):**
```typescript
// المجموع بالهللة
totalH = total_amount_halalas
baseH = Math.floor(totalH / N)
remH = totalH % N
// أول remH مشاركين يحصلون على baseH + 1، الباقي baseH
// يضمن: sum(shares) === totalH دائماً 100%
```

---

### 2.10 `marriage_aids` - معونات الزواج

**Document ID:** Auto-generated

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `member_id` | string | نعم | FK → `members.id` |
| `member_name` | string | نعم | اسم العضو (denormalized) |
| `national_id` | string | نعم | رقم الهوية (denormalized) |
| `birth_date` | timestamp | نعم | تاريخ الميلاد |
| `amount_halalas` | number | نعم | قيمة المعونة بالهللة (> 0) |
| `due_date` | timestamp | نعم | تاريخ الاستحقاق |
| `disbursement_date` | timestamp | لا | تاريخ الصرف الفعلي |
| `status` | string | نعم | `مستحقة` \| `تم الصرف` \| `قيد الانتظار` |
| `notes` | string | لا | ملاحظات |
| `approved_by_user_id` | string | لا | FK → `system_users.uid` (من اعتمد الصرف) |
| `created_at` | timestamp | نعم | تاريخ إنشاء السجل |
| `updated_at` | timestamp | نعم | آخر تحديث |

**فهارس مطلوبة:**
- `member_id` + `status`
- `status` + `due_date`
- `due_date`

**ملاحظة تنظيمية (من BACKEND_HANDOFF.md):**
> معونة الزواج تُدار كبند مستقل لمتابعة الاستحقاق والصرف، **ولا تخصم تلقائياً من رصيد الصندوق العام** إلا عند توثيق سند صرف في قسم المصروفات.

---

### 2.11 `fund_settings` - إعدادات الصندوق

**Document ID:** `"settings"` (وثيقة وحيدة - Singleton)

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `fund_name` | string | نعم | اسم الصندوق (مثال: "صندوق الإشراف") |
| `sub_name` | string | نعم | الاسم الفرعي (مثال: "ذوي محسن") |
| `currency` | string | نعم | العملة (مثال: "ر.س") |
| `city` | string | نعم | المدينة/المقر |
| `notify_on_payment` | boolean | نعم | إشعار عند سداد جديد |
| `notify_on_overdue` | boolean | نعم | تنبيه شهري بالمتأخرات |
| `notify_on_marriage_aid` | boolean | نعم | تنبيه عند استحقاق معونة زواج |
| `monthly_reminder_day` | number | نعم | يوم التذكير الشهري (1-28) |
| `compact_tables` | boolean | نعم | عرض جداول مضغوطة |
| `updated_at` | timestamp | نعم | آخر تعديل |
| `updated_by_user_id` | string | نعم | من عدل الإعدادات |

---

### 2.12 `audit_logs` - سجل التدقيق (Append-only، إلزامي)

**Document ID:** Auto-generated (Timestamp-based)

| الحقل | النوع | مطلوب | وصف |
|--------|-------|-------|-----|
| `actor_user_id` | string | نعم | FK → `system_users.uid` (من فعل العملية) |
| `actor_name` | string | نعم | اسم الفاعل (denormalized) |
| `action` | string | نعم | نوع العملية: `CREATE` \| `UPDATE` \| `DELETE` \| `ARCHIVE` \| `DISBURSE` \| `PAYMENT` \| `EXPENSE` \| `QITTA_PAY` \| `PASSWORD_CHANGE` \| `PERMISSION_CHANGE` |
| `entity_type` | string | نعم | `member` \| `group` \| `subscription` \| `payment` \| `expense` \| `qitta` \| `marriage_aid` \| `user` \| `settings` \| `year_config` |
| `entity_id` | string | نعم | معرف الكيان المتأثر |
| `before_json` | map | لا | الحالة قبل التعديل (للـ UPDATE/DELETE) |
| `after_json` | map | لا | الحالة بعد التعديل (للـ CREATE/UPDATE) |
| `ip_address` | string | لا | عنوان IP (إن توفر) |
| `user_agent` | string | لا | User Agent |
| `created_at` | timestamp | نعم | وقت العملية |

**فهارس مطلوبة:**
- `actor_user_id` + `created_at`
- `entity_type` + `entity_id` + `created_at`
- `action` + `created_at`
- `created_at` (للترتيب الزمني)

**قواعد:**
- **Append-only**: لا يُعدل ولا يُحذف أبداً
- يُكتب في نفس الـ Client Transaction للعملية الأصلية
- يحتفظ به لمدة 7 سنوات على الأقل (امتثال)

---

## 3. العلاقات بين البيانات (Entity Relationships)

```
system_users (1) ──────< (N) groups (leader_user_id)
system_users (1) ──────< (N) payments (recorded_by_user_id)
system_users (1) ──────< (N) expenses (recorded_by_user_id)
system_users (1) ──────< (N) qittat (created_by_user_id)
system_users (1) ──────< (N) marriage_aids (approved_by_user_id)
system_users (1) ──────< (N) audit_logs (actor_user_id)

groups (1) ──────< (N) members (group_id)
groups (1) ──────< (N) payments (group_id)

members (1) ──────< (N) member_year_subscriptions (member_id)
members (1) ──────< (N) payments (member_id)
members (1) ──────< (N) qittat_participants (member_id)
members (1) ──────< (N) marriage_aids (member_id)

year_configs (1) ──────< (N) member_year_subscriptions (year)
year_configs (1) ──────< (N) payments (year)

member_year_subscriptions (1) ──────< (N) payments (member_id + year)

qittat (1) ──────< (N) qittat_participants (qitta_id)
```

---

## 4. استراتيجية المعرفات (IDs)

| الكيان | استراتيجية ID | مثال |
|---------|---------------|------|
| `system_users` | Firebase Auth UID | `a1b2c3d4...` |
| `groups` | Firestore Auto-ID | `grp-xyz789` |
| `members` | Firestore Auto-ID | `mem-abc123` |
| `year_configs` | السنة كرقم/نص | `"2026"` أو `"1447"` |
| `member_year_subscriptions` | Composite: `{memberId}_{year}` | `"mem-abc123_2026"` |
| `payments` | Firestore Auto-ID | `pay-def456` |
| `expenses` | Firestore Auto-ID | `exp-ghi789` |
| `qittat` | Firestore Auto-ID | `qit-jkl012` |
| `qittat_participants` | `memberId` (ضمن sub-collection) | `mem-abc123` |
| `marriage_aids` | Firestore Auto-ID | `mar-mno345` |
| `fund_settings` | ثابت: `"settings"` | `"settings"` |
| `audit_logs` | Timestamp-based | `audit_1700000000000_abc` |

---

## 5. الفهارس المركبة المطلوبة (Composite Indexes)

```javascript
// Firestore Indexes (firestore.indexes.json)
{
  "indexes": [
    // Payments
    { "collectionGroup": "payments", "fields": [{ "fieldPath": "member_id" }, { "fieldPath": "year" }, { "fieldPath": "paid_at", "order": "DESC" }] },
    { "collectionGroup": "payments", "fields": [{ "fieldPath": "group_id" }, { "fieldPath": "year" }, { "fieldPath": "paid_at", "order": "DESC" }] },
    { "collectionGroup": "payments", "fields": [{ "fieldPath": "idempotency_key" }] }, // Unique
    
    // Members
    { "collectionGroup": "members", "fields": [{ "fieldPath": "group_id" }, { "fieldPath": "member_status" }, { "fieldPath": "join_date", "order": "DESC" }] },
    { "collectionGroup": "members", "fields": [{ "fieldPath": "national_id" }] }, // Unique
    
    // Subscriptions
    { "collectionGroup": "member_year_subscriptions", "fields": [{ "fieldPath": "member_id" }, { "fieldPath": "year" }] }, // Unique
    { "collectionGroup": "member_year_subscriptions", "fields": [{ "fieldPath": "year" }, { "fieldPath": "founding_status" }] },
    
    // Expenses
    { "collectionGroup": "expenses", "fields": [{ "fieldPath": "year" }, { "fieldPath": "expense_date", "order": "DESC" }] },
    { "collectionGroup": "expenses", "fields": [{ "fieldPath": "category" }, { "fieldPath": "year" }] },
    { "collectionGroup": "expenses", "fields": [{ "fieldPath": "operation_number" }] }, // Unique
    
    // Qittat Participants
    { "collectionGroup": "participants", "fields": [{ "fieldPath": "qitta_id" }, { "fieldPath": "member_id" }] }, // Unique per qitta
    { "collectionGroup": "participants", "fields": [{ "fieldPath": "member_id" }, { "fieldPath": "status" }] },
    
    // Marriage Aids
    { "collectionGroup": "marriage_aids", "fields": [{ "fieldPath": "member_id" }, { "fieldPath": "status" }] },
    { "collectionGroup": "marriage_aids", "fields": [{ "fieldPath": "status" }, { "fieldPath": "due_date" }] },
    
    // Audit Logs
    { "collectionGroup": "audit_logs", "fields": [{ "fieldPath": "actor_user_id" }, { "fieldPath": "created_at", "order": "DESC" }] },
    { "collectionGroup": "audit_logs", "fields": [{ "fieldPath": "entity_type" }, { "fieldPath": "entity_id" }, { "fieldPath": "created_at", "order": "DESC" }] },
    { "collectionGroup": "audit_logs", "fields": [{ "fieldPath": "action" }, { "fieldPath": "created_at", "order": "DESC" }] },
    { "collectionGroup": "audit_logs", "fields": [{ "fieldPath": "created_at", "order": "DESC" }] },
    
    // Users
    { "collectionGroup": "system_users", "fields": [{ "fieldPath": "username" }] }, // Unique
    { "collectionGroup": "system_users", "fields": [{ "fieldPath": "group_id" }, { "fieldPath": "status" }] },
    { "collectionGroup": "system_users", "fields": [{ "fieldPath": "role" }, { "fieldPath": "status" }] }
  ]
}
```

---

## 6. قواعد الحذف والتعديل (Data Integrity Rules)

| العملية | القاعدة | السبب |
|----------|---------|-------|
| **حذف عضو** | **ممنوع (Hard Delete)** | استخدم `member_status = 'موقوف'` فقط |
| **حذف مجموعة** | ممنوع إذا بها أعضاء نشطين | أرشفة المجموعة فقط |
| **حذف سنة مالية** | ممنوع إذا لها اشتراكات/مدفوعات | السنوات التاريخية لا تُحذف |
| **حذف دفعة سداد** | مسموح داخل Transaction مع عكس الأثر على الاشتراك | مع Audit Log |
| **تعديل رسوم سنة** | يطبق على تلك السنة فقط | عزل السنوات المالي |
| **تعديل دفعة سداد** | داخل Transaction: عكس القديم + تطبيق الجديد | سلامة الرصيد |
| **تعديل مصروف** | إعادة احتساب رصيد تراكمي لجميع المصروفات اللاحقة | دقة الرصيد |
| **نقل عضو لمجموعة** | تحديث `group_id` في member + جميع السجلات المرتبطة | اتساق البيانات |

---

## 7. المحافظة على السجلات المالية التاريخية

### المبادئ:
1. **لا حذف فيزيائي لأي سجل مالي** - `payments`، `expenses`، `member_year_subscriptions`، `qittat_participants`، `marriage_aids`
2. **Soft Delete فقط** للكيانات الإدارية: `members` (status=موقوف)، `groups`، `system_users` (status=معطل)
3. **Snapshots في المدفوعات**: `due_halalas_snapshot`، `remaining_halalas_snapshot` تلتقط حالة الاشتراك لحظة السداد
4. **Audit Log لكل عملية مالية**: CREATE/UPDATE/DELETE مع before/after JSON
5. **Denormalization محسوبة**: `member_name`، `group_name`، `national_id` في السجلات المالية للقراءة السريعة دون Joins

### استراتيجية الاستعلام للتقارير التاريخية:
```javascript
// مثال: تقرير عضو عبر جميع السنوات
const subs = await db.collection('member_year_subscriptions')
  .where('member_id', '==', memberId)
  .orderBy('year')
  .get();

const payments = await db.collection('payments')
  .where('member_id', '==', memberId)
  .orderBy('paid_at')
  .get();

// كل سنة مستقلة بحساباتها - لا دمج بين السنوات
```

---

## 8. Migration Strategy من Mock Data

### خطوات النقل (مرة واحدة):
1. **إنشاء `year_configs`** من `INITIAL_YEAR_CONFIGS` (10 سنوات)
2. **إنشاء `groups`** من `INITIAL_GROUPS` (5 مجموعات)
3. **إنشاء `members`** من `INITIAL_MEMBERS` (16 عضو) مع `serial`
4. **إنشاء `system_users`** من `INITIAL_USERS` (5 مستخدمين) → ربط Firebase Auth UIDs
5. **إنشاء `member_year_subscriptions`** من `INITIAL_SUBSCRIPTIONS` (160 سجل: 16 عضو × 10 سنوات)
6. **إنشاء `payments`** من `INITIAL_PAYMENTS` (16 دفعة) مع snapshots محسوبة
7. **إنشاء `qittat` + `participants`** من `INITIAL_QITTAT` (3 قِطّات)
8. **إنشاء `marriage_aids`** من `INITIAL_MARRIAGE_AIDS` (5 معونات)
9. **إنشاء `expenses`** من `INITIAL_EXPENSES` (6 مصروفات) مع رصيد تراكمي محسوب
10. **إنشاء `fund_settings`** من `INITIAL_SETTINGS`
11. **التحقق**: مطابقة الإجماليات (إيرادات، مصروفات، رصيد، متأخرات)

### Script مقترح (Node.js / Firebase Admin SDK):
```typescript
// scripts/migrate-mock-data.ts
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { INITIAL_* } from '../src/data/mockData';
// ... تنفيذ الترتيب أعلاه مع Transactions للبيانات المترابطة
```

---

## 9. ملخص Collections للرجوع السريع

| Collection | Document ID | تقدير الوثائق (الحالي) | النمو المتوقع |
|------------|-------------|------------------------|--------------|
| `system_users` | Auth UID | 5 | < 50 |
| `groups` | Auto-ID | 5 | < 20 |
| `members` | Auto-ID | 16 | < 500 |
| `year_configs` | Year (string) | 10 | < 30 |
| `member_year_subscriptions` | `{memberId}_{year}` | 160 | < 15,000 |
| `payments` | Auto-ID | 16 | < 50,000/year |
| `expenses` | Auto-ID | 6 | < 5,000/year |
| `qittat` | Auto-ID | 3 | < 200/year |
| `qittat_participants` | memberId (sub) | ~24 | < 5,000/year |
| `marriage_aids` | Auto-ID | 5 | < 100/year |
| `fund_settings` | `"settings"` | 1 | 1 |
| `audit_logs` | Auto-ID | 0 | < 100,000/year |

---

**ملاحظة:** هذا المخطط مستمد بالكامل من `src/types/index.ts`، `src/utils/formatters.ts`، `src/data/mockData.ts`، و `BACKEND_HANDOFF.md` - وهو يعكس بدقة lógica النظام الحالية في الواجهة الأمامية.

**تنبيه:** لا توجد Cloud Functions - جميع العمليات المالية (Transactions، Validation، Audit Logs) تنفذ من **جانب العميل (Client-side)** باستخدام `runTransaction` و Security Rules للحماية.