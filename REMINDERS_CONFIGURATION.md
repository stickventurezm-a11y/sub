# REMINDERS_CONFIGURATION.md

## شرح الإعدادات ومواعيد التذكير وآلية تشغيلها

### 1. إعدادات التذكير في `fund_settings`

| الإعداد | النوع | القيمة الافتراضية | الوصف |
|----------|-------|------------------|---------|
| `monthlyReminderDay` | number (1-28) | 25 | يوم الشهر الذي تُرسل فيه التذكيرات الشهرية |
| `notifyOnOverdue` | boolean | true | تفعيل/إيقاف تنبيهات المتأخرات الشهرية |
| `notifyOnPayment` | boolean | true | تفعيل/إيقاف إشعارات تسجيل السداد |
| `notifyOnMarriageAid` | boolean | true | تفعيل/إيقاف إشعارات معونة الزواج |
| `compactTables` | boolean | false | وضع عرض الجداول (لا يؤثر على التذكيرات) |

**موقع التعديل:** صفحة الإعدادات (`/settings`) → قسم "إعدادات الإشعارات والواجهة العامة"

---

### 2. أنواع التذكيرات وآلية تشغيلها

#### أ. التذكير الشهري التلقائي (`checkMonthlyReminders`)

**التشغيل:** عند تحميل التطبيق (App Load) عبر `useEffect` في `handlers.ts`

```typescript
React.useEffect(() => {
  if (user) {
    checkMonthlyReminders();
  }
}, [user]);
```

**المنطق:**
1. يحصل على اليوم الحالي `new Date()`
2. يقارنه مع `settings.monthlyReminderDay` (افتراضي 25)
3. **إذا لم يتطابق اليوم → يخرج فوراً** (لا يرسل تذكيرات)
4. **إذا تطابق اليوم:**
   - يفحص `dedupeKey`: `monthly_reminder_{year}_{month}`
   - إذا وجد إشعار سابق لنفس الشهر → يخرج (منع التكرار)
   - يحسب إحصائيات المتأخرات والاشتراكات للسنة النشطة
   - يرسل إشعارين:
     - **تذكير المتأخرات** (`overdue_reminder`) - أولوية عالية
     - **تذكير الاشتراكات** (`subscription_reminder`) - أولوية عادية

**مثال:** إذا كان `monthlyReminderDay = 25` واليوم 25 يناير 2024:
- `dedupeKey` = `monthly_reminder_2024_1`
- يرسل إشعارين لمدير الصندوق
- في 26 يناير، نفس المفتاح يمنع الإرسال مرة أخرى

---

#### ب. تذكير المتأخرات (`notifyOverdueReminder`)

**الشرط:** `settings.notifyOnOverdue === true`

**المحتوى:**
```
العنوان: "تذكير بالمستحقات المتأخرة"
الوصف: "يوجد {overdueCount} عضو لديهم مستحقات متأخرة بإجمالي {totalAmount} للسنة {year}."
النوع: overdue_reminder
الأولوية: high
الكيان: overdue / overdue_{year}_{date}
الرابط: /overdue
```

**البيانات الوصفية (metadata):**
```json
{
  "overdueCount": 15,
  "totalAmount": 45000,
  "year": 2024
}
```

---

#### ج. تذكير الاشتراكات (`notifySubscriptionReminder`)

**الشرط:** يعمل دائماً مع التذكير الشهري (لا يعتمد على إعداد منفصل)

**المحتوى:**
```
العنوان: "تذكير الاشتراكات الشهرية"
الوصف: "موعد سداد الاشتراكات للسنة {year} - {dueCount} عضو عليهم مستحقات بإجمالي {totalDue}."
النوع: subscription_reminder
الأولوية: normal
الكيان: subscriptions / subscription_reminder_{year}_{date}
الرابط: /subscriptions
```

**البيانات الوصفية (metadata):**
```json
{
  "year": 2024,
  "dueCount": 42,
  "totalDue": 125000
}
```

---

### 3. المنطقة الزمنية (Timezone Handling)

#### الوضع الحالي
```typescript
const today = new Date(); // يستخدم توقيت الجهاز/المتصفح المحلي
const reminderDay = settings.monthlyReminderDay ?? 25;
if (today.getDate() !== reminderDay) return;
```

#### القيود المعروفة
- **يعتمد على توقيت جهاز المستخدم** (Local Timezone)
- مدير الصندوق في الرياض (UTC+3) سيحصل على التذكير في 25 الشهر الساعة 00:00 بتوقيت الرياض
- نفس المدير لو سافر إلى لندن (UTC+0) سيحصل عليه في 25 الشهر الساعة 00:00 بتوقيت لندن (أي مبكراً 3 ساعات)

#### التوصية للمستقبل
```typescript
// استخدام توقيت مركزي (مثلاً Asia/Riyadh)
const getRiyadhDate = () => {
  const now = new Date();
  const riyadhTime = new Date(now.toLocaleString("en-US", {timeZone: "Asia/Riyadh"}));
  return riyadhTime;
};

const today = getRiyadhDate();
```

**يحتاج قرار من صاحب المشروع:** هل نثبت التوقيت على `Asia/Riyadh` أم نتركه محلياً؟

---

### 4. آلية منع التكرار الزمني

#### مفاتيح منع التكرار للتذكيرات

| التذكير | dedupeKey | التكرار الممنوع |
|----------|-----------|----------------|
| شهري (متأخرات) | `overdue_reminder_{year}_{date}` | مرة واحدة يوم التذكير |
| شهري (اشتراكات) | `subscription_reminder_{year}_{date}` | مرة واحدة يوم التذكير |
| شهري مركب | `monthly_reminder_{year}_{month}` | مرة واحدة شهرياً |

#### سيناريوهات التكرار الممنوعة

| السيناريو | الحماية |
|-----------|---------|
| فتح التطبيق صباحاً ومساءً نفس اليوم | `dedupeKey` بنفس التاريخ → ممنوع |
| إعادة تحميل الصفحة (F5) | نفس المفتاح → ممنوع |
| إغلاق وفتح التطبيق نفس اليوم | نفس المفتاح → ممنوع |
| الشهر التالي | مفتاح مختلف (`month` يتغير) → مسموح |
| تغيير `monthlyReminderDay` من 25 إلى 20 | مفتاح الشهر نفسه لكن تاريخ مختلف → قد يرسل مرتين (يتم معالجته بفحص التاريخ) |

---

### 5. التذكيرات الفورية (Event-based Reminders)

هذه التذكيرات تُرسل **فور حدوث الحدث**، لا تعتمد على التوقيت:

| الحدث | الدالة | الإعداد المتحكم |
|-------|--------|----------------|
| تسجيل سداد | `notifyPaymentRecorded()` | `notifyOnPayment` |
| تسجيل مصروف | `notifyExpenseRecorded()` | دائماً نشط |
| إنشاء قطة | `notifyQittaCreated()` | دائماً نشط |
| دفعة في قطة | `notifyQittaPayment()` | دائماً نشط |
| اكتمال قطة | `notifyQittaCompleted()` | دائماً نشط |
| تسجيل معونة زواج | `notifyMarriageAidCreated()` | `notifyOnMarriageAid` |
| استحقاق معونة | `notifyMarriageAidDue()` | `notifyOnMarriageAid` |
| صرف معونة | `notifyMarriageAidDisbursed()` | `notifyOnMarriageAid` |
| إضافة عضو | `notifyMemberCreated()` | دائماً نشط |
| أرشفة عضو | `notifyMemberArchived()` | دائماً نشط |
| إعادة تفعيل | `notifyMemberRestored()` | دائماً نشط |
| نقل عضو | `notifyMemberGroupChanged()` | دائماً نشط |
| إنشاء مجموعة | `notifyGroupCreated()` | دائماً نشط |
| تغيير رئيس | `notifyGroupLeaderChanged()` | دائماً نشط |

---

### 6. مصفوفة المستلمين للتذكيرات

| التذكير | مدير الصندوق | رئيس المجموعة | مسؤول القطات |
|----------|--------------|--------------|--------------|
| شهري (متأخرات) | ✅ | ❌ | ❌ |
| شهري (اشتراكات) | ✅ | ❌ | ❌ |
| سداد | ✅ | ✅ (مجموعته) | ❌ |
| مصروف | ✅ | ❌ | ❌ |
| قطة (جميع الأحداث) | ✅ | ✅ (مجموعته) | ✅ (قطاته) |
| معونة زواج (جميع الأحداث) | ✅ | ❌ | ❌ |
| أعضاء/مجموعات | ✅ | ✅ (ذات صلة) | ❌ |

**ملاحظة:** "مجموعته" = المجموعة التي يرأسها أو يديرها.

---

### 7. إعدادات مقترحة للعميل

#### للتشغيل العادي (افتراضي)
```json
{
  "monthlyReminderDay": 25,
  "notifyOnOverdue": true,
  "notifyOnPayment": true,
  "notifyOnMarriageAid": true,
  "compactTables": false
}
```

#### للعميل الذي يريد تذكيراً مبكراً
```json
{
  "monthlyReminderDay": 20,
  "notifyOnOverdue": true,
  "notifyOnPayment": true,
  "notifyOnMarriageAid": true,
  "compactTables": false
}
```

#### للعميل الذي يريد تقليل الإشعارات
```json
{
  "monthlyReminderDay": 28,
  "notifyOnOverdue": false,
  "notifyOnPayment": false,
  "notifyOnMarriageAid": true,
  "compactTables": true
}
```

---

### 8. استكشاف الأخطاء (Troubleshooting)

| المشكلة | السبب المحتمل | الحل |
|----------|--------------|------|
| التذكير لا يرسل في يوم 25 | `monthlyReminderDay` غير مضبوط أو `notifyOnOverdue=false` | تحقق من الإعدادات في `/settings` |
| تذكيران في نفس اليوم | فتح التطبيق قبل منتصف الليل وبعدها | `deduceKey` يمنع، تحقق من توقيت الجهاز |
| لا يصل التذكير لمدير الصندوق | `getFundManagerIds()` ترجع مصفوفة فارغة | تحقق من وجود مستخدم بدور "مدير الصندوق" في `system_users` |
| التذكير يرسل في يوم خاطئ | اختلاف المنطقة الزمنية | راجع قسم "المنطقة الزمنية" أعلاه |
| إشعارات مكررة عند إعادة التحميل | خلل في `dedupeKey` | تحقق من `firestoreService.checkNotificationDedupe` |

---

### 9. اختبار التذكيرات يدوياً

#### لمحاكاة يوم التذكير (Development)
```typescript
// في handlers.ts، غير مؤقتاً:
// const today = new Date();
// إلى:
const today = new Date(2024, 0, 25); // 25 يناير 2024
```

#### للتحقق من إنشاء الإشعار في Firestore
```javascript
// في Firebase Console > Firestore > notifications
// ابحث عن dedupeKey: monthly_reminder_2024_1
// يجب أن يوجد مستند واحد فقط
```

#### للتحقق من المستلمين
```javascript
// في notifications collection
// filter: recipient_user_id == "fund-manager-uid"
// يجب أن يوجد إشعاري: overdue_reminder + subscription_reminder
```

---

### 10. عناصر تحتاج قرار من صاحب المشروع (NEEDS OWNER CLARIFICATION)

| العنصر | الخيارات | التوصية |
|---------|----------|---------|
| **المنطقة الزمنية للتذكيرات** | 1. توقيت الجهاز المحلي (الحالي)<br>2. توقيت ثابت `Asia/Riyadh`<br>3. توقيت قابل للتكوين في الإعدادات | الخيار 2 (ثابت للرياض) |
| **وقت اليوم للتذكير** | 1. منتصف الليل (00:00) - الحالي<br>2. صباحاً (09:00)<br>3. قابل للتكوين | الخيار 2 (09:00 صباحاً) |
| **تفعيل التذكيرات افتراضياً** | 1. الكل مفعل (الحالي)<br>2. فقط المتأخرات<br>3. حسب رغبة العميل | الخيار 1 |
| **فترة الاحتفاظ بالتذكيرات** | 1. لا تحذف أبداً<br>2. سنة واحدة<br>3. 6 أشهر | الخيار 1 (مرتبطة بسجل التدقيق) |

---

### 11. المراجع التقنية

- **الكود الرئيسي:** `src/handlers.ts` → `checkMonthlyReminders()`، `notifyOverdueReminder()`، `notifySubscriptionReminder()`
- **الإعدادات:** `src/pages/SettingsPage.tsx` → قسم "إعدادات الإشعارات"
- **قاعدة البيانات:** `firestore.rules` → `match /notifications/{notificationId}`
- **الفهارس:** `firestore.indexes.json` → فهارس `notifications`
- **الأنواع:** `src/types/index.ts` → `NotificationType`، `Notification`