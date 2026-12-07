# دليل إدارة المستخدمين اليدوية (Spark Plan)

بما أن المشروع يعمل على **Firebase Spark Plan** (مجاني 100%)، فإن إدارة المستخدمين (إنشاء/تعديل/تعطيل) تتم **يدوياً من Firebase Console** لأن Cloud Functions تتطلب Blaze Plan.

---

## خطوات إنشاء مستخدم جديد

### 1. إنشاء الحساب في Firebase Authentication
1. افتح **Firebase Console** > **Authentication** > **Users**
2. اضغط **Add user**
3. أدخل:
   - **Email**: `username@supervision-fund.local` (مثال: `admin@supervision-fund.local`)
   - **Password**: كلمة مرور قوية (8 أحرف على الأقل)
4. اضغط **Add user**
5. **انسخ UID** المُنشأ (ستحتاجه في الخطوة التالية)

### 2. إنشاء وثيقة في Firestore (`system_users`)
1. افتح **Firebase Console** > **Firestore Database** > **system_users**
2. اضغط **Add document**
3. **Document ID**: الصق **UID** من الخطوة 1
4. أدخل البيانات التالية:

```json
{
  "name": "اسم العرض الكامل",
  "username": "اسم_المستخدم",
  "role": "مدير الصندوق" | "رئيس المجموعة" | "مسؤول القطات",
  "group_id": null | "GROUP_ID_هنا",
  "group_name": "اسم المجموعة",
  "permissions": ["dashboard", "members", "groups", "subscriptions", "payments", "overdue", "qittat", "marriage-aid", "expenses", "reports", "settings"],
  "status": "نشط",
  "created_at": { "timestamp": "Server Timestamp" },
  "firebase_uid": "UID_نفسه"
}
```

**الصلاحيات حسب الدور:**

| الدور | الصلاحيات (permissions) |
|-------|------------------------|
| **مدير الصندوق** | جميع الصلاحيات: `["dashboard","members","groups","subscriptions","payments","overdue","qittat","marriage-aid","expenses","reports","users","settings"]` |
| **رئيس المجموعة** | `["dashboard","members","groups","subscriptions","overdue","reports"]` |
| **مسؤول القطات** | `["qittat"]` |

> **ملاحظة:** حقل `users` في الصلاحيات لمدير الصندوق فقط (للدخول لصفحة المستخدمين - لكنها مخفية حالياً)

### 3. تحديث Custom Claims (ضروري لعمل Security Rules)
1. افتح **Firebase Console** > **Functions**
2. ابحث عن دالة `syncCustomClaims`
3. اضغط **Call function** أو شغلها يدوياً
4. أو: في **Firestore** > `system_users` > غيّر أي حقل بسيط (مثل إضافة مسافة في الاسم) ليُشغّل الـ Trigger تلقائياً

---

## تعديل مستخدم موجود

### تغيير الدور/الصلاحيات/المجموعة:
1. **Firestore** > `system_users` > ابحث عن الوثيقة بالمعرف (UID)
2. غيّر الحقول المطلوبة: `role`، `group_id`، `group_name`، `permissions`
3. احفظ التغييرات → الـ Trigger `syncCustomClaims` سيُحدّث Custom Claims تلقائياً

### تغيير كلمة المرور:
1. **Authentication** > Users > ابحث بالمستخدم
2. اضغط القائمة (⋮) > **Reset password** أو **Change password**
3. أدخل كلمة المرور الجديدة

### تعطيل/تفعيل مستخدم:
1. **Authentication** > Users > ابحث بالمستخدم
2. اضغط القائمة (⋮) > **Disable** / **Enable**
3. في **Firestore** > `system_users` > غيّر `status` إلى `"معطل"` أو `"نشط"`

---

## إنشاء أول مدير (Bootstrap)

إذا كان المشروع جديداً ولا يوجد أي مدير:

1. نفّذ الخطوتين 1 و 2 أعلاه بإنشاء مستخدم بدور `"مدير الصندوق"`
2. الصلاحيات: جميع الـ 13 صفحة
3. `group_id`: `null`
4. شغّل `syncCustomClaims` يدوياً

---

## ملاحظات مهمة

| النقطة | التفاصيل |
|---------|----------|
| **Custom Claims** | ضرورية لعمل Security Rules. بدونها لن تعمل الفلترة حسب الدور/المجموعة |
| **Email Format** | يجب أن يكون `username@supervision-fund.local` بالضبط |
| **UID Matching** | Document ID في `system_users` **يجب أن يساوي** UID من Authentication |
| **Trigger تلقائي** | دالة `syncCustomClaims` تعمل تلقائياً عند أي تغيير في `system_users` |
| **صفحة المستخدمين** | مخفية من الواجهة (تتطلب Cloud Functions) |

---

## استكشاف الأخطاء

| المشكلة | الحل |
|----------|-------|
| المستخدم لا يرى البيانات | تأكد من `syncCustomClaims` شغّلت، و `group_id` صحيح في `system_users` |
| "Permission denied" | تحقق من `role` و `permissions` في `system_users`، وشغّل `syncCustomClaims` |
| لا يستطيع تسجيل الدخول | تحقق من Email format في Authentication، وكلمة المرور |
| صفحة المستخدمين لا تظهر | مخفية عمداً - الإدارة من Console فقط |

---

## المراجع السريعة

- **Firebase Console**: https://console.firebase.google.com
- **Authentication**: Users > Add user
- **Firestore**: system_users collection
- **Functions**: syncCustomClaims (Trigger تلقائي)
- **Security Rules**: firestore.rules (تستخدم `request.auth.token.role/permissions/group_id`)