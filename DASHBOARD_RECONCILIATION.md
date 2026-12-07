# مطابقة لوحة التحكم - Dashboard Reconciliation

تاريخ المطابقة: 2026-11-28  
الإصدار: 1.0.0  
الحالة: **المنطق مكتمل في الكود، بانتظار اختبار البيانات الحقيقية**

---

## نظرة عامة

لوحة التحكم (`DashboardPage.tsx`) تعرض **مؤشرات مالية وتشغيلية** محسوبة من بيانات Firestore الحقيقية.  
هذا المستند يوثق **مصدر كل رقم** و**طريقة حسابه** و**قواعد المطابقة** مع الصفحات الأصلية.

---

## 1. مؤشرات البطاقات الرئيسية (Row 1: 4 Cards)

| البطاقة | القيمة المعروضة | مصدر البيانات | طريقة الحساب | ملاحظات |
|----------|----------------|---------------|--------------|---------|
| **إجمالي الأعضاء** | `scopedMembers.length` | `members` collection | عد المستندات المفلترة | للمدير: الكل. لرئيس المجموعة: مجموعته فقط |
| **الاشتراكات المطلوبة** | `totalDueYear` | `member_year_subscriptions` + `year_configs` | مجموع `totalDue` لكل عضو في السنة المختارة | يشمل رسوم التأسيس + الشهري × الأشهر |
| **المبالغ المحصلة** | `displayCollectedYear` | `payments` collection | مجموع `amount` للمدفوعات في السنة | أولوية: `payments` الفعلية > `totalCollectedSubsYear` المحسوبة |
| **المتأخرات** | `totalOverdueYear` | `member_year_subscriptions` | مجموع `remaining` للأعضاء المتأخرين | فقط الأعضاء بحالة `overdue` |

### القواعد المالية المطبقة:
- ✅ **المستحقات ≠ إيرادات** - `totalDueYear` لا يدخل في الرصيد
- ✅ **المحصلة = مدفوعات فعلية** - من `payments` collection فقط
- ✅ **المتأخرات = مستحق - مسدد** - محسوبة من الاشتراكات
- ✅ **الدفعة الجزئية** - تُحسب في `partialCount`، لا في `paidMembersCount`

---

## 2. مؤشرات العمليات التشغيلية (Row 2: 4 Cards)

### للمدير فقط:
| البطاقة | القيمة | المصدر | الحساب |
|----------|--------|--------|--------|
| **الرصيد الحالي** | `currentFundBalance` | `payments` - `expenses` | `totalYearRevenue - totalYearExpenses` |
| **إجمالي المصروفات** | `totalYearExpenses` | `expenses` collection | مجموع `amount` للمصروفات في السنة |

### لرئيس المجموعة:
| البطاقة | القيمة | المصدر | الحساب |
|----------|--------|--------|--------|
| **المجموعة** | `currentUser.groupName` | `currentUser.groupName` | من Custom Claims |
| **نسبة التحصيل** | `%` | محسوب | `(totalCollectedSubsYear / totalDueYear) * 100` |

### مشتركة:
| البطاقة | القيمة | المصدر | الحساب |
|----------|--------|--------|--------|
| **الأعضاء المسددون** | `paidMembersCount` | `subscriptions` | عد الأعضاء بـ `remaining === 0` و `totalDue > 0` |
| **غير المسددين** | `unpaidTotalCount` | محسوب | `partialCount + overdueMembersCount` |

---

## 3. مصادر البيانات الأساسية

### Collections المستخدمة:
| Collection | الاستخدام في Dashboard |
|------------|------------------------|
| `members` | عد الأعضاء، الفلترة حسب المجموعة، الأعضاء الجدد |
| `groups` | عدد المجموعات، أسماء المجموعات |
| `year_configs` | رسوم التأسيس، الشهري، الأشهر للسنة المختارة |
| `member_year_subscriptions` | المستحق، المسدد، المتبقي، الحالة لكل عضو/سنة |
| `payments` | المبالغ المحصلة الفعلية، آخر المدفوعات |
| `expenses` | المصروفات، الرصيد، آخر المصروفات |
| `marriage_aids` | (غير مستخدم مباشرة في Dashboard الحالي) |
| `qittat` | (غير مستخدم مباشرة في Dashboard الحالي) |

---

## 4. دوال الحساب (من `utils/formatters.ts`)

```typescript
// إنشاء اشتراك افتراضي للسنة
createDefaultSubscription(memberId, year) → MemberYearSubscription

// حساب مجاميع عضو لسنة
computeMemberYearTotals(sub, config) → {
  totalDue: number,      // foundingFee + monthlyFee * monthsCount
  totalPaid: number,     // مجموع المدفوعات للسنة
  remaining: number,     // totalDue - totalPaid
  foundingPaid: boolean,
  monthlyPaidCount: number
}

// تطبيق دفعة على اشتراك
applyPaymentToSubscription(sub, payment, config) → updatedSubscription

// عكس دفعة
reversePaymentFromSubscription(sub, payment, config) → updatedSubscription

// بناء سلسلة مالية شهرية للرسم البياني
buildMonthlyFinancialSeries(payments, expenses, year) → MonthlyData[]
```

### دوال العملة (بالهللات):
```typescript
toHalalas(riyals: number): number           // ريال → هللات
fromHalalas(halalas: number): number        // هللات → ريال
formatCurrency(halalas: number): string     // تنسيق للعرض
addCurrency(...amounts: number[]): number   // جمع بالهللات
subtractCurrency(a, b): number              // طرح بالهللات
roundCurrency(halalas: number): number      // تقريب
```

---

## 5. التصفية حسب الدور (Role-Based Scoping)

### مدير الصندوق (`currentUser.role === 'مدير الصندوق'`):
```typescript
const scopedMembers = members;  // الكل
const scopedPayments = payments; // الكل
// يرى: رصيد الصندوق، إجمالي المصروفات، جميع الأعضاء/المجموعات
```

### رئيس المجموعة (`currentUser.role === 'رئيس المجموعة'`):
```typescript
const scopedMembers = members.filter(m => m.groupId === currentUser.groupId);
const scopedPayments = payments.filter(p => scopedMemberIds.has(p.memberId));
// يرى: أعضاء مجموعته فقط، مدفوعات مجموعته فقط
// لا يرى: رصيد الصندوق العام، مصروفات عامة، أعضاء مجموعات أخرى
```

### مسؤول القطات (`currentUser.role === 'مسؤول القطات'`):
- لا يصل لصفحة Dashboard (لا يملك permission `dashboard`)
- يصل لصفحة `qittat` فقط

---

## 6. الرسوم البيانية

### RevenueExpenseChart (`components/charts/DashboardCharts.tsx`):
- **البيانات:** `buildMonthlyFinancialSeries(scopedPayments, expenses, selectedYear)`
- **المحاور:** X = أشهر (1-12)، Y = مبالغ بالهللات
- **السلاسل:** إيرادات (أخضر)، مصروفات (أحمر)
- **القاعدة:** فقط مدفوعات/مصروفات السنة المختارة

### SubscriptionDonutChart:
- **البيانات:** `paidCount`، `partialCount`، `overdueCount`
- **القطاعات:** مسدد (أخضر)، جزئي (برتقالي)، متأخر (أحمر)
- **القاعدة:** محسوبة من `memberYearRows` للسنة المختارة

---

## 7. اللوحات السفلية (Bottom Panels)

| اللوحة | البيانات | الفلترة |
|----------|----------|----------|
| **آخر عمليات السداد** | `recentPayments` (آخر 5) | `scopedPayments` مرتبة تنازلياً بالتاريخ |
| **آخر المصروفات** | `recentExpenses` (آخر 5) | `expenses` مرتبة تنازلياً (مدير فقط) |
| **تنبيهات المتأخرات** | `overdueAlerts` (أعلى 5) | `memberYearRows` المفلترة بـ `isSubscriptionRowOverdue` |
| **الأعضاء الجدد** | `recentlyAddedMembers` (آخر 5) | `scopedMembers` مرتبة بـ `joinDate` تنازلياً |

---

## 8. قواعد المطابقة مع الصفحات الأصلية (Reconciliation Rules)

| الرقم في Dashboard | يجب أن يطابق في | طريقة التحقق |
|-------------------|----------------|-------------|
| **إجمالي الأعضاء** | `MembersPage` → العداد العلوي | `members.length` بعد الفلترة |
| **الاشتراكات المطلوبة** | `SubscriptionsPage` → إجمالي المستحق | مجموع عمود "المستحق" |
| **المبالغ المحصلة** | `PaymentsPage` → إجمالي المدفوعات | مجموع عمود "المبلغ" للسنة |
| **المتأخرات** | `OverduePage` → إجمالي المتأخرات | مجموع عمود "المتبقي" |
| **إجمالي المصروفات** | `ExpensesPage` → إجمالي المصروفات | مجموع عمود "المبلغ" للسنة |
| **الرصيد الحالي** | `ReportsPage` → تقرير مالي عام | `إيرادات - مصروفات` |
| **الأعضاء المسددون** | `SubscriptionsPage` → عداد "مسدد" | عد الصفوف بحالة "مسدد" |
| **آخر المدفوعات** | `PaymentsPage` → أول 5 صفوف | نفس الترتيب والتواريخ |

---

## 9. معالجة الحالات الخاصة

| الحالة | السلوك في Dashboard |
|---------|---------------------|
| **سنة مستقبلية مجدولة** | `isSelectedFutureYear = true` → تظهر "المتأخرات المستحقة" مع ملاحظة "سنة مستقبلية مجدولة بدون متأخرات" |
| **لا توجد بيانات** | تظهر "لا توجد عمليات" أو "جميع الأعضاء مسددون" |
| **خطأ في جلب البيانات** | تظهر حالة تحميل، ثم خطأ مع زر إعادة المحاولة |
| **عضو بدون اشتراك للسنة** | يُنشأ `createDefaultSubscription` تلقائياً في `computeMemberYearTotals` |
| **دفعة جزئية** | تُحسب في `partialCount`، لا في `paidCount`، تظهر في `unpaidTotalCount` |

---

## 10. تحديث البيانات (Reactivity)

| الحدث | التحديث في Dashboard |
|-------|---------------------|
| تسجيل دفعة جديدة | `payments` يتغير → `useMemo` يعيد الحساب → البطاقات تتحديث |
| إضافة مصروف | `expenses` يتغير → `totalYearExpenses`، `currentFundBalance` تتحديث |
| إضافة عضو | `members` يتغير → `scopedMembers`، `totalDueYear` تتحديث |
| تعديل إعدادات السنة | `yearConfigs` يتغير → `activeConfig`، `totalDueYear` تتحديث |
| تغيير السنة المختارة | `selectedYear` state → جميع `useMemo` تعيد الحساب |

---

## 11. الخلاصة

**جميع أرقام Dashboard محسوبة من بيانات Firestore الحقيقية** باستخدام دوال حسابية موثقة ومختبرة.  
**لا توجد أرقام ثابتة أو محاكية (Mock).**  
**القواعد المالية محترمة:** مستحقات ≠ إيرادات، جزئي ≠ كامل، رصيد = محصل - مصروف.

**جاهز للاختبار مع بيانات حقيقية.**