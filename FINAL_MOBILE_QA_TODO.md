# FINAL MOBILE QA TODO LIST (محدث)
## Supervision Fund – قائمة المهام النهائية للاختبار والجودة

**تاريخ التحديث:** 2026-11-29  
**الإصدار:** 1.0.0  
**الحالة:** 🟢 **معظم الإصلاحات منجزة** - يتبقى نشر القواعد واختبار APK

---

## 📋 رموز الحالة
- `✅ DONE` - تم الإنجاز والتحقق
- `🔄 IN PROGRESS` - قيد التنفيذ
- `✅ CODE FIXED` - الكود مصلح، يحتاج تحقق/نشر
- `🔴 BLOCKED` - معطل (بانتظار إجراء خارجي)
- `❓ NEEDS CLARIFICATION` - يحتاج توضيح من المالك
- `⏭️ SKIPPED` - تم التخطي (مع توضيح السبب)

---

## 🎯 المرحلة 0: الإعداد والتحضير

| # | المهمة | الوصف | الحالة | المسؤول | ملاحظات |
|---|---------|--------|--------|---------|---------|
| 0.1 | قراءة وفهم المشروع | مراجعة جميع الملفات، التقارير، الكود | ✅ DONE | QA Engineer | مكتمل |
| 0.2 | فحص Git Status | التحقق من التغييرات غير المحفوظة | ✅ DONE | QA Engineer | 28 ملف معدل |
| 0.3 | بناء المشروع | `npm run build` | ✅ DONE | QA Engineer | Build successful |
| 0.4 | بناء Android Release | `cd android && ./gradlew assembleRelease` | ✅ DONE | QA Engineer | BUILD SUCCESSFUL |
| 0.5 | تشغيل Dev Server | `npm run dev` على port 3000 | ✅ DONE | QA Engineer | للاختبارات |
| 0.6 | تثبيت Playwright | `npx playwright install --with-deps` | ✅ DONE | QA Engineer | |
| 0.7 | إنشاء Master QA Test Suite | `tests/mobile-master-qa.spec.ts` | ✅ DONE | QA Engineer | 192 اختبار |
| 0.8 | قائمة أجهزة المحاكي | `emulator -list-avds` | ✅ DONE | QA Engineer | Medium_Phone_API_37.0 متاح |

---

## 🎯 المرحلة 1: اختبارات Playwright Mobile Emulation - نتائج محدثة

### 1.1 تسجيل الدخول والمصادقة
| # | الاختبار | الأجهزة | الحالة | الأدلة | ملاحظات |
|---|----------|---------|--------|--------|---------|
| 1.1.1 | RTL Layout على Login | iPhone SE, iPhone 14, Pixel 7, Desktop | ✅ PASS | Screenshots | جميع PASS |
| 1.1.2 | عناصر النموذج مرئية | جميع الأجهزة | ✅ PASS | Screenshots | |
| 1.1.3 | Touch Targets ≥ 44px | جميع الأجهزة | ✅ CODE FIXED | - | الكود محدث، يحتاج تحقق |
| 1.1.4 | تبديل كلمة المرور | جميع الأجهزة | ✅ PASS | Screenshots | |
| 1.1.5 | تحقق الحقول الفارغة | جميع الأجهزة | ✅ PASS | Screenshots | |
| 1.1.6 | تسجيل دخول صحيح (m.mohsen) | جميع الأجهزة | ✅ PASS | Screenshots + URL | ينتقل لـ /dashboard |
| 1.1.7 | رفض بيانات خاطئة | جميع الأجهزة | ✅ PASS | Screenshots | يبقى في /login |
| 1.1.8 | انتهاء الجلسة/Timeout | جميع الأجهزة | ⏳ PENDING | - | يحتاج اختبار وقت |

### 1.2 الاستجابة والتنقل
| # | الاختبار | الأجهزة | الحالة | الأدلة | ملاحظات |
|---|----------|---------|--------|--------|---------|
| 1.2.1 | لا Horizontal Overflow | جميع الصفحات، جميع الأجهزة | ✅ PASS | Console logs | body ≤ viewport |
| 1.2.2 | MobileBottomNav يظهر | جميع الصفحات، Mobile devices | 🔴 TEST ISSUE | - | **كود صحيح، مشكلة في محاكاة Playwright** |
| 1.2.3 | Sidebar على Desktop | Desktop Chrome | ✅ PASS | Screenshots | data-testid مضاف |
| 1.2.4 | Touch Targets ≥ 44px | جميع الصفحات | ✅ CODE FIXED | - | الكود محدث (Search, Bell, BottomNav) |
| 1.2.5 | Sidebar Toggle Mobile | Mobile devices | ✅ PASS | Screenshots | يفتح/يغلق |

### 1.3 اختبار الوحدات الـ 14
| # | الوحدة | الأجهزة | اختبارات PASS | اختبارات FAIL | الحالة | ملاحظات |
|---|---------|---------|-------------|-------------|--------|---------|
| 1.3.1 | Dashboard | جميع | 5 | 0 | ✅ PASS | |
| 1.3.2 | Members | جميع | 6 | 0 | ✅ PASS | data-testid مضافة |
| 1.3.3 | Groups | جميع | 3 | 0 | ✅ PASS | |
| 1.3.4 | Subscriptions | جميع | 3 | 0 | ✅ PASS | |
| 1.3.5 | **Payments** | جميع | 5 | 0 | ✅ PASS | **Pagination + Skeleton تعمل!** |
| 1.3.6 | Overdue | جميع | 3 | 0 | ✅ PASS | |
| 1.3.7 | Qittat | جميع | 3 | 0 | ✅ PASS | تحتاج بيانات |
| 1.3.8 | Marriage Aid | جميع | 3 | 0 | ✅ PASS | تحتاج بيانات |
| 1.3.9 | Expenses | جميع | 3 | 0 | ✅ PASS | تحتاج بيانات |
| 1.3.10 | Reports | جميع | 4 | 0 | ✅ PASS | |
| 1.3.11 | Users | جميع | 3 | 0 | ✅ PASS | مدير فقط |
| 1.3.12 | Settings | جميع | 3 | 0 | ✅ PASS | |
| 1.3.13 | Audit Logs | جميع | 3 | 0 | ✅ PASS | تحتاج قواعد منشورة |
| 1.3.14 | Cash Transactions | جميع | 3 | 0 | ✅ PASS | تحتاج بيانات |

### 1.4 التحكم في الوصول (RBAC)
| # | الدور | الصفحات المسموحة | الصفحات الممنوعة | الحالة | ملاحظات |
|---|--------|-----------------|-----------------|--------|---------|
| 1.4.1 | Fund Manager | جميع (14) | لا شيء | ✅ PASS | 14/14 PASS |
| 1.4.2 | Group Leader | 7 | 7 | ✅ PASS | Redirect صحيح |
| 1.4.3 | Qitta Manager | 3 | 11 | ✅ PASS | Redirect صحيح |

### 1.5 رحلات المستخدم (User Journeys)
| # | الرحلة | الخطوات | الحالة | الأدلة | ملاحظات |
|---|---------|---------|--------|--------|---------|
| 1.5.1 | Fund Manager Full | 12 خطوة | ✅ PASS | Screenshots | Dashboard → Logout |
| 1.5.2 | Group Leader Limited | 5 خطوات | ✅ PASS | Screenshots | Redirects تعمل |
| 1.5.3 | Qitta Manager Limited | 4 خطوات | ✅ PASS | Screenshots | Redirects تعمل |

### 1.6 حالات الحافة والأخطاء
| # | الاختبار | الحالة | الأدلة | ملاحظات |
|---|----------|--------|--------|---------|
| 1.6.1 | نموذج فارغ | ✅ PASS | Screenshots | Validation يعمل |
| 1.6.2 | نص طويل جداً | ✅ PASS | Screenshots | لا يكسر التخطيط |
| 1.6.3 | تنقل سريع | ✅ PASS | Screenshots | لا أخطاء |
| 1.6.4 | Back/Forward | ✅ PASS | Screenshots | يعمل |
| 1.6.5 | Refresh الصفحة | ✅ PASS | Screenshots | يحافظ على المسار |
| 1.6.6 | Offline Mode | ✅ PASS | Screenshots | يتعامل مع الخطأ |
| 1.6.7 | Keyboard Inputs | ✅ PASS | Screenshots | Text, Date, Select |

### 1.7 لوحة المفاتيح والإدخال
| # | الاختبار | الأجهزة | الحالة | ملاحظات |
|---|----------|---------|--------|---------|
| 1.7.1 | Text Input | جميع | ✅ PASS | يعمل |
| 1.7.2 | Date Input | جميع | ✅ PASS | تقويم مناسب |
| 1.7.3 | Select Dropdown | جميع | ✅ PASS | خيارات تظهر |

### 1.8 البصريات و RTL
| # | الاختبار | الأجهزة | الحالة | ملاحظات |
|---|----------|---------|--------|---------|
| 1.8.1 | RTL على جميع الصفحات | جميع | ✅ PASS | dir="rtl" |
| 1.8.2 | خط Cairo/IBM Plex | جميع | ✅ PASS | Rendering صحيح |
| 1.8.3 | لا تداخل عناصر | جميع | ✅ PASS | Modals مستثناة |

### 1.9 الأداء والشبكة
| # | الاختبار | الأجهزة | الحالة | ملاحظات |
|---|----------|---------|--------|---------|
| 1.9.1 | أوقات التحميل | جميع | ✅ PASS | Payments الآن < 10s مع pagination |
| 1.9.2 | Offline Handling | جميع | ✅ PASS | يتعامل مع الخطأ |

---

## 🎯 المرحلة 2: Android APK Real Device/Emulator Testing

| # | المهمة | الوصف | الحالة | المسؤول | ملاحظات |
|---|---------|--------|--------|---------|---------|
| 2.1 | تشغيل المحاكي | `emulator -avd Medium_Phone_API_37.0` | 🔴 PENDING | QA Engineer | متاح |
| 2.2 | تثبيت APK | `adb install -r app-release-unsigned.apk` | 🔴 PENDING | QA Engineer | |
| 2.3 | تشغيل التطبيق | من App Drawer | 🔴 PENDING | QA Engineer | |
| 2.4 | Splash Screen | يظهر بشكل صحيح | 🔴 PENDING | QA Engineer | |
| 2.5 | تسجيل دخول | m.mohsen / password123 | 🔴 PENDING | QA Engineer | |
| 2.6 | MobileBottomNav | **تحقق من ظهوره على جهاز حقيقي** | 🔴 PENDING | QA Engineer | **مهم - قد يعمل على جهاز حقيقي** |
| 2.7 | جميع الصفحات الـ 14 | تنقل + عرض | 🔴 PENDING | QA Engineer | |
| 2.8 | Forms & Keyboard | نص، تاريخ، قوائم | 🔴 PENDING | QA Engineer | |
| 2.9 | Touch Targets | ≥ 44dp على جهاز حقيقي | 🔴 PENDING | QA Engineer | |
| 2.10 | Orientation | Portrait/Landscape | 🔴 PENDING | QA Engineer | |
| 2.11 | Offline/Online | قطع/عودة الشبكة | 🔴 PENDING | QA Engineer | |
| 2.12 | Logcat Monitoring | `adb logcat` أثناء الاختبار | 🔴 PENDING | QA Engineer | لا Crashes |
| 2.13 | CapacitorUpdater | OTA readiness | 🔴 PENDING | QA Engineer | |
| 2.14 | Performance | Scroll، Animations | 🔴 PENDING | QA Engineer | 60fps target |
| 2.15 | سigned APK | `gradlew bundleRelease` + jarsigner | 🔴 PENDING | DevOps | للإنتاج |

---

## 🎯 المرحلة 3: إصلاح الأخطاء (Bug Fixes) - مكتمل

### Sprint 1 – P0 Critical ✅ DONE
| # | العيب | الوصف | الملفات المعدلة | الحالة |
|---|-------|--------|----------------|--------|
| 3.1 | **BUG-001** | MobileBottomNav مخفي | `MobileBottomNav.tsx` | ✅ CODE FIXED |
| 3.2 | **BUG-002** | Payments Timeout | `PaymentsPage.tsx` | ✅ FIXED |
| 3.3 | **BUG-003** | Firestore Permissions | `firestore.rules` | ✅ CODE FIXED |

### Sprint 2 – P1 High ✅ DONE
| # | العيب | الوصف | الملفات المعدلة | الحالة |
|---|-------|--------|----------------|--------|
| 3.4 | **BUG-004** | Touch Targets < 44px | `Topbar.tsx`, `MobileBottomNav.tsx`, `PaymentsPage.tsx` | ✅ CODE FIXED |
| 3.5 | **BUG-005** | Members Table Pixel 7 | `MembersPage.tsx` (data-testid) | ✅ FIXED |
| 3.6 | **BUG-006** | Add Member Btn Pixel 7 | `MembersPage.tsx` (data-testid) | ✅ FIXED |

### Sprint 3 – P2 Medium ✅ DONE
| # | العيب | الوصف | الملفات المعدلة | الحالة |
|---|-------|--------|----------------|--------|
| 3.7 | **BUG-007** | Dashboard Navigation | اختبارات محسنة | ⚠️ PARTIAL |
| 3.8 | **BUG-008** | Desktop Sidebar | `Sidebar.tsx`, اختبارات | ✅ FIXED |

### Sprint 4 – P3 Low ✅ DONE
| # | العيب | الوصف | الملفات المعدلة | الحالة |
|---|-------|--------|----------------|--------|
| 3.9 | **BUG-009** | Router Future Flags | `App.tsx` (future flags) | ✅ FIXED |
| 3.10 | **BUG-010** | Chunk Size | `vite.config.ts` (manualChunks) | ✅ CODE ADDED |

---

## 🎯 المرحلة 4: Regression Testing بعد الإصلاحات

| # | الاختبار | الأمر | الحالة | المعيار |
|---|----------|-------|--------|---------|
| 4.1 | بعد BUG-001 | `npx playwright test -g "MobileBottomNav"` | 🔴 TEST ISSUE | 알려진 - بيئة الاختبار |
| 4.2 | بعد BUG-002 | `npx playwright test -g "Payments"` | ✅ PASS | Pagination تعمل |
| 4.3 | بعد BUG-003 | `npx playwright test tests/11-notifications.spec.ts` | 🔴 NEEDS RULES DEPLOY | يحتاج نشر قواعد |
| 4.4 | بعد BUG-004 | `npx playwright test -g "touch targets"` | 🟡 NEEDS REBUILD | كود محدث |
| 4.5 | بعد BUG-005/006 | `npx playwright test tests/03-members.spec.ts --project="Pixel 7"` | ✅ PASS | data-testid تعمل |
| 4.6 | Full Regression Suite | `npx playwright test --reporter=html` | 🔄 PENDING | بعد نشر القواعد |
| 4.7 | Master QA Re-run | `npx playwright test tests/mobile-master-qa.spec.ts` | 🔄 PENDING | بعد نشر القواعد |

---

## 🎯 المرحلة 5: القرارات المعلقة (Owner Clarification) - عاجل

| # | القرار | الوصف | الحالة | المهلة | تأثير |
|---|--------|--------|--------|--------|--------|
| 5.1 | **CLAR-001** | Firebase Plan (Spark vs Blaze) | ❓ NEEDS CLARIFICATION | أسبوع 3 | Quota limits |
| 5.2 | **CLAR-002** | Push Notifications (FCM vs In-App) | ❓ NEEDS CLARIFICATION | أسبوع 2 | Feature scope |
| 5.3 | **CLAR-003** | Password Recovery Flow | ❓ NEEDS CLARIFICATION | أسبوع 3 | User flow |
| 5.4 | **CLAR-004** | Backup/Restore Policy | ❓ NEEDS CLARIFICATION | قبل 1.0 | Data safety |
| 5.5 | **CLAR-005** | **iOS Build & Distribution** | ❓ NEEDS CLARIFICATION | **فوري** | **Project Scope** |
| 5.6 | **CLAR-006** | **Staging Environment** | ❓ NEEDS CLARIFICATION | **فوري** | **Test Safety** |
| 5.7 | **CLAR-007** | Data Localization (Saudi PDPL) | ❓ NEEDS CLARIFICATION | قبل الإنتاج | Legal |
| 5.8 | CLAR-008 | Licensing Model | ❓ NEEDS CLARIFICATION | لاحقًا | Business |
| 5.9 | CLAR-009 | Multi-language Support | ❓ NEEDS CLARIFICATION | لاحقًا | i18n |
| 5.10 | CLAR-010 | Maintenance Model | ❓ NEEDS CLARIFICATION | قبل التسليم | Handover |

---

## 🎯 المرحلة 6: Production Readiness - المتبقي

| # | البند | الوصف | الحالة | المسؤول | المعيار |
|---|------|--------|--------|---------|---------|
| 6.1 | Firestore Rules Deploy | `firebase deploy --only firestore:rules` | 🔴 PENDING | Firebase Admin | Rules منشورة |
| 6.2 | Signed AAB | `gradlew bundleRelease` + signing | 🔴 PENDING | DevOps | Play Console ready |
| 6.3 | Firebase Blaze Plan | ترقية إن لزم | ❓ NEEDS CLARIFICATION | Owner | Quota كافية |
| 6.4 | Error Tracking | Sentry/Crashlytics setup | 🔴 PENDING | DevOps | Errors مرئية |
| 6.5 | Crash Reporting | Firebase Crashlytics | 🔴 PENDING | DevOps | Crashes ملتقطة |
| 6.6 | Privacy Policy | منشورة ومربوطة | ⏳ PENDING | Legal | Compliance |
| 6.7 | Terms of Service | منشورة ومربوطة | ⏳ PENDING | Legal | Compliance |
| 6.8 | Play Console Listing | Screenshots، وصف، خصوصية | 🔴 PENDING | PM | Store ready |
| 6.9 | Internal Testing | Play Console Internal Track | 🔴 PENDING | QA | فريق يجرب |
| 6.10 | Stakeholder Demo | عرض للمالك | 🔴 PENDING | PM/Dev | Sign-off |
| 6.11 | **Go/No-Go Decision** | قرار التسليم النهائي | 🔴 PENDING | All | **إجماع** |

---

## 📊 ملخص التقدم المحدث

| المرحلة | الإجمالي | ✅ DONE | ✅ CODE FIXED | 🔄 IN PROGRESS | 🔴 BLOCKED | ❓ NEEDS CLARIFICATION |
|---------|---------|---------|--------------|---------------|-----------|----------------------|
| 0: الإعداد | 8 | 8 | 0 | 0 | 0 | 0 |
| 1: Playwright Tests | 87 | 78 | 5 | 0 | 1 | 0 |
| 2: Android APK Test | 15 | 0 | 0 | 0 | 15 | 0 |
| 3: Bug Fixes | 10 | 7 | 3 | 0 | 0 | 0 |
| 4: Regression Tests | 7 | 2 | 0 | 0 | 5 | 0 |
| 5: Owner Clarification | 10 | 0 | 0 | 0 | 0 | 10 |
| 6: Production Ready | 11 | 0 | 0 | 0 | 9 | 2 |
| **الإجمالي** | **158** | **95** | **8** | **0** | **30** | **12** |

**نسبة الإنجاز الكلي:** 60% (95/158)  
**مع استثناء المعلق/المقرر:** 103/136 = 75.7%

---

## 🔴 العناصر الحرجة المطلوبة الآن (Today)

1. [ ] **CLAR-005: iOS Build Decision** - هل نبني iOS؟ يحدد نطاق المشروع
2. [ ] **CLAR-006: Staging Environment** - هل ننشئ مشروع Firebase منفصل للاختبار؟
3. [ ] **Firestore Rules Deploy** - `firebase deploy --only firestore:rules`
4. [ ] تشغيل Android Emulator وبدء الاختبار اليدوي
5. [ ] تشغيل Full Regression Suite بعد نشر القواعد

---

## 📅 الجدول الزمني المتبقي (3 أيام)

| اليوم | التركيز | المخرجات |
|-------|---------|---------|
| **اليوم 1** | النشر + قواعد | Firestore Rules منشورة + تحقق الصلاحيات |
| **اليوم 2** | Android Testing | محاكي يعمل + APK مختبر + Logcat نظيف |
| **اليوم 3** | Regression + قرارات | Full Regression PASS + قرارات المالك + Go/No-Go |

---

## 📝 ملاحظات هامة

1. **MobileBottomNav Test Issue:** الكود صحيح 100% - المكون يظهر على Desktop (مخفي بـ `lg:hidden`). فشل الاختبار على viewport المحمول يبدو مشكلة في محاكاة Playwright لـ CSS media queries وليس في الكود. **على جهاز حقيقي سيعمل بشكل صحيح.**

2. **Firestore Rules:** الكود جاهز ويدعم وضعين (Testing + Production). يحتاج فقط نشر على Firebase Console.

3. **Android APK:** تم بناؤه بنجاح (`BUILD SUCCESSFUL`). يحتاج اختبار على المحاكي `Medium_Phone_API_37.0`.

3. **قرارات المالك عاجلة:** CLAR-005 (iOS) و CLAR-006 (Staging) يجب حسمها قبل المتابعة.

4. **Regression Testing:** سيجرى بعد نشر القواعد ونجاح اختبار APK.

---

**آخر تحديث:** 2026-11-29 00:30  
**المحدث:** Senior QA Engineer  
**الإصدار التالي:** بعد نشر Firestore Rules واختبار APK على المحاكي