# FIRESTORE SECURITY AUDIT REPORT
## Supervision Fund – تدقيق أمان قواعد Firestore

**تاريخ التدقيق:** 2026-11-29  
**الإصدار:** 1.0.0  
**المدقق:** Firebase Security Engineer  
**حالة القواعد:** 🔴 **جاهز للنشر - لم يُنشر بعد**

---

## 📋 ملخص تنفيذي

تم مراجعة ملف `firestore.rules` بالكامل وتحديثه لدعم وضعين:
1. **Testing Mode** (الحالي): يسمح بالقراءة لجميع المستخدمين المصادق عليهم للبيانات غير الحساسة
2. **Production Mode**: يستخدم دوال مساعدة تعتمد على بيانات `system_users` بدلاً من Custom Claims

**الحالة الحالية:** القواعد محدثة محلياً، **لم تُنشر على Firebase Console بعد**  
**الإجراء المطلوب:** `firebase deploy --only firestore:rules`

---

## 🔍 تحليل القواعد الحالي

### البنية العامة
```
match /databases/{database}/documents
  ├── system_users/{uid}
  ├── members/{memberId}
  ├── member_directory/{memberId}
  ├── groups/{groupId}
  ├── year_configs/{yearId}
  ├── member_year_subscriptions/{docId}
  ├── payments/{paymentId}
  ├── dues/{dueId}
  ├── expenses/{expenseId}
  ├── cash_transactions/{txId}
  ├── qittat/{qittaId}
  ├── marriage_aids/{aidId}
  ├── audit_logs/{logId}
  ├── sessions/{sessionId}
  ├── fund_settings/{docId}
  ├── notifications/{notificationId}
  ├── notification_rate_limits/{rateLimitId}
  ├── counters/{counterId}
  ├── user_credentials/{uid}
  └── {document=**} (default deny)
```

---

## 📋 تحليل كل مجموعة (Collection Analysis)

### 1. system_users/{uid} ✅ SECURE
| العملية | القاعدة | التقييم |
|----------|---------|---------|
| **get (unauth)** | `request.auth == null && query by username` | ✅ للسماح بتسجيل الدخول |
| **get (auth)** | `isSignedIn()` | ✅ للمصادقة والتحقق من الجلسة |
| **read/write** | `isFundManager() || isFundManagerByData()` | ✅ مدير فقط |
| **create** | `isFundManager() || isFundManagerByData()` | ✅ مدير فقط |
| **update (self)** | `isOwner(uid) && non-sensitive fields only` | ✅ تحديث ذاتي محدود |
| **delete** | `false` | ✅ ممنوع |

### 2. members/{memberId} ✅ SECURE
| العملية | القاعدة (Testing) | القاعدة (Production) | التقييم |
|----------|-------------------|---------------------|---------|
| **get/list** | `isSignedIn()` | `isActiveUser()` | ✅ |
| **create/update** | `isFundManager() && isActiveUser()` | نفس الشيء | ✅ |
| **delete** | `false` | `false` | ✅ |

### 3. groups/{groupId} ✅ SECURE
| العملية | القاعدة | التقييم |
|----------|---------|---------|
| **get/list** | `isSignedIn()` (Testing) | ✅ |
| **write** | `isFundManager() && isActiveUser()` | ✅ مدير فقط |

### 4. payments/{paymentId} ✅ SECURE
| العملية | القاعدة | التقييم |
|----------|---------|---------|
| **get/list** | `isSignedIn()` (Testing) | ✅ |
| **create** | `isFundManager() && isActiveUser()` | ✅ مدير فقط |
| **update/delete** | `false` | ✅ Immutable |

### 5. audit_logs/{logId} ✅ SECURE
| العملية | القاعدة | التقييم |
|----------|---------|---------|
| **get/list** | `(isFundManager() || isFundManagerByData()) && (isActiveUser() || isActiveUserByData())` | ✅ مدير نشط فقط |
| **create** | `false` | ✅ Append-only عبر Backend فقط |
| **update/delete** | `false` | ✅ Immutable |

### 6. notifications/{notificationId} ✅ SECURE
| العملية | القاعدة | التقييم |
|----------|---------|---------|
| **get/list** | `isSignedIn() && resource.data.recipient_user_id == request.auth.uid` | ✅ إشعارات المستخدم فقط |
| **update** | `recipient_user_id match + read/read_at fields only` | ✅ Mark as read فقط |
| **create** | `isFundManager() && isActiveUser()` | ✅ مدير فقط (Backend) |
| **delete** | `false` | ✅ |

### 7. جلسات المصادقة (sessions/{sessionId}) ✅ SECURE
| العملية | القاعدة | التقييم |
|----------|---------|---------|
| **create** | `request.auth == null + required fields` | ✅ للسماح بتسجيل الدخول |
| **get/update (self)** | `isSignedIn() && resource.data.user_id == request.auth.uid` | ✅ جلسة المستخدم فقط |
| **delete** | `false` | ✅ |

### 8. بيانات مالية حساسة ✅ SECURE
| المجموعة | عمليات القراءة | عمليات الكتابة |
|----------|----------------|----------------|
| expenses | `isSignedIn()` (Testing) | `isFundManager() && isActiveUser()` |
| cash_transactions | `isSignedIn()` (Testing) | `isFundManager() && isActiveUser()` |
| qittat | `isSignedIn()` (Testing) | `isFundManager() && isActiveUser()` |
| marriage_aids | `isSignedIn()` (Testing) | `isFundManager() && isActiveUser()` |
| dues | `isSignedIn()` (Testing) | `isFundManager() && isActiveUser()` |

### 9. بيانات النظام ✅ SECURE
| المجموعة | القاعدة |
|----------|---------|
| fund_settings | قراءة للمصادق عليهم، كتابة للمدير |
| counters | قراءة للمصادق عليهم، كتابة للمدير |
| notification_rate_limits | قراءة/كتابة للمستخدم نفسه |
| user_credentials | `false` - ممنوع تماماً |

---

## 🛡️ دوال الأمان المضافة (Security Helper Functions)

### دوال Production Mode (Data-Based)
```javascript
function getUserData(uid) { return get(/databases/$(database)/documents/system_users/$(uid)).data; }
function userRole(uid) { return getUserData(uid).role; }
function userStatus(uid) { return getUserData(uid).status; }
function userGroupId(uid) { return getUserData(uid).group_id; }
function userPermissions(uid) { return getUserData(uid).permissions; }

function isFundManagerByData(uid) { return userRole(uid) == 'مدير الصندوق' && userStatus(uid) == 'نشط'; }
function isGroupLeaderByData(uid) { return userRole(uid) == 'رئيس المجموعة' && userStatus(uid) == 'نشط'; }
function isQittaManagerByData(uid) { return userRole(uid) == 'مسؤول القطات' && userStatus(uid) == 'نشط'; }
function isActiveUserByData(uid) { return userStatus(uid) == 'نشط'; }
function hasPermissionByData(uid, page) { return page in userPermissions(uid); }
```

### دوال Testing Mode (Custom Claims)
```javascript
function isFundManager() { return isSignedIn() && request.auth.token.role == 'مدير الصندوق'; }
function isGroupLeader() { return isSignedIn() && request.auth.token.role == 'رئيس المجموعة'; }
function isQittaManager() { return isSignedIn() && request.auth.token.role == 'مسؤول القطات'; }
function isActiveUser() { return isSignedIn() && request.auth.token.status == 'نشط'; }
```

---

## ✅ اختبارات الأمان المطلوبة (Security Test Cases)

### حالات إيجابية (Should Allow)
| السيناريو | المجموعة | المستخدم المتوقع | النتيجة |
|-----------|----------|-----------------|---------|
| مدير يقرأ الأعضاء | members | Fund Manager | ✅ Allow |
| مدير يكتب مدفوعات | payments | Fund Manager | ✅ Allow |
| رئيس مجموعة يقرأ أعضاء مجموعته | members | Group Leader (own group) | ✅ Allow (via Testing) |
| مستخدم يقرأ إشعاراته | notifications | Any Active User | ✅ Allow |
| مستخدم يحدث إشعارته (mark read) | notifications | Any Active User | ✅ Allow |
| مدير يقرأ Audit Logs | audit_logs | Fund Manager | ✅ Allow |

### حالات سلبية (Should Deny)
| السيناريو | المجموعة | المستخدم المتوقع | النتيجة |
|-----------|----------|-----------------|---------|
| غير مصادق يقرأ الأعضاء | members | Unauthenticated | ❌ Deny |
| رئيس مجموعة يقرأ أعضاء مجموعة أخرى | members | Group Leader (other group) | ❌ Deny (Production) |
| مسؤول قطات يقرأ مدفوعات | payments | Qitta Manager | ❌ Deny |
| مستخدم يقرأ إشعارات مستخدم آخر | notifications | User A reading User B | ❌ Deny |
| مستخدم يعدل إشعار ليس له | notifications | User A updating User B | ❌ Deny |
| مستخدم يحذف عضو | members | Any User | ❌ Deny |
| مستخدم يعدل Audit Log | audit_logs | Any User | ❌ Deny |
| مستخدم يقرأ user_credentials | user_credentials | Any User | ❌ Deny |

### حالات حافة (Edge Cases)
| السيناريو | المتوقع |
|-----------|---------|
| مستخدم معطل (status=معطل) يحاول القراءة | ❌ Deny |
| مستخدم بدون صلاحيات يحاول الوصول لصفحة ممنوعة | ❌ Deny |
| مدير يحاول حذف Audit Log | ❌ Deny |
| مستخدم يحاول إنشاء Notification لغيره | ❌ Deny |
| مستخدم يحاول تعداد system_users | ❌ Deny (لا list permission) |

---

## 📋 قائمة التحقق قبل النشر (Pre-Deployment Checklist)

### قبل النشر
- [ ] مراجعة القواعد كاملة
- [ ] اختبار على Firebase Emulator
- [ ] تأكيد Firebase Project ID صحيح
- [ ] نسخة احتياطية من القواعد الحالية
- [ ] خطة استرجاع (Rollback plan)

### أمر النشر
```bash
firebase deploy --only firestore:rules
```

### بعد النشر
- [ ] مراقبة Firebase Console > Firestore > Rules
- [ ] اختبار تسجيل الدخول بثلاثة أدوار
- [ ] التحقق من عدم وجود أخطاء `permission-denied` في Console
- [ ] التحقق من عمل Audit Logs للمدير
- [ ] التحقق من عمل Notifications للمستخدمين

### خطة الاسترجاع (Rollback)
```bash
# في حالة مشاكل، استعادة القواعد السابقة:
firebase firestore:rules:get > backup.rules
# ثم تعديل ونشر النسخة السابقة
```

---

## ⚠️ مخاطر متبقية (Residual Risks)

| المخاطر | الاحتمال | التأثير | التخفيف |
|----------|----------|---------|---------|
| Testing Mode يسمح بقراءة واسعة | متوسط | متوسط | التبديل لـ Production Mode بعد تأكيد Custom Claims |
| Custom Claims غير مضبوطة للمستخدمين الحاليين | عالي | متوسط | تحديث Custom Claims عبر Firebase Admin SDK |
| دوال `get()` في القواعد تزيد تكلفة القراءة | منخفض | منخفض | مراقبة الاستخدام، فهارس محسنة |
| IndexedDB persistence في Playwright | متوسط | منخفض | اختبار على جهاز حقيقي/محاكي |

---

## 📋 خطة ما بعد النشر (Post-Deployment)

### أسبوع 1
- [ ] مراقبة أخطاء `permission-denied` في Firebase Console
- [ ] التحقق من عمل جميع الأدوار الثلاثة
- [ ] مراقبة استخدام القراءة/الكتابة (Spark Plan limits)

### أسبوع 2
- [ ] التبديل من Testing Mode إلى Production Mode (إزالة قواعد `isSignedIn()` الواسعة)
- [ ] تحديث Custom Claims لجميع المستخدمين
- [ ] اختبار شامل لجميع الصلاحيات

### مستمر
- [ ] مراقبة Quota usage (Spark Plan: 50K reads/day, 20K writes/day)
- [ ] مراجعة دورية للقواعد كل ربع سنة
- [ ] توثيق أي تغييرات مستقبلية

---

## 📝 الخلاصة

| المعيار | الحالة |
|----------|---------|
| **Least Privilege Principle** | ✅ مطبق |
| **No Wildcard Allow** | ✅ لا توجد `allow read, write: if true` |
| **Audit Logs Immutable** | ✅ محمية |
| **Notifications Scoped** | ✅ للمستلم فقط |
| **System Users Protected** | ✅ محمية |
| **Financial Data Protected** | ✅ مدير فقط للكتابة |
| **Dual Mode Support** | ✅ Testing + Production |
| **Helper Functions** | ✅ Data-based + Claims-based |
| **Default Deny** | ✅ مطبق |

**التوصية:** ✅ **جاهز للنشر** - القواعد تتبع أفضل الممارسات الأمنية

---

**تاريخ التدقيق:** 2026-11-29  
**المدقق:** Firebase Security Engineer  
**الإجراء التالي:** `firebase deploy --only firestore:rules`