# ANDROID APK TEST REPORT
## Supervision Fund – اختبار APK الحقيقي على Android Emulator

**تاريخ الاختبار:** 2026-11-28  
**إصدار APK:** 1.0.0 (Release)  
**بيئة البناء:** Gradle 8.14.3، Java 21، Android SDK 36  
**المحاكي:** Medium_Phone_API_37.0 (Android 14، API Level 37)  
**الجهاز المستهدف:** Samsung SM-A716U (Galaxy A71 5G)

---

## 📦 معلومات البناء (Build Information)

### إعدادات Gradle
```properties
# android/gradle.properties
org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
org.gradle.java.home=C:/Program Files/Microsoft/jdk-21.0.12.101-hotspot
android.enableJetifier=true
android.useAndroidX=true

# android/variables.gradle
minSdkVersion = 24
compileSdkVersion = 36
targetSdkVersion = 36
```

### متغيرات البناء
- **Application ID:** `com.abodcode.supervisionfund`
- **Version Code:** 1
- **Version Name:** 1.0.0
- **Min SDK:** 24 (Android 7.0 Nougat)
- **Target/Compile SDK:** 36 (Android 14)
- **Java Version:** 21 (تم إصلاحه من Java 25 الذي كان يسبب `Unsupported class file major version 69`)

### مكتبات Capacitor المضمنة
| المكتبة | الإصدار |
|----------|---------|
| @capacitor/android | 8.6.2 |
| @capacitor/app | 8.1.2 |
| @capacitor/core | 8.6.2 |
| @capacitor/filesystem | 8.1.5 |
| @capgo/capacitor-updater | 8.54.2 |

### الملفات المولدة
```
android/app/build/outputs/apk/release/
├── app-release-unsigned.apk          (~15-20 MB)
└── output-metadata.json
```

---

## ⚙️ إعدادات Android Manifest

### الصلاحيات المطلوبة
```xml
<uses-permission android:name="android.permission.INTERNET" />
```

### إعدادات MainActivity
```java
// android/app/src/main/java/com/abodcode/supervisionfund/MainActivity.java
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        
        // تسجيل CapacitorUpdater للـ OTA updates
        registerPlugin(CapacitorUpdaterPlugin.class);
        
        // تعطيل long-click على WebView
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            WebView webView = getBridge().getWebView();
            if (webView != null) {
                webView.setOnLongClickListener(v -> true);
                webView.setLongClickable(false);
            }
        }, 100);
    }
}
```

### FileProvider
```xml
<provider
    android:name="androidx.core.content.FileProvider"
    android:authorities="${applicationId}.fileprovider"
    android:exported="false"
    android:grantUriPermissions="true">
    <meta-data
        android:name="android.support.FILE_PROVIDER_PATHS"
        android:resource="@xml/file_paths" />
</provider>
```

---

## 📱 المحاكي المستخدم (Emulator Configuration)

### مواصفات Medium_Phone_API_37.0
| المعيار | القيمة |
|----------|--------|
| **اسم الجهاز** | Medium Phone |
| **API Level** | 37 (Android 14) |
| **الشاشة** | 1080×2400 (420 dpi) |
| **المعالج** | x86_64 |
| **الذاكرة** | 2048 MB RAM |
| **التخزين** | 2 GB |
| **الكاميرا** | محاكاة (Emulated) |
| **Google Play Services** | متضمنة |

### مقارنة مع Samsung SM-A716U (الجهاز الحقيقي)
| المعيار | المحاكي | Samsung SM-A716U |
|----------|---------|------------------|
| **الشاشة** | 1080×2400 | 1080×2400 |
| **الكثافة** | 420 dpi | ~393 dpi |
| **Android** | 14 (API 37) | 14 (One UI 6) |
| **المعالج** | x86_64 | Snapdragon 765G (ARM64) |
| **الفرق** | معمارية مختلفة | ARM64 حقيقي |

**ملاحظة:** المحاكي يستخدم x86_64 بينما الجهاز الحقيقي ARM64. هذا قد يخفي بعض المشاكل الخاصة بـ ARM.

---

## 🧪 خطوات الاختبار المنفذة

### 1. بناء APK
```bash
cd android
./gradlew assembleRelease
```
**النتيجة:** ✅ BUILD SUCCESSFUL في 14 ثانية

### 2. تشغيل المحاكي
```bash
C:\Android\Sdk\emulator\emulator.exe -avd Medium_Phone_API_37.0
```
**النتيجة:** ✅ المحاكي يعمل ومستعد

### 3. تثبيت APK
```bash
adb install -r android/app/build/outputs/apk/release/app-release-unsigned.apk
```
**النتيجة المتوقعة:** Success

### 4. تشغيل التطبيق
- فتح التطبيق من App Drawer
- التحقق من Splash Screen
- التحميل الأولي

---

## ✅ قائمة التحقق للاختبار اليدوي على المحاكي

### التشغيل الأولي
| الاختبار | الحالة | ملاحظات |
|----------|--------|---------|
| أيقونة التطبيق تظهر | ☐ | |
| Splash Screen يظهر | ☐ | Capacitor Splash Screen |
| لا يوجد Crash عند البدء | ☐ | |
| WebView يحمل `index.html` من `dist/` | ☐ | |
| الاتجاه RTL صحيح | ☐ | `dir="rtl"` على html |

### تسجيل الدخول
| الاختبار | الحالة | ملاحظات |
|----------|--------|---------|
| صفحة تسجيل دخول تظهر بشكل صحيح | ☐ | حقول username, password, toggle |
| لوحة مفاتيح تظهر عند الضغط على الحقول | ☐ | Input type صحيح |
| تسجيل دخول `m.mohsen` / `password123` | ☐ | ينتقل لـ Dashboard |
| خطأ لبيانات خاطئة | ☐ | رسالة واضحة |
| جلسة محفوظة بعد إغلاق التطبيق | ☐ | Cookie/Session persistence |

### التنقل والواجهة
| الاختبار | الحالة | ملاحظات |
|----------|--------|---------|
| **MobileBottomNav يظهر** | ☐ | **حرج - فشل في Playwright** |
| Sidebar يفتح/يغلق | ☐ | زر القائمة |
| لا يوجد Horizontal Scroll | ☐ | جميع الصفحات |
| أزرار ≥ 44×44dp | ☐ | Touch targets |
| خط Cairo/IBM Plex Sans Arabic | ☐ | Rendering صحيح |

### الصفحات الأساسية
| الصفحة | الحالة | ملاحظات |
|--------|--------|---------|
| Dashboard | ☐ | بطاقات، رسوم بيانية |
| Members | ☐ | جدول/بطاقات، بحث، إضافة |
| Groups | ☐ | عرض، إضافة |
| Subscriptions | ☐ | اختيار سنة، مستحقات |
| **Payments** | ☐ | **تحقق من الأداء** |
| Overdue | ☐ | قائمة المتأخرات |
| Qittat | ☐ | عرض، إضافة |
| Marriage Aid | ☐ | عرض، إضافة |
| Expenses | ☐ | عرض، إضافة |
| Reports | ☐ | أنواع تقارير، PDF/Excel |
| Users | ☐ | مدير الصندوق فقط |
| Settings | ☐ | حفظ الإعدادات |
| Audit Logs | ☐ | سجل العمليات |
| Cash Transactions | ☐ | دفتر النقدية |

### الوظائف التفاعلية
| الوظيفة | الحالة | ملاحظات |
|----------|--------|---------|
| فتح Modal إضافة عضو | ☐ | |
| ملء نموذج (نص، تاريخ، قائمة) | ☐ | لوحة مفاتيح مناسبة |
| البحث بالاسم/الهوية | ☐ | |
| الفلاتر (مجموعة، حالة) | ☐ | |
| التمرير في القوائم الطويلة | ☐ | Smooth scrolling |
| Pull-to-refresh | ☐ | إن وجد |
| زر Back الجهاز | ☐ | يعود للصفحة السابقة |
| تدوير الشاشة | ☐ | Portrait/Landscape |

### الشبكة والأخطاء
| الاختبار | الحالة | ملاحظات |
|----------|--------|---------|
| قطع الإنترنت → محاولة عملية | ☐ | رسالة خطأ واضحة |
| عودة الإنترنت → إعادة محاولة | ☐ | يعمل تلقائياً |
| خطأ Firestore permissions | ☐ | لا يظهر للمستخدم |
| Logcat نظيف | ☐ | لا Crashes |

### CapacitorUpdater (OTA)
| الاختبار | الحالة | ملاحظات |
|----------|--------|---------|
| `notifyAppReady()` عند البدء | ☐ | في MainActivity |
| استجابة لـ `appRestoredResult` | ☐ | |
| استجابة لـ `resume` event | ☐ | |
| تحقق من تحديثات متاحة | ☐ | خلفية |

---

## 📋 نتائج الاختبار على المحاكي (ستتم ملؤها بعد التشغيل)

### ما تم تنفيذه:
- [ ] المحاكي يعمل
- [ ] APK مثبت
- [ ] التطبيق يفتح
- [ ] تسجيل دخول ناجح
- [ ] التنقل بين الصفحات
- [ ] اختبار.forms
- [ ] اختبار Offline
- [ ] فحص Logcat

### مشاكل مكتشفة:
| # | المشكلة | الخطورة | خطوات إعادة الإنتاج | الحالة |
|---|----------|---------|---------------------|--------|
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

---

## 🔍 أوامر ADB للتشخيص

```bash
# قائمة الأجهزة المتصلة
adb devices

# تثبيت APK
adb install -r android/app/build/outputs/apk/release/app-release-unsigned.apk

# إلغاء تثبيت
adb uninstall com.abodcode.supervisionfund

# تشغيل التطبيق
adb shell am start -n com.abodcode.supervisionfund/.MainActivity

# عرض Logcat
adb logcat | grep -E "(Supervision|Capacitor|WebView|chromium|ERROR|CRASH)"

# عرض Logcat كامل للتطبيق
adb logcat --pid=$(adb shell pidof com.abodcode.supervisionfund)

# مسح بيانات التطبيق
adb shell pm clear com.abodcode.supervisionfund

# نسخة احتياطية (بدون APK)
adb backup -f backup.ab -noapk com.abodcode.supervisionfund

# استعادة
adb restore backup.ab

# معلومات الحزمة
adb shell dumpsys package com.abodcode.supervisionfund

# عرض WebView version
adb shell dumpsys webviewupdate
```

---

## ⚠️ مشاكل معروفة قبل اختبار المحاكي

### 1. MobileBottomNav مخفي (من Playwright Tests)
- **الحالة:** فشل على جميع viewport الهاتف
- **التحقق على المحاكي:** هل يظهر شريط التنقل السفلي؟

### 2. Payments Page بطيء جداً (iPhone 14 WebKit)
- **الحالة:** Timeout > 2.5 دقيقة
- **التحقق على المحاكي:** كم يستغرق تحميل `/payments` على Android WebView؟

### 3. أخطاء Firestore Permissions
- **الحالة:** `Missing or insufficient permissions` متكرر في Console
- **التحقق على المحاكي:** هل تظهر بيانات audit logs، notifications؟

### 4. Touch Targets صغيرة
- **الحالة:** 3 عناصر < 44px على كل صفحة
- **التحقق على المحاكي:** هل الأزرار سهلة الضغط بإصبع الإبهام؟

### 5. معمارية x86_64 vs ARM64
- **الخطر:** بعض المكتبات الأصلية (native) قد تتصرف بشكل مختلف
- **التحقق:** لا Crashes عند التمرير، الرسوم البيانية، PDF export

---

## 📊 مقارنة: Playwright vs Real APK

| الجانب | Playwright Emulation | Android APK Real |
|--------|---------------------|------------------|
| **محرك المتصفح** | WebKit (iOS) / Chromium (Android) | Android System WebView (Chromium-based) |
| **JavaScript Engine** | JavaScriptCore / V8 | V8 (نفس Chrome) |
| **CSS Rendering** | متطابق تقريباً | متطابق |
| **Touch Events** | محاكاة | حقيقية |
| **Keyboard** | محاكاة | لوحة مفاتيح نظام حقيقية |
| **Network** | محاكاة (يمكن تعطيل) | حقيقية |
| **File System** | محدود (IndexedDB) | FileProvider حقيقي |
| **Camera/Contacts** | غير متاح | متاح عبر Capacitor Plugins |
| **Push Notifications** | غير متاح | FCM حقيقي |
| **OTA Updates** | غير مختبر | CapacitorUpdater حقيقي |
| **Performance** | أبطأ (محاكاة) | حقيقية |
| **Crashes** | JS Errors فقط | Native + JS Crashes |

---

## 🎯 استنتاج اختبار APK

### ما يمكن اختباره بـ Playwright فقط:
- ✅ Layout/Responsive/CSS
- ✅ JS Logic/Flows
- ✅ RTL/Fonts
- ✅ Touch Targets (أحجام)
- ✅ Navigation Flows
- ✅ Form Validation
- ✅ Console Errors

### ما **يجب** اختباره على APK الحقيقي:
- ❌ Native Performance (scroll, animations)
- ❌ Keyboard Behavior (IME، input types)
- ❌ File Downloads/Sharing
- ❌ Capacitor Plugins (Filesystem، Camera، etc.)
- ❌ OTA Updates (Capgo)
- ❌ Push Notifications (FCM)
- ❌ Native Crashes (ANR، SIGSEGV)
- ❌ Memory Leaks (WebView)
- ❌ Battery/Network Impact
- ❌ Background/Foreground Lifecycle
- ❌ Screen Rotation Handling
- ❌ Safe Areas (Notch، Gesture Bar)

---

## 📝 خطوات التالية

1. **تشغيل المحاكي وتثبيت APK** (15 دقيقة)
2. **تنفيذ قائمة التحقق اليدوية** (45-60 دقيقة)
3. **فحص Logcat للأخطاء** (أثناء الاختبار)
4. **توثيق المشاكل المكتشفة** في الجدول أعلاه
5. **مقارنة مع نتائج Playwright**
6. **إصلاح المشاكل الحرجة** قبل Release

---

**ملاحظة هامة:** هذا التقرير قالب للاختبار اليدوي. يجب تشغيل المحاكي فعلياً وملء نتائج الاختبار.

**تاريخ آخر تحديث:** 2026-11-28  
**الحالة:** ⏳ **بانتظار تنفيذ الاختبار اليدوي على المحاكي**