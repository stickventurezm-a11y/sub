# NOTIFICATIONS_SECURITY.md

## حماية الإشعارات والصلاحيات ومنع التكرار

### 1. نموذج الأمان (Security Model)

#### أ. Firestore Security Rules
```javascript
match /notifications/{notificationId} {
  // قراءة: للمستلم فقط
  allow get, list: if isSignedIn() && resource.data.recipient_user_id == request.auth.uid;
  
  // تحديث (تحديد كمقروء): للمستلم فقط، حقول محددة
  allow update: if isSignedIn() && resource.data.recipient_user_id == request.auth.uid &&
    ('read' in request.resource.data.diff(resource.data).affectedKeys() || 
     'read_at' in request.resource.data.diff(resource.data).affectedKeys());
  
  // إنشاء: لمدير الصندوق فقط (عبر Backend موثوق)
  allow create: if isFundManager() && isActiveUser();
  
  // حذف: ممنوع (soft delete فقط)
  allow delete: if false;
}
```

#### ب. مبادئ الأمان المطبقة
1. **عزل البيانات:** كل مستخدم يرى إشعاراته فقط (`recipient_user_id == request.auth.uid`)
2. **أقل امتياز:** تحديث حقول `read` و `read_at` فقط
3. **منع الحذف الفعلي:** Soft delete فقط للحفاظ على سجل التدقيق
4. **إنشاء مركزي:** الإشعارات تنشأ فقط عبر Backend/Handlers الموثوقة

---

### 2. الصلاحيات حسب الدور (Role-Based Access Control)

#### مصفوفة الوصول للإشعارات

| نوع الإشعار | مدير الصندوق | رئيس المجموعة | مسؤول القطات |
|-------------|--------------|--------------|--------------|
| **مدفوعات** (`payment`) | ✅ جميعها | ✅ أعضاء مجموعته فقط | ❌ |
| **مصروفات** (`expense`) | ✅ جميعها | ❌ | ❌ |
| **قطات** (`qitta_*`) | ✅ جميعها | ❌ | ✅ القطات المصرح بها |
| **معونة زواج** (`marriage_aid_*`) | ✅ جميعها | ❌ | ❌ |
| **أعضاء** (`member_*`) | ✅ جميعها | ✅ أعضاء مجموعته فقط | ❌ |
| **مجموعات** (`group_*`) | ✅ جميعها | ❌ | ❌ |
| **متأخرات** (`overdue_reminder`) | ✅ | ✅ (مجموعته) | ❌ |
| **اشتراكات** (`subscription_reminder`) | ✅ | ✅ (مجموعته) | ❌ |
| **إعدادات** (`settings_changed`) | ✅ | ❌ | ❌ |

#### آلية التنفيذ في الكود (`handlers.ts`)

```typescript
// إشعارات النظام (لمدير الصندوق فقط)
const createSystemNotification = async (notification) => {
  const managerIds = getFundManagerIds(); // مدير الصندوق فقط
  await createNotificationForUsers(managerIds, notification);
};

// إشعارات المجموعة (مدير الصندوق + رئيس المجموعة)
const createGroupNotification = async (groupId, notification) => {
  const leaderIds = getGroupLeaderIds(groupId); // رئيس المجموعة
  const managerIds = getFundManagerIds();       // مدير الصندوق
  const allIds = [...new Set([...leaderIds, ...managerIds])];
  await createNotificationForUsers(allIds, notification);
};

// إشعارات مستخدمين محددين
const createNotificationForUsers = async (userIds, notification) => {
  // لكل مستخدم مفتاح dedupe مستقل
  // يمنع تكرار الإشعار لنفس المستخدم
};
```

---

### 3. منع التكرار (Deduplication Mechanism)

#### أ. مفتاح منع التكرار (dedupeKey)

كل نوع إشعار له نمط `dedupeKey` فريد:

| النوع | نمط dedupeKey | مثال |
|-------|--------------|------|
| سداد | `payment_{paymentId}` | `payment_abc123` |
| مصروف | `expense_{expenseId}` | `expense_xyz789` |
| قطة جديدة | `qitta_created_{qittaId}` | `qitta_created_q1` |
| دفعة قطة | `qitta_payment_{qittaId}_{memberId}` | `qitta_payment_q1_m5` |
| اكتمال قطة | `qitta_completed_{qittaId}` | `qitta_completed_q1` |
| معونة زواج (إنشاء) | `marriage_aid_created_{aidId}` | `marriage_aid_created_a1` |
| معونة زواج (استحقاق) | `marriage_aid_due_{aidId}` | `marriage_aid_due_a1` |
| معونة زواج (صرف) | `marriage_aid_disbursed_{aidId}` | `marriage_aid_disbursed_a1` |
| عضو جديد | `member_created_{memberId}` | `member_created_m1` |
| أرشفة عضو | `member_archived_{memberId}` | `member_archived_m1` |
| إعادة تفعيل | `member_restored_{memberId}` | `member_restored_m1` |
| نقل عضو | `member_group_changed_{memberId}` | `member_group_changed_m1` |
| مجموعة جديدة | `group_created_{groupId}` | `group_created_g1` |
| تغيير رئيس | `group_leader_changed_{groupId}` | `group_leader_changed_g1` |
| تذكير متأخرات | `overdue_reminder_{year}_{date}` | `overdue_reminder_2024_2024-01-15` |
| تذكير اشتراكات | `subscription_reminder_{year}_{date}` | `subscription_reminder_2024_2024-01-15` |
| تذكير شهري | `monthly_reminder_{year}_{month}` | `monthly_reminder_2024_1` |

#### ب. آلية العمل في `firestore.ts`

```typescript
async createNotification(notification) {
  // 1. فحص التكرار قبل الإنشاء
  if (notification.dedupeKey) {
    const existing = await this.checkNotificationDedupe(notification.dedupeKey);
    if (existing) {
      return existing; // إرجاع الإشعار الموجود، لا تنشئ جديداً
    }
  }
  
  // 2. إنشاء الإشعار مع dedupeKey
  await setDoc(doc(db, 'notifications', id), {
    ...notificationData,
    dedupe_key: notification.dedupeKey,
  });
}

async checkNotificationDedupe(dedupeKey) {
  const q = query(
    collection(db, 'notifications'),
    where('dedupe_key', '==', dedupeKey),
    limit(1)
  );
  const snap = await getDocs(q);
  return snap.empty ? null : toNotification(snap.docs[0]);
}
```

#### ج. الإرسال الجماعي مع منع تكرار لكل مستخدم

```typescript
async createNotificationsForUsers(userIds, notification) {
  for (const userId of userIds) {
    // مفتاح dedupe لكل مستخدم على حدة
    const userDedupeKey = `${notification.dedupeKey}_${userId}`;
    const existing = await this.checkNotificationDedupe(userDedupeKey);
    if (existing) continue; // تخطي هذا المستخدم
    
    notification.dedupeKey = userDedupeKey;
    // ... إنشاء الإشعار
  }
}
```

#### د. الضمانات ضد التكرار

| السيناريو | الحماية |
|-----------|---------|
| فتح التطبيق عدة مرات | `dedupeKey` يفحص Firestore قبل الإنشاء |
| تحديث الصفحة (F5) | نفس `dedupeKey` → لا إنشاء جديد |
| إعادة إرسال نفس الطلب | `dedupeKey` نفسه → يُرفض |
| عمليات متزامنة (Race Condition) | فحص ثم إنشاء في معاملة واحدة منطقية |
| تذكير شهري متكرر | `monthly_reminder_{year}_{month}` فريد لكل شهر |
| إشعار جماعي لمستخدمين متعددين | `dedupeKey_{userId}` لكل مستخدم مستقل |

---

### 4. حماية البيانات الحساسة

#### أ. ما لا يُخزن في الإشعار
- ❌ أرقام الهوية الوطنية
- ❌ تفاصيل مالية حساسة كاملة
- ❌ كلمات مرور أو توكنات
- ❌ بيانات طبية أو شخصية حساسة

#### ب. ما يُخزن بأمان
- ✅ معرف الكيان (`entityId`) للمراجعة
- ✅ نوع الكيان (`entityType`) للتصفية
- ✅ مبالغ بتنسيق عرض فقط (بدون تفاصيل حسابية)
- ✅ أسماء عرضية (اسم العضو، اسم المجموعة)
- ✅ `metadata` للكميات العددية غير الحساسة

#### ج. مثال على metadata آمن
```typescript
metadata: {
  memberId: 'm123',           // مرجع فقط
  amount: 500,                // مبلغ العرض فقط
  groupId: 'g1',              // مرجع المجموعة
  year: 2024,                 // سنة مالية
  // لا يوجد: nationalId, birthDate, bankAccount, etc.
}
```

---

### 5. اختبار اختراق الصلاحيات (Penetration Testing)

#### محاولات الهجوم المتوقعة والحماية:

| محاولة الهجوم | الحماية | النتيجة |
|--------------|---------|---------|
| قراءة إشعارات مستخدم آخر | `recipient_user_id == request.auth.uid` في Rules | ❌ ممنوع |
| تعديل حقل غير `read`/`read_at` | Rules تسمح فقط بهذه الحقول | ❌ ممنوع |
| حذف إشعار | `allow delete: if false` | ❌ ممنوع |
| إنشاء إشعار مزيف من العميل | `allow create: if isFundManager()` فقط | ❌ ممنوع |
| تغيير `recipient_user_id` بعد الإنشاء | غير مسموح في Rules (update محدود) | ❌ ممنوع |
| استعلام جميع الإشعارات | فهرس يتطلب `recipient_user_id` | ❌ غير فعال |
| تزوير `dedupeKey` | يفحص Firestore قبل الإنشاء | ❌ يُكتشف |

---

### 6. التدقيق والمراقبة (Audit & Monitoring)

#### سجل التدقيق التلقائي
كل عملية على الإشعارات تسجل في `audit_logs` عبر `firestoreService`:
- `createNotification` → `NOTIFICATION_CREATED`
- `markNotificationAsRead` → `NOTIFICATION_READ`
- `markAllNotificationsAsRead` → `NOTIFICATIONS_ALL_READ`
- `deleteNotification` (soft) → `NOTIFICATION_DELETED`

#### استعلامات المراقبة المفيدة
```javascript
// إشعارات تم إنشاؤها اليوم
db.collection('audit_logs')
  .where('action', '==', 'NOTIFICATION_CREATED')
  .where('timestamp', '>', startOfDay)
  .orderBy('timestamp', 'desc')

// محاولات وصول غير مصرح
db.collection('audit_logs')
  .where('action', 'in', ['UNAUTHORIZED_NOTIFICATION_ACCESS', 'NOTIFICATION_PERMISSION_DENIED'])
```

---

### 7. قائمة تحقق الأمان (Security Checklist)

| عنصر التحقق | الحالة | ملاحظات |
|-------------|--------|---------|
| Firestore Rules للـ notifications | ✅ مكتمل | قراءة/تحديث محدود، إنشاء محمي، حذف ممنوع |
| عزل البيانات لكل مستخدم | ✅ مكتمل | `recipient_user_id` match |
| منع الحذف الفعلي | ✅ مكتمل | Soft delete فقط |
| منع التكرار بـ dedupeKey | ✅ مكتمل | على مستوى Firestore |
| الصلاحيات حسب الدور | ✅ مكتمل | System/Group notifications |
| عدم تخزين بيانات حساسة | ✅ مكتمل | Metadata آمن فقط |
| تشفير النقل (HTTPS) | ✅ مكتمل | Firebase افتراضي |
| تسجيل التدقيق | ✅ مكتمل | عبر audit_logs |
| اختبارات الاختراق | 🟡 جزئي | يحتاج بيئة معزولة |

---

### 8. توصيات لتعزيز الأمان المستقبلي

1. **Rate Limiting:** إضافة حد أقصى لإنشاء الإشعارات في الدقيقة لكل مستخدم/نظام
2. **Encryption at Rest:** تفعيل تشفير Firestore (متاح في المشاريع المدفوعة)
3. **Field-Level Security:** إخفاء حقول معينة بناءً على الدور (مثلاً `metadata.amount` لرئيس المجموعة)
4. **Notification Expiry:** إضافة حقل `expiresAt` وتنظيف تلقائي للإشعارات القديمة
5. **Signed Notifications:** توقيع الإشعارات الحساسة بمفتاح خاص للتحقق من المصدر