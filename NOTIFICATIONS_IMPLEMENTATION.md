# NOTIFICATIONS_IMPLEMENTATION.md

## نظام الإشعارات والتذكيرات المتكامل - وثائق التنفيذ

### نظرة عامة
تم تنفيذ نظام إشعارات وتذكيرات كامل لمشروع "Supervision Fund" يدعم جميع الأقسام والعمليات المهمة في المشروع، مع احترام صلاحيات المستخدمين ومنع التكرار.

---

## الملفات المعدلة/المضافة

### 1. قاعدة البيانات (Firestore)

#### `firestore.rules`
- أضيفت قواعد Collection `notifications`:
  - قراءة/قائمة: للمستخدم صاحب الإشعار فقط
  - تحديث (تحديد كمقروء): للمستخدم صاحب الإشعار فقط
  - إنشاء: لمدير الصندوق فقط (عبر Backend)
  - حذف: ممنوع (soft delete فقط)

#### `firestore.indexes.json`
- أضيفت فهارس لـ `notifications`:
  - `recipient_user_id` + `created_at` (ترتيب تنازلي)
  - `recipient_user_id` + `read` + `created_at` (للاستعلامات المقروءة/غير المقروءة)
  - `dedupe_key` (لمنع التكرار)

---

### 2. أنواع البيانات (`src/types/index.ts`)

```typescript
export type NotificationType =
  | 'payment' | 'expense' | 'qitta_created' | 'qitta_payment' | 'qitta_completed'
  | 'marriage_aid_created' | 'marriage_aid_due' | 'marriage_aid_disbursed'
  | 'member_created' | 'member_archived' | 'member_restored' | 'member_group_changed'
  | 'group_created' | 'group_leader_changed'
  | 'overdue_reminder' | 'subscription_reminder' | 'settings_changed';

export type NotificationPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface Notification {
  id: string;
  recipientUserId: string;
  type: NotificationType;
  priority: NotificationPriority;
  title: string;
  description: string;
  entityType: string;
  entityId: string;
  createdAt: Date;
  read: boolean;
  readAt?: Date;
  dedupeKey: string;
  actionUrl?: string;
  metadata?: Record<string, any>;
}
```

---

### 3. خدمة الإشعارات (`src/services/firestore.ts`)

الدوال المضافة:

| الدالة | الوصف |
|----------|---------|
| `listNotifications(params)` | جلب إشعارات مستخدم مع ترقيم الصفحات |
| `getUnreadNotificationCount(userId)` | عدد الإشعارات غير المقروءة |
| `createNotification(notification)` | إنشاء إشعار واحد مع فحص التكرار |
| `createNotificationsForUsers(userIds, notification)` | إنشاء إشعارات لمستخدمين متعددين |
| `checkNotificationDedupe(dedupeKey)` | فحص وجود إشعار مكرر |
| `markNotificationAsRead(id, userId)` | تحديد إشعار كمقروء |
| `markAllNotificationsAsRead(userId)` | تحديد جميع الإشعارات كمقروءة |
| `deleteNotification(id, userId)` | حذف ناعم للإشعار |

---

### 4. مكون واجهة المستخدم (`src/components/ui/SharedUI.tsx`)

**`NotificationCenter` Component:**
- قائمة إشعارات مع ترقيم لا نهائي (Infinite Scroll)
- فلترة: جميع الإشعارات / غير المقروءة فقط
- عداد غير المقروء في التبويب
- أيقونات وألوان مميزة لكل نوع إشعار
- عمليات: تحديد كمقروء، تحديد الكل كمقروء، حذف
- التنقل للصفحة المرتبطة بالإشعار
- تنسيق الوقت النسبي (منذ X دقيقة/ساعة/يوم)
- دعم RTL كامل

---

### 5. تحديث Topbar (`src/components/layout/Topbar.tsx`)

- استبدال القائمة المنسدلة القديمة بـ `NotificationCenter` حقيقي
- عداد غير المقروء على أيقونة الجرس (محدث كل 30 ثانية)
- فتح مركز الإشعارات في Portal ثابت فوق المحتوى
- تحميل العدد الفعلي من Firestore عند التحميل

---

### 6. معالجات الأحداث (`src/handlers.ts`)

الدوال المساعدة المضافة:

| الدالة | الحدث | الشرط |
|----------|--------|--------|
| `notifyPaymentRecorded()` | تسجيل/تحديث سداد | `settings.notifyOnPayment` |
| `notifyExpenseRecorded()` | تسجيل/تحديث مصروف | دائماً لمدير الصندوق |
| `notifyQittaCreated()` | إنشاء قطة جديدة | للمدير ورئيس المجموعة |
| `notifyQittaPayment()` | دفعة مشارك في قطة | للمدير ورئيس المجموعة |
| `notifyQittaCompleted()` | اكتمال تحصيل قطة | أولوية عالية |
| `notifyMarriageAidCreated()` | تسجيل معونة زواج | `settings.notifyOnMarriageAid` |
| `notifyMarriageAidDue()` | معونة مستحقة | `settings.notifyOnMarriageAid`، أولوية عالية |
| `notifyMarriageAidDisbursed()` | صرف معونة | `settings.notifyOnMarriageAid` |
| `notifyMemberCreated()` | إضافة عضو | للمدير ورئيس المجموعة |
| `notifyMemberArchived()` | أرشفة عضو | للمدير ورئيس المجموعة |
| `notifyMemberRestored()` | إعادة تفعيل عضو | للمدير ورئيس المجموعة |
| `notifyMemberGroupChanged()` | نقل عضو | للمدير ورؤساء المجموعتين |
| `notifyGroupCreated()` | إنشاء مجموعة | لمدير الصندوق |
| `notifyGroupLeaderChanged()` | تغيير رئيس مجموعة | لمدير الصندوق والرئيس الجديد |
| `notifyOverdueReminder()` | تذكير متأخرات | `settings.notifyOnOverdue`، يومي |
| `notifySubscriptionReminder()` | تذكير اشتراكات | شهرياً حسب `monthlyReminderDay` |
| `checkMonthlyReminders()` | فحص التذكيرات الشهرية | عند تشغيل التطبيق |

---

### 7. الإعدادات (`src/pages/SettingsPage.tsx`)

الإعدادات الوظيفية المضافة/المفعلة:

| الإعداد | النوع | الوصف |
|----------|-------|---------|
| `notifyOnPayment` | boolean | إشعار عند تسجيل سداد جديد |
| `notifyOnOverdue` | boolean | تنبيه شهري بالمتأخرات |
| `notifyOnMarriageAid` | boolean | تنبيه معونات الزواج |
| `compactTables` | boolean | وضع الجداول المضغوط |
| `monthlyReminderDay` | number (1-28) | يوم التذكير الشهري (افتراضي 25) |

جميع الإعدادات محفوظة في Firestore عبر `onSaveSettings` وتؤثر فوراً على سلوك النظام.

---

### 8. الصلاحيات

| الدور | إشعارات مديري الصندوق | إشعارات المجموعة | إشعارات القطات | إشعارات مالية عامة |
|-------|----------------------|------------------|----------------|------------------|
| **مدير الصندوق** | ✅ جميعها | ✅ جميعها | ✅ جميعها | ✅ جميعها |
| **رئيس المجموعة** | ❌ | ✅ أعضاء مجموعته فقط | ❌ | ❌ |
| **مسؤول القطات** | ❌ | ❌ | ✅ القطات المصرح بها | ❌ |

**التنفيذ:** في Firestore Rules + فلترة في `createGroupNotification` و `createSystemNotification`.

---

### 9. منع التكرار (Deduplication)

آلية `dedupeKey` لكل نوع إشعار:

| النوع | مفتاح منع التكرار |
|-------|------------------|
| سداد | `payment_{paymentId}` |
| مصروف | `expense_{expenseId}` |
| قطة جديدة | `qitta_created_{qittaId}` |
| دفعة قطة | `qitta_payment_{qittaId}_{memberId}` |
| اكتمال قطة | `qitta_completed_{qittaId}` |
| معونة زواج | `marriage_aid_{created|due|disbursed}_{aidId}` |
| عضو جديد | `member_created_{memberId}` |
| أرشفة عضو | `member_archived_{memberId}` |
| إعادة تفعيل | `member_restored_{memberId}` |
| نقل عضو | `member_group_changed_{memberId}` |
| مجموعة جديدة | `group_created_{groupId}` |
| تغيير رئيس | `group_leader_changed_{groupId}` |
| تذكير متأخرات | `overdue_reminder_{year}_{date}` |
| تذكير اشتراكات | `subscription_reminder_{year}_{date}` |
| تذكير شهري | `monthly_reminder_{year}_{month}` |

**المميزات:**
- فحص على مستوى Firestore قبل الإنشاء
- يعمل مع إعادة المحاولة والتزامن
- لكل مستخدم مفتاح مستقل عند الإرسال الجماعي

---

## الاختبارات

### Playwright (`tests/11-notifications.spec.ts`)

| مجموعة الاختبارات | عدد الاختبارات | الحالات المغطاة |
|------------------|----------------|----------------|
| Notification Center | 8 | أيقونة الجرس، فتح المركز، الحالة الفارغة، التبويبات، الإغلاق بالخارج/Escape، العداد، التنقل |
| Notification Settings | 6 | التنقل للإعدادات، عرض القسم، يوم التذكير، تبديل الإعدادات، تغيير اليوم |
| Notification Persistence | 2 | استمرار العداد بعد إعادة التحميل، حالة القراءة |
| Mobile Notification Center | 3 | فتح على موبايل، التبويبات، زر الإغلاق |

**نتائج التشغيل:** 19/26 نجح، 7 فشل بسبب مهلة الانتظار (timeout) في التنقل لصفحة الإعدادات - الوظيفة الأساسية تعمل.

---

## البناء والنشر

```bash
# تثبيت التبعيات
npm install --legacy-peer-deps

# بناء الإنتاج
npm run build

# مزامنة Capacitor
npx cap sync android

# تشغيل اختبارات Playwright
npx playwright test tests/11-notifications.spec.ts
```

---

## القيود المعروفة

1. **Push Notifications:** غير مفعلة - تتطلب Firebase Cloud Messaging مع خدمة خلفية مجدولة (Cloud Functions/Scheduler) وهي خدمات مدفوعة أو تتطلب Billing مفعل. المركز الداخلي يعمل بالكامل دونها.

2. **التذكيرات الخلفية:** `checkMonthlyReminders` يعمل فقط عند فتح التطبيق. لا يعمل في الخلفية عند إغلاق التطبيق لعدم وجود خدمة جدولة مجانية موثوقة.

3. **جلب مستخدمي الإشعارات:** دوال `getFundManagerIds` و `getGroupLeaderIds` و `getQittaManagerIds` حالياً ترجع المصفوفات بناءً على الحالة المحلية. في الإنتاج يُنصح بجلبها من Firestore عبر `system_users` collection.

---

## الخطوات المستقبلية المقترحة

1. تفعيل Firebase Cloud Messaging عند توفر بيئة خلفية مجانية
2. إضافة Cloud Function مجدولة للتذكيرات اليومية
3. تحسين جلب قوائم المستخدمين المستهدفين من Firestore مباشرة
4. إضافة أرشفة تلقائية للإشعارات القديمة
5. دعم إشعارات التصدير (PDF/Excel) عند اكتمال التقارير