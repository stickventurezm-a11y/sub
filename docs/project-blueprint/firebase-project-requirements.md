# متطلبات مشروع Firebase - صندوق الإشراف (ذوي محسن)

**التاريخ:** 2026-11-21  
**الخطة:** Firebase Spark Plan فقط  
**الحالة:** مشروع غير منشأ - بانتظار إنشاء المالك

---

## 1. المعلومات المطلوبة من صاحب المشروع

قبل إنشاء مشروع Firebase، احتاج منك المعلومات التالية:

| المعلومة | مطلوبة؟ | الوصف | مثال |
|------------|--------|---------|------|
| **اسم المشروع** | ✅ نعم | اسم يظهر في Firebase Console | `supervision-fund-prod` |
| **معرف المشروع (Project ID)** | ✅ نعم | فريد عالمياً، لا يمكن تغييره لاحقاً | `supervision-fund-prod` |
| **اسم التطبيق (Display Name)** | ✅ نعم | يظهر للمستخدمين في إيميلات إعادة تعيين الباسوورد | `صندوق الإشراف - ذوي محسن` |
| **الدولة/المنطقة** | ✅ نعم | لتحديد موقع البيانات (GDPR، سيادة البيانات) | `Saudi Arabia` أو `United States` |
| **إعداد Google Analytics** | اختياري | ربط بـ GA4 للتحليلات | `مفعل` / `معطل` |

---

## 2. الخدمات المطلوب تفعيلها (Spark Plan)

### ✅ يجب تفعيلها:
| الخدمة | الغرض | ملاحظات |
|---------|-------|---------|
| **Authentication** | Email/Password للمستخدمين | تفعيل: Email/Password فقط |
| **Firestore Database** | قاعدة البيانات الرئيسية | Native Mode، موقع: `eur3` (أوروبا) أو `us-central1` |
| **Hosting** | استضافة الويب | SSL تلقائي، CDN عالمي |
| **App Check** | حماية من البوتات | reCAPTCHA v3 (مجاني على Spark) |

### ❌ ممنوع تفعيلها (تتطلب Blaze Plan):
| الخدمة | السبب |
|---------|-------|
| **Cloud Functions** | تتطلب Blaze + بطاقة بنكية |
| **Cloud Storage** | تتطلب Blaze للمشاريع الجديدة |
| **Cloud Messaging (FCM)** | تتطلب Blaze للإعداد الكامل |
| **Remote Config** | تتطلب Blaze |
| **Extensions** | معظمها تتطلب Blaze |
| **Vertex AI / ML** | تتطلب Blaze |

---

## 3. تطبيقات المشروع (Apps)

يجب إنشاء 3 تطبيقات داخل المشروع:

### 3.1 Web App
| الإعداد | القيمة |
|----------|-------|
| **الاسم** | `Supervision Fund Web` |
| **Firebase Hosting** | ✅ تفعيل |
| **الناتج** | `firebaseConfig` object (لـ `.env`) |

### 3.2 Android App
| الإعداد | القيمة |
|----------|-------|
| **Package Name** | `com.abodcode.supervisionfund` |
| **App Nickname** | `Supervision Fund Android` |
| **Debug signing certificate SHA-1** | مطلوب لـ App Check / Dynamic Links |
| **الملف الناتج** | `google-services.json` → يوضع في `android/app/` |

### 3.3 iOS App (عند توفر Mac)
| الإعداد | القيمة |
|----------|-------|
| **Bundle ID** | `com.abodcode.supervisionfund` |
| **App Nickname** | `Supervision Fund iOS` |
| **App Store ID** | اختياري (للنشر لاحقاً) |
| **Team ID** | من Apple Developer Account |
| **الملف الناتج** | `GoogleService-Info.plist` → يوضع في `ios/App/App/` |

---

## 4. إعدادات Authentication

### 4.1 Sign-in Methods
```
Authentication > Sign-in method > Email/Password > Enable
```
- ✅ **Email/Password**: مفعّل
- ❌ **Email Link (Passwordless)**: معطل
- ❌ **Anonymous**: معطل
- ❌ **Social Providers (Google, Apple, etc.)**: معطلة (يمكن تفعيلها لاحقاً)

### 4.2 إعدادات الأمان
| الإعداد | القيمة الموصى بها |
|----------|------------------|
| **Password Policy** | افتراضي Firebase (6 أحرف على الأقل) |
| **Account Protection** | تفعيل `Enforce email verification` لاحقاً |
| **Authorized Domains** | إضافة: `localhost`، `supervision-fund.web.app`، نطاقك المخصص |

### 4.3 مستخدم أول (Fund Manager)
بعد تفعيل Authentication، يجب إنشاء أول مستخدم:
1. في Firebase Console > Authentication > Users > Add User
2. Email: `m.mohsen@supervision-fund.local` (أو بريد حقيقي)
3. Password: مؤقتة قوية (سيغيرها المستخدم)
3. UID: يُنسخ لاستخدامه في `system_users` document و Custom Claims

---

## 5. إعدادات Firestore Database

### 5.1 إنشاء القاعدة
```
Firestore Database > Create Database > Start in Production Mode
> Choose location: eur3 (Europe West) أو us-central1 (US Central)
```
**ملاحظة:** الموقع لا يمكن تغييره لاحقاً. اختر الأقرب للمستخدمين (السعودية → `eur3` أو `me-central1` إذا متاح).

### 5.2 Security Rules (النشر الأولي)
```javascript
// قواعد أولية للسماح بالنقل والاختبار
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /{document=**} {
      allow read, write: if request.auth != null;
    }
  }
}
```
**سيتم استبدالها بالقواعد النهائية من `database-schema.md` بعد النقل.**

### 5.3 Composite Indexes
سيتم نشرها عبر `firebase deploy --only firestore:indexes` باستخدام ملف `firestore.indexes.json` المشتق من `database-schema.md`.

---

## 6. متغيرات البيئة المطلوبة (.env.local)

بعد إنشاء المشروع والتطبيقات، ستحصل على القيم التالية:

```env
# Firebase Config (من Web App Settings)
VITE_FIREBASE_API_KEY=AIzaSyXXXXXXXXXXXXXXXXXXXXXXXXXXXX
VITE_FIREBASE_AUTH_DOMAIN=supervision-fund-prod.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=supervision-fund-prod
VITE_FIREBASE_STORAGE_BUCKET=supervision-fund-prod.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789012
VITE_FIREBASE_APP_ID=1:123456789012:web:abcdef1234567890
VITE_FIREBASE_MEASUREMENT_ID=G-XXXXXXXXXX

# للنظام (اختياري)
VITE_APP_NAME=صندوق الإشراف
VITE_APP_SUB_NAME=ذوي محسن

# Capgo (للتحديثات OTA)
VITE_CAPGO_APP_ID=your-capgo-app-id
VITE_CAPGO_CHANNEL=production
```

**ملاحظة:** هذا الملف **لا يُرفع لـ Git**. يُضاف إلى `.gitignore`.

---

## 7. ملفات التكوين للمنصات

### 7.1 Android: `google-services.json`
- **المصدر:** Firebase Console > Project Settings > Android App > Download
- **المكان:** `android/app/google-services.json`
- **محتويات مهمة:** `project_id`، `client_id`، `api_key`، `google_app_id`

### 7.2 iOS: `GoogleService-Info.plist` (لاحقاً)
- **المصدر:** Firebase Console > Project Settings > iOS App > Download
- **المكان:** `ios/App/App/GoogleService-Info.plist`
- **محتويات مهمة:** `PROJECT_ID`، `GOOGLE_APP_ID`، `API_KEY`، `BUNDLE_ID`

---

## 8. حدود Spark Plan (ضروري معرفتها)

| المورد | الحد اليومي | الإجراء عند الوصول للحد |
|---------|-------------|------------------------|
| **Firestore Reads** | 50,000 | خطأ `RESOURCE_EXHAUSTED` |
| **Firestore Writes** | 20,000 | خطأ `RESOURCE_EXHAUSTED` |
| **Firestore Deletes** | 20,000 | خطأ `RESOURCE_EXHAUSTED` |
| **Authentication (MAU)** | 10,000/شهر | لا يمكن تسجيل دخول مستخدمين جدد |
| **Hosting Storage** | 10 GB إجمالي | لا يمكن رفع ملفات جديدة |
| **Hosting Transfer** | 360 MB/يوم | الموقع يتوقف عن الخدمة |
| **App Check Requests** | 1,000,000/يوم | الطلبات تُرفض |

**مراقبة:** Firebase Console > Usage > تفاصيل الاستخدام اليومي

---

## 9. خطة النسخ الاحتياطي (Backup Strategy)

بما أنه لا Cloud Functions على Spark، يتم النسخ يدوياً أو عبر `gcloud`:

```bash
# تصدير أسبوعي (تشغيل يدوي أو عبر GitHub Actions / Cron Job خارجي)
gcloud firestore export gs://supervision-fund-backups/$(date +%Y-%m-%d) \
  --project=supervision-fund-prod

# استيراد (عند الحاجة)
gcloud firestore import gs://supervision-fund-backups/2026-11-21 \
  --project=supervision-fund-prod
```

**متطلبات:**
- Google Cloud Project مرتبط بـ Firebase Project
- Cloud Storage Bucket للنسخ: `gs://supervision-fund-backups`
- Service Account بصلاحية `datastore.importExportAdmin`

---

## 10. خطوات الإنشاء (Checklist للمالك)

### المرحلة 1: إنشاء المشروع (5-10 دقائق)
- [ ] الدخول إلى [Firebase Console](https://console.firebase.google.com)
- [ ] Add Project > اسم المشروع > متابعة
- [ ] Google Analytics: تفعيل/تعطيل حسب الرغبة
- [ ] Create Project > انتظار الإنشاء

### المرحلة 2: تفعيل الخدمات (5 دقائق)
- [ ] Authentication > Get Started > Email/Password > Enable
- [ ] Firestore Database > Create Database > Production Mode > Location: `eur3`
- [ ] Hosting > Get Started (اختياري الآن، يُفعّل عند النشر)
- [ ] App Check > Apps > تسجيل التطبيقات > reCAPTCHA v3

### المرحلة 3: إنشاء التطبيقات (5 دقائق)
- [ ] Web App: `Supervision Fund Web` > Hosting ✅ > نسخ `firebaseConfig`
- [ ] Android App: `com.abodcode.supervisionfund` > SHA-1 > تنزيل `google-services.json`
- [ ] iOS App: `com.abodcode.supervisionfund` > تنزيل `GoogleService-Info.plist` (عند توفر Mac)

### المرحلة 4: إعداد أول مستخدم (2 دقائق)
- [ ] Authentication > Users > Add User
- [ ] Email: `m.mohsen@supervision-fund.local`
- [ ] Password: مؤقتة قوية (مثال: `TempPass123!@#`)
- [ ] نسخ **UID** للاستخدام لاحقاً

### المرحلة 5: تزويد فريق التطوير (مطلوب للبدء)
- [ ] `firebaseConfig` object (لـ `.env.local`)
- [ ] `google-services.json` (لـ `android/app/`)
- [ ] Project ID
- [ ] UID لأول مستخدم (Fund Manager)
- [ ] تأكيد: المشروع على **Spark Plan** (لا Blaze)

---

## 11. معلومات سيطلبها فريق التطوير لاحقاً

| المعلومة | متى تطلب | المصدر |
|------------|----------|--------|
| **Service Account Key** | للمرحلة 3 (Migration Script) | Firebase Console > Project Settings > Service Accounts > Generate New Private Key |
| **Custom Claims Setting** | للمرحلة 1 (Auth) | يتم عبر Admin SDK (سكريبت محلي) أو Firebase Console |
| **Firestore Indexes Status** | للمرحلة 2 | Firebase Console > Firestore > Indexes |
| **App Check Site Key** | للإنتاج | Firebase Console > App Check > reCAPTCHA > Site Key |
| **Hosting URL** | بعد النشر | `https://supervision-fund-prod.web.app` |

---

## 12. قائمة التحقق النهائية (قبل تسليم المشروع للتطوير)

```markdown
## ✅ Firebase Project Readiness Checklist

### Project Info
- [ ] Project ID: `____________________`
- [ ] Project Name: `____________________`
- [ ] Region: `eur3` (أو `____________________`)
- [ ] Plan: **Spark** (مؤكد، لا Blaze)

### Services Enabled
- [ ] Authentication (Email/Password)
- [ ] Firestore Database (Native, Production Mode)
- [ ] Hosting
- [ ] App Check (reCAPTCHA v3)

### Apps Created
- [ ] Web App: Config keys محفوظة
- [ ] Android App: `google-services.json` في `android/app/`
- [ ] iOS App: `GoogleService-Info.plist` جاهز (عند توفر Mac)

### Authentication
- [ ] Email/Password مفعّل
- [ ] First User (Fund Manager) Created
- [ ] UID محفوظ: `____________________`

### Security
- [ ] Security Rules مؤقتة نشطة
- [ ] App Check مفعل للتطبيقات
- [ ] Authorized Domains محدثة

### Delivered to Dev Team
- [ ] `.env.local` مع Firebase Config
- [ ] `google-services.json` في مكانها
- [ ] Project ID موثق
- [ ] تأكيد Spark Plan مكتوب

---

**توقيع المالك:** ____________________  
**التاريخ:** ____________________
```

---

## 13. ملاحظات هامة للمالك

1. **لا تشارك Service Account Key** - يُستخدم فقط للسكريبتات الإدارية (Migration)، يُحفظ بأمان، لا يُرفع لـ Git.

2. **Project ID لا يمكن تغييره** - اختر اسماً نهائياً وواضحاً.

3. **موقع Firestore لا يمكن تغييره** - `eur3` مناسب للسعودية/الخليج.

4. **Spark Plan حدود حقيقية** - إذا تجاوزت الحدود، التطبيق سيتوقف عن العمل حتى اليوم التالي أو الترقية لـ Blaze.

5. **لا Cloud Functions** - جميع منطق العمل يتم Client-side. هذا قرار معتمد لتوفير التكلفة.

6. **Online-only** - التطبيق لا يعمل بدون إنترنت. هذا قرار معتمد للأمان.

7. **أول مستخدم = Fund Manager** - سيحصل على صلاحيات كاملة وينشئ باقي المستخدمين من داخل التطبيق.

---

**الخطوة التالية:** بعد إكمال هذا التشيكليست وتزويد المعلومات، يمكن لفريق التطوير البدء بالمرحلة 0 فوراً.