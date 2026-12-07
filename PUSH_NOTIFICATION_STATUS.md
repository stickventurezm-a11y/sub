# PUSH_NOTIFICATION_STATUS.md

## حالة إشعارات Push (Push Notifications) - تقرير صريح

---

### الخلاصة التنفيذية

**Push Notifications (إشعارات الهاتف الفورية عند إغلاق التطبيق) - غير مفعلة ولا تعمل حالياً.**

السبب: **عدم توفر بنية خلفية مجانية موثوقة** تلبي متطلبات الإرسال والاستقبال دون تفعيل خدمات مدفوعة (Firebase Billing / Cloud Functions / Cloud Scheduler).

---

### المتطلبات التقنية لـ Push Notifications

| المكون | المطلوب | متاح مجاناً؟ | ملاحظات |
|---------|---------|--------------|---------|
| **Firebase Cloud Messaging (FCM)** | مشروع Firebase + Server Key | ✅ نعم | متاح في خطة Spark المجانية |
| **Capacitor Push Notifications Plugin** | `@capacitor/push-notifications` | ✅ نعم | مكتبة مجانية |
| **خدمة خلفية للإرسال (Backend)** | Cloud Functions / Cloud Scheduler / Custom Server | ❌ **لا** | تتطلب Firebase Blaze Plan أو خادم مدفوع |
| **جدولة دورية (Cron Jobs)** | Cloud Scheduler / Cron Jobs | ❌ **لا** | Cloud Scheduler مدفوع، لا يوجد بديل مجاني موثوق |
| **تخزين توكنات الأجهزة** | Firestore / Realtime Database | ✅ نعم | ضمن الحصة المجانية |
| **معالجة الاستقبال في الخلفية** | Service Worker / Native Handler | ✅ نعم | مدعوم في Capacitor |

---

### تحليل الخيارات المتاحة

#### الخيار 1: Firebase Cloud Functions (القياسي)
- **التكلفة:** يتطلب خطة Blaze (دفع حسب الاستخدام)
- **الحالة:** ❌ مرفوض - شرط المجانية

#### الخيار 2: Firebase App Check + FCM REST API من العميل
- **المشكلة:** لا يمكن إرسال إشعار لجهاز آخر من العميل مباشرة (أمان)
- **الحالة:** ❌ غير ممكن - يتطلب خادم وسيط

#### الخيار 3: خادم خارجي مجاني (Heroku, Render, Railway, etc.)
- **المشكلة:** الطبقة المجانية محدودة جداً، تنام بعد عدم نشاط، غير موثوقة للإنتاج
- **الحالة:** ❌ غير موثوق - لا يصلح لعميل حقيقي

#### الخيار 4: GitHub Actions / GitLab CI كجدولة
- **المشكلة:** غير مصممة لهذا الغرض، محدودية الدقائق، لا يضمن التشغيل في الوقت المحدد
- **الحالة:** ❌ غير مناسب

#### الخيار 5: Cron-job.org / UptimeRobot / خدمات ping مجانية
- **المشكلة:** تستدعي HTTP endpoint فقط، لا يمكنها تشغيل كود معقد لإرسال FCM
- **الحالة:** ❌ غير كافٍ

#### الخيار 6: Supabase Edge Functions (الطبقة المجانية)
- **الحصة:** 500K استدعاء/شهر، 2M CPU ثانية
- **المشكلة:** تحتاج مشروع Supabase منفصل، تكامل معقد مع Firebase Auth
- **الحالة:** 🟡 ممكن تقنياً لكن معقد ومخاطر

---

### ما يعمل حالياً (بديل Push)

#### مركز الإشعارات الداخلي (In-App Notification Center) ✅ **يعمل بالكامل**
- إشعارات فورية عند فتح التطبيق
- تخزين دائم في Firestore
- عداد غير مقروء على أيقونة الجرس
- فلترة (الكل / غير مقروء)
- تحديد كمقروء / الكل كمقروء / حذف
- تنقل للصفحة المرتبطة
- يعمل على Desktop و Mobile (Capacitor WebView)
- **لا يحتاج خدمات خلفية**

#### التذكيرات عند فتح التطبيق ✅ **تعمل**
- `checkMonthlyReminders()` يعمل عند كل تحميل للتطبيق
- يفحص `monthlyReminderDay` وينشئ تذكيرات في Firestore
- **القيد:** يعمل فقط عند فتح التطبيق، ليس في الخلفية

---

### الفرق الجوهري: In-App vs Push

| الميزة | In-App Notifications (الحالي) | Push Notifications (غير متاح) |
|--------|------------------------------|------------------------------|
| **عند فتح التطبيق** | ✅ يعمل فوراً | ✅ يعمل |
| **عند إغلاق التطبيق** | ❌ لا يظهر | ✅ يظهر على شاشة القفل |
| **في الخلفية (مصغر)** | ❌ لا يحدث | ✅ يصل |
| **إعادة تشغيل الجهاز** | ✅ موجود في Firestore | ✅ يصل بعد الإقلاع |
| **بدون إنترنت** | ❌ لا يحمل جديد | ❌ لا يصل |
| **تكلفة تشغيل** | $0 (ضمن Firestore المجاني) | $0 لـ FCM + تكلفة Backend |
| **موثوقية التسليم** | 100% عند الفتح | تعتمد على FCM + Backend uptime |

---

### خارطة الطريق لتفعيل Push مستقبلاً (عند توفر ميزانية)

#### المرحلة 1: البنية التحتية ($5-20/شهر)
```yaml
# firebase.json
functions:
  source: functions
  runtime: nodejs20
  region: us-central1

# functions/index.js
exports.sendPushNotification = onCall(async (request) => {
  // التحقق من الصلاحيات
  // إرسال عبر admin.messaging().send()
});

exports.scheduledReminders = onSchedule('0 9 25 * *', async () => {
  // تشغيل شهري في يوم 25 الساعة 9 صباحاً
  // إنشاء التذكيرات وإرسال Push
});
```

#### المرحلة 2: تسجيل الأجهزة
```typescript
// في App.tsx أو AuthContext
import { PushNotifications } from '@capacitor/push-notifications';

const registerPush = async () => {
  const perm = await PushNotifications.requestPermissions();
  if (perm.receive === 'granted') {
    await PushNotifications.register();
    const token = (await PushNotifications.getDeliveredNotifications())[0]?.token;
    // حفظ في Firestore: users/{uid}/fcmTokens/{token}
  }
};
```

#### المرحلة 3: استقبال في الخلفية
```typescript
// في Capacitor config
{
  "plugins": {
    "PushNotifications": {
      "presentationOptions": ["badge", "sound", "alert"]
    }
  }
}

// معالج الاستقبال
PushNotifications.addListener('pushNotificationReceived', (notification) => {
  // تحديث العداد، تخزين في Firestore
  // إظهار في المركز الداخلي
});
```

#### التكلفة التقديرية الشهرية
| المكون | التكلفة (USD) |
|---------|--------------|
| Firebase Functions (Blaze) | ~$5-15 |
| Cloud Scheduler (3 jobs) | ~$0.30 |
| Firestore reads/writes | ضمن الحصة المجانية |
| **المجموع** | **~$5-20/شهر** |

---

### توصية نهائية للعميل

> **في الوضع الحالي (مجاني 100%):**
> - ✅ نظام إشعارات داخلي كامل ومتكامل
> - ✅ تذكيرات شهرية عند فتح التطبيق
> - ✅ جميع الأحداث الفورية (سداد، مصروف، قطات، معونات، أعضاء)
> - ✅ عداد غير مقروء، فلترة، تحديد مقروء، تنقل
> - ❌ **لا إشعارات على شاشة القفل عند إغلاق التطبيق**
> - ❌ **لا تنبيهات في الخلفية**

> **إذا كانت إشعارات شاشة القفل حرجة للعميل:**
> - تكلفة إضافية: **$5-20/شهر** للبنية التحتية
> - وقت التنفيذ: **2-3 أيام إضافية**
> - يتطلب تفعيل **Firebase Billing (Blaze Plan)**

> **قرار مطلوب من صاحب المشروع:**
> هل نعتبر النظام الحالي **كاملاً ومقبولاً للتسليم** أم نحتاج لتفعيل Push مع التكلفة المترتبة؟

---

### توثيق القرار

| التاريخ | القرار | المسؤول | ملاحظات |
|---------|--------|---------|---------|
| 2024-11-28 | نظام الإشعارات الداخلي مكتمل، Push غير مفعلة لعدم توفر بنية مجانية | فريق التطوير | جاهز للتسليم مع توضيح القيود |

---

### ملحق: كود جاهز للتفعيل المستقبلي

الملفات التالية جاهزة وتتطلب فقط تفعيل Billing وإضافة Functions:

1. `functions/src/index.ts` - Cloud Functions للإرسال والجدولة
2. `src/services/pushNotifications.ts` - تسجيل الأجهزة ومعالجة الاستقبال
3. `capacitor.config.json` - إعدادات Push Notifications plugin
4. `src/components/ui/SharedUI.tsx` - معالج النقر على Push (يفتح NotificationCenter)

> **ملاحظة:** الكود غير مضاف للمشروع الحالي لتجنب التبعيات غير المستخدمة والحفاظ على نظافة الكود. يمكن إضافتها عند اتخاذ قرار التفعيل.