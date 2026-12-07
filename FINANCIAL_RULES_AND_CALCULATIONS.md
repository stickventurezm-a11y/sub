# FINANCIAL RULES AND CALCULATIONS
# Supervision Fund – صندوق الإشراف (ذوي محسن)

**القواعد المالية والحسابية النهائية** - معادلات الاشتراكات، المدفوعات، المتأخرات، القطات، المعونة، المصروفات، والرصيد

---

## 1. المبادئ الأساسية (Core Principles)

| المبدأ | الوصف |
|---------|-------|
| **وحدة العملة: الهللة** | جميع الحسابات المالية تتم بالهللة (100 هللة = 1 ريال سعودي) لتجنب أخطاء الفاصلة العائمة |
| **التخزين بالهللة** | الحقول في قاعدة البيانات تنتهي بـ `_halalas` (مثل `amount_halalas`, `founding_paid_halalas`) |
| **العرض بالريال** | التحويل للعرض فقط عبر `fromHalalas(halalas)` = `halalas / 100` |
| **الإدخال بالريال** | التحويل للتخزين عبر `toHalalas(riyal)` = `Math.round(riyal * 100)` |
| **الدقة المطلقة** | لا يسمح بأي خسارة هللة واحدة في التوزيع أو الحساب |
| **العمليات الذرية** | كل عملية مالية (دفعة، مصروف، صرف معونة، قطة) تتم في Transaction واحد |

---

## 2. دوال التحويل الأساسية (Conversion Functions)

```typescript
// src/utils/formatters.ts

// تحويل ريال → هللة (مع التقريب الصحيح)
export function toHalalas(sar: number): number {
  const n = Number(sar);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100);
}

// تحويل هللة → ريال (للعرض)
export function fromHalalas(halalas: number): number {
  if (!Number.isFinite(halalas)) return 0;
  return Math.round(halalas) / 100;
}

// جمع مبالغ بالهللة (تجنب أخطاء الطفو)
export function addCurrency(...amounts: number[]): number {
  return amounts.reduce((sum, val) => sum + Math.round(val), 0);
}

// طرح مبالغ بالهللة
export function subtractCurrency(minuend: number, subtrahend: number): number {
  return Math.round(minuend) - Math.round(subtrahend);
}
```

---

## 3. الاشتراكات السنوية (Yearly Subscriptions)

### 3.1 إعدادات السنة المالية (YearConfig)
```typescript
interface YearConfig {
  year: number;           // السنة المالية (مثال: 2024)
  foundingFee: number;    // رسوم التأسيس بالريال (مثال: 500)
  monthlyFee: number;     // الاشتراك الشهري بالريال (مثال: 100)
  monthsCount: number;    // عدد الأشهر (افتراضي: 12)
}
```

### 3.2 هيكل مستحقات العضو (Member Dues)
لكل عضو في كل سنة مالية، يتم إنشاء مستحقات من نوعين:

| النوع | الوصف | المبلغ المستحق | مفتاح الشهر |
|-------|-------|--------------|-------------|
| `founding` | رسوم التأسيس | `foundingFee` | `null` |
| `monthly` | اشتراك شهري | `monthlyFee` | `0` إلى `monthsCount-1` |

**ملاحظة:** الأشهر مفهرسة من 0 (يناير = 0، ديسمبر = 11)

### 3.3 حالات المستحقات (Due Status)
| الحالة | المعنى | الشرط |
|--------|--------|--------|
| `upcoming` | قادم (لم يحن موعده) | تاريخ الاستحقاق في المستقبل |
| `unpaid` | غير مسدد | مستحق بالكامل، لم يتم دفع شيء |
| `partial` | مدفوع جزئياً | تم دفع جزء، والباقي > 0 |
| `paid` | مسدد بالكامل | المبلغ المتبقي = 0 |
| `overdue` | متأخر | تاريخ الاستحقاق مرّ والمبلغ المتبقي > 0 |

---

## 4. إنشاء المستحقات (Dues Creation)

### 4.1 القاعدة: إنشاء المستحقات لسنة مالية
```typescript
// يتم استدعاؤها مرة واحدة لكل سنة مالية
async function createDuesForYear(year: number): Promise<{ created: number; skipped: number }> {
  // 1. جلب إعدادات السنة
  const yearConfig = await getYearConfig(year);
  
  // 2. جلب الأعضاء النشطين المؤهلين
  const members = await getActiveMembersForYear(year);
  
  // 3. لكل عضو، إنشاء مستحقات إذا لم تكن موجودة
  for (const member of members) {
    // أ. مستحق التأسيس (واحد فقط)
    await createDueIfNotExists({
      memberId: member.id,
      year,
      type: 'founding',
      amountDue: yearConfig.foundingFee,
      monthKey: null
    });
    
    // ب. مستحقات شهرية (monthsCount مستحق)
    for (let month = 0; month < yearConfig.monthsCount; month++) {
      await createDueIfNotExists({
        memberId: member.id,
        year,
        type: 'monthly',
        amountDue: yearConfig.monthlyFee,
        monthKey: month
      });
    }
  }
}
```

### 4.2 منع التكرار
- يتم التحقق من وجود المستحق قبل الإنشاء (`dueId` = `${memberId}_${year}_${type}_${monthKey}`)
- إذا وجد، يتم تخطي العضو (skipped)
- لا يتم تعديل المستحقات الموجودة أبداً

---

## 5. تسجيل المدفوعات (Payment Recording)

### 5.1 هيكل الدفعة (PaymentRecord)
```typescript
interface PaymentRecord {
  id: string;
  memberId: string;
  year: number;
  allocatedToFounding: number;      // بالريال - مخصص للتأسيس
  allocatedMonthIndices: number[];  // مصفوفة مفاتيح الأشهر المدفوعة (0-11)
  amount: number;                   // إجمالي المبلغ بالريال
  paymentMethod: 'cash' | 'transfer' | 'check';
  date: string;                     // YYYY-MM-DD
  status: 'completed' | 'partial' | 'reversed';
  idempotencyKey: string;           // مفتاح منع التكرار
}
```

### 5.2 خوارزمية التخصيص (Allocation Algorithm)
عند تسجيل دفعة، يتم توزيع المبلغ بالترتيب التالي:

```typescript
function allocatePayment(
  paymentAmount: number,           // بالهللة
  foundingRemaining: number,       // بالهللة
  monthlyRemaining: number[],      // مصفوفة 12 عنصر بالهللة
  selectedMonths: number[],        // الأشهر التي اختارها المستخدم
  foundingSelected: boolean        // هل اختار المستخدم التأسيس؟
): { foundingAllocated: number; monthlyAllocated: number[] } {
  
  let remaining = paymentAmount;
  let foundingAllocated = 0;
  const monthlyAllocated = new Array(12).fill(0);
  
  // 1. التأسيس أولاً (إذا اختره المستخدم وبه متبقي)
  if (foundingSelected && foundingRemaining > 0) {
    foundingAllocated = Math.min(remaining, foundingRemaining);
    remaining -= foundingAllocated;
  }
  
  // 2. الأشهر المختارة بالترتيب
  for (const monthIdx of selectedMonths) {
    if (remaining <= 0) break;
    const monthRemaining = monthlyRemaining[monthIdx];
    if (monthRemaining > 0) {
      const allocated = Math.min(remaining, monthRemaining);
      monthlyAllocated[monthIdx] = allocated;
      remaining -= allocated;
    }
  }
  
  // 3. أي مبلغ متبقي = خطأ (تم التحقق منه مسبقاً في الواجهة)
  return { foundingAllocated, monthlyAllocated };
}
```

### 5.3 العملية الذرية (Atomic Payment Transaction)
```typescript
async function recordPaymentAtomic(paymentData): Promise<{paymentId, cashTransactionId}> {
  return await runTransaction(db, async (transaction) => {
    // 1. التحقق من مفتاح منع التكرار
    const idempotencyRef = doc(db, 'payments_idempotency', paymentData.idempotencyKey);
    const existing = await transaction.get(idempotencyRef);
    if (existing.exists) throw new Error('IDEMPOTENCY_VIOLATION');
    
    // 2. جلب المستحقات الحالية للعضو والسنة
    const dues = await getMemberDuesForYear(paymentData.memberId, paymentData.year);
    
    // 3. حساب التخصيص
    const allocation = allocatePayment(...);
    
    // 4. تحديث المستحقات
    for (const due of dues) {
      if (due.type === 'founding' && allocation.foundingAllocated > 0) {
        due.amountPaid += allocation.foundingAllocated;
        due.amountRemaining = due.amountDue - due.amountPaid;
        due.status = calculateDueStatus(due);
        transaction.update(due.ref, due.toUpdateObject());
      }
      if (due.type === 'monthly' && allocation.monthlyAllocated[due.monthKey] > 0) {
        const allocated = allocation.monthlyAllocated[due.monthKey];
        due.amountPaid += allocated;
        due.amountRemaining = due.amountDue - due.amountPaid;
        due.status = calculateDueStatus(due);
        transaction.update(due.ref, due.toUpdateObject());
      }
    }
    
    // 5. إنشاء سجل الدفعة
    const paymentRef = doc(collection(db, 'payments'));
    transaction.set(paymentRef, { ...paymentData, allocation, createdAt: serverTimestamp() });
    
    // 6. إنشاء حركة نقدية (دخل)
    const cashTxRef = doc(collection(db, 'cash_transactions'));
    transaction.set(cashTxRef, {
      direction: 'income',
      category: 'subscription',
      amountHalalas: toHalalas(paymentData.amount),
      date: paymentData.date,
      year: paymentData.year,
      memberId: paymentData.memberId,
      sourceType: 'subscription',
      sourceId: paymentRef.id,
      description: `سداد اشتراك - ${paymentData.memberName}`,
      runningBalanceHalalas: await calculateNextRunningBalance(transaction, toHalalas(paymentData.amount), 'income'),
      idempotencyKey: paymentData.idempotencyKey,
      recordedBy: currentUser.name,
    });
    
    // 7. تسجيل مفتاح منع التكرار
    transaction.set(idempotencyRef, { paymentId: paymentRef.id, createdAt: serverTimestamp() });
    
    return { paymentId: paymentRef.id, cashTransactionId: cashTxRef.id };
  });
}
```

---

## 6. المتأخرات (Overdue Calculation)

### 6.1 تعريف المتأخرات
المتأخرات = مجموع `amountRemaining` لجميع مستحقات العضو حيث:
- `status` في `['unpaid', 'partial', 'overdue']`
- وتاريخ الاستحقاق مرّ (للأشهر: نهاية الشهر، للتأسيس: بداية السنة)

### 6.2 استعلام المتأخرات
```typescript
async function getOverdueDues(filters): Promise<OverdueSummary[]> {
  const dues = await getAllDues();
  
  return dues
    .filter(d => d.amountRemaining > 0)
    .filter(d => d.status !== 'paid' && d.status !== 'upcoming')
    .filter(d => isPastDueDate(d))
    .groupBy(d => d.memberId)
    .map(group => ({
      memberId: group.key,
      memberName: group.first.memberName,
      groupId: group.first.groupId,
      groupName: group.first.groupName,
      foundingRemaining: group.filter(d => d.type === 'founding').sum(d => d.amountRemaining),
      monthlyRemaining: group.filter(d => d.type === 'monthly').sum(d => d.amountRemaining),
      totalRemaining: group.sum(d => d.amountRemaining),
      overdueMonths: group.filter(d => d.type === 'monthly' && d.status === 'overdue').count(),
    }));
}
```

---

## 7. القطات (Qittat Calculations)

### 7.1 التوزيع المتساوي (Equal Distribution)
```typescript
// src/utils/formatters.ts
export function distributeAmountExactly(
  totalAmount: number,    // بالريال
  participantCount: number
): number[] {
  const totalHalalas = toHalalas(totalAmount);
  const baseShare = Math.floor(totalHalalas / participantCount);
  const remainder = totalHalalas % participantCount;
  
  // توزيع الباقي (الهللات الزائدة) على أول المشاركين
  return Array.from({ length: participantCount }, (_, i) => {
    const share = baseShare + (i < remainder ? 1 : 0);
    return fromHalalas(share);
  });
}
```

**مثال:** 700 ريال ÷ 7 أشخاص = 100 ريال لكل شخص (دقيق)
**مثال مع باقي:** 1000 ريال ÷ 3 أشخاص = 333.34، 333.33، 333.33 ريال

### 7.2 التحقق من التوزيع المخصص
```typescript
function validateCustomDistribution(
  shares: number[],       // بالريال
  totalAmount: number     // بالريال
): { valid: boolean; difference: number } {
  const sumHalalas = shares.reduce((sum, s) => sum + toHalalas(s), 0);
  const totalHalalas = toHalalas(totalAmount);
  return {
    valid: sumHalalas === totalHalalas,
    difference: fromHalalas(sumHalalas - totalHalalas)
  };
}
```

### 7.3 فصل القطات عن الاشتراكات (مهم جداً)
| الجانب | الاشتراكات | القطات |
|--------|------------|--------|
| الغرض | رسوم عضوية دورية | مشاركة مالية جماعية لمرة واحدة |
| الدورية | سنوية/شهرية | لمرة واحدة |
| الإلزام | إلزامي على جميع الأعضاء | اختياري للمشاركين |
| الحساب | يعتمد على سنة مالية | مستقل عن السنوات المالية |
| الرصيد | يدخل في رصيد الاشتراكات | **لا يدخل** في رصيد الصندوق العام إلا عند القبض الفعلي |
| المصروف | لا يصرف منها | يصرف عند اكتمال التحصيل (إذا مر بالصندوق) |

---

## 8. معونة الزواج (Marriage Aid)

### 8.1 الهيكل
```typescript
interface MarriageAid {
  memberId: string;
  amount: number;              // بالريال
  dueDate: string;             // YYYY-MM-DD
  status: 'مستحقة' | 'قيد الانتظار' | 'تم الصرف' | 'ملغية';
  disbursementDate?: string;   // عند الصرف
  cashTransactionId?: string;  // ربط بحركة نقدية عند الصرف
}
```

### 8.2 قاعدة الصرف (Disbursement Rule)
- **لا خصم من الرصيد عند إنشاء المعونة** (مجرد التزام نظري)
- **الخصم الفعلي عند الصرف فقط** عبر عملية ذرية:
  1. تحديث الحالة إلى `تم الصرف`
  2. تسجيل `disbursementDate`
  3. إنشاء حركة نقدية (خارج) مربوطة بالمعونة
  4. تحديث الرصيد الجاري

---

## 9. المصروفات (Expenses)

### 9.1 رقم العملية (Operation Number)
`EXP-YYYY-NNNNNN` حيث:
- `YYYY`: السنة
- `NNNNNN`: تسلسل 6 أرقام (يبدأ من 000001 كل سنة)

### 9.2 الرصيد الجاري (Running Balance)
```typescript
interface Expense {
  balanceBefore: number;   // رصيد الصندوق قبل المصروف
  balanceAfter: number;    // رصيد الصندوق بعد المصروف (= balanceBefore - amount)
}
```

### 9.3 العملية الذرية للمصروف
```typescript
async function createExpenseWithCashTransaction(expenseData): Promise<Expense> {
  return await runTransaction(db, async (transaction) => {
    // 1. جلب آخر رصيد
    const lastBalance = await getLastCashBalance(transaction);
    
    // 2. حساب الرصيد الجديد
    const balanceBefore = lastBalance;
    const balanceAfter = subtractCurrency(balanceBefore, expenseData.amount);
    
    // 3. التحقق من الرصيد الكافي (تحذير فقط، لا منع)
    if (balanceAfter < 0) {
      // تسجيل تحذير في Audit Log
    }
    
    // 3. إنشاء المصروف
    const expenseRef = doc(collection(db, 'expenses'));
    transaction.set(expenseRef, {
      ...expenseData,
      balanceBefore,
      balanceAfter,
      operationNumber: generateOperationNumber(expenseData.year),
    });
    
    // 4. إنشاء حركة نقدية (خارج)
    const cashTxRef = doc(collection(db, 'cash_transactions'));
    transaction.set(cashTxRef, {
      direction: 'expense',
      category: 'general_expense',
      amountHalalas: toHalalas(expenseData.amount),
      date: expenseData.date,
      year: expenseData.year,
      sourceType: 'general_expense',
      sourceId: expenseRef.id,
      description: `مصروف: ${expenseData.title}`,
      runningBalanceHalalas: toHalalas(balanceAfter),
      recordedBy: currentUser.name,
    });
    
    return { ...expenseData, balanceBefore, balanceAfter };
  });
}
```

---

## 10. دفتر الحركات النقدية (Cash Ledger)

### 10.1 هيكل الحركة النقدية
```typescript
interface CashTransaction {
  direction: 'income' | 'expense';
  category: 'subscription' | 'general_expense' | 'marriage_aid' | 'qitta' | 'other';
  amountHalalas: number;        // المبلغ بالهللة (موجب دائماً)
  runningBalanceHalalas: number; // الرصيد الجاري بعد الحركة
  sourceType: string;           // نوع العملية المصدرة
  sourceId: string;             // معرف العملية المصدرة
  date: string;                 // YYYY-MM-DD
  year: number;                 // سنة مالية
  memberId?: string;            // للعمليات المرتبطة بعضو
  groupId?: string;             // للعمليات المرتبطة بمجموعة
}
```

### 10.2 معادلة الرصيد (Balance Equation)
```
الرصيد الحالي = إجمالي الإيرادات (income) - إجمالي المصروفات (expense)
             = Σ(amountHalalas where direction='income') - Σ(amountHalalas where direction='expense')
             = runningBalanceHalalas của آخر حركة في الدفتر
```

### 10.3 قاعدة الربط الإلزامي (Mandatory Source Linking)
| عملية المصدر | sourceType | sourceId | يتم إنشاء حركة نقدية؟ |
|--------------|------------|----------|---------------------|
| تسجيل دفعة اشتراك | `subscription` | `paymentId` | ✅ دخل |
| تسجيل مصروف | `general_expense` | `expenseId` | ✅ خارج |
| صرف معونة زواج | `marriage_aid` | `marriageAidId` | ✅ خارج |
| تسجيل مساهمة قطة | `qitta` | `qittaId` | ✅ دخل (عند القبض الفعلي) |
| صرف قطة | `qitta` | `qittaId` | ✅ خارج (عند الصرف الفعلي) |
| حركة يدوية (مدير) | `other` | `manual_${timestamp}` | ✅ حسب النوع |

**قاعدة:** لا توجد حركة نقدية بدون `sourceType` و `sourceId` صحيحين

---

## 11. المفاتيح المؤمنة (Idempotency Keys)

### 11.1 الاستخدام
كل عملية مالية كتابية تتطلب `idempotencyKey` فريد:
- `payment_${memberId}_${year}_${date}_${amount}_${random}`
- `expense_${title}_${date}_${amount}_${random}`
- `marriage_aid_disbursement_${aidId}_${date}`
- `qitta_payment_${qittaId}_${memberId}_${date}_${amount}`

### 11.2 آلية المنع
```typescript
// قبل أي عملية كتابة مالية
const existing = await checkIdempotency(idempotencyKey);
if (existing.exists) {
  throw new Error(`DUPLICATE_OPERATION: ${existing.existingId}`);
}
// تسجيل المفتاح
await setIdempotencyKey(idempotencyKey, operationId);
```

---

## 12. الفئات المالية الثابتة (Fixed Categories)

### 12.1 فئات المصروفات (Expense Categories)
1. **ضيافة** - وجبات، ضيوف، مناسبات
2. **مساعدات عاجلة** - حالات طارئة للأعضاء
3. **تشغيل** - إيجار، كهرباء، ماء، صيانة مقر
4. **صيانة** - إصلاحات، تجديدات
5. **دعم أسري** - مساعدات عائلية غير معونة الزواج
6. **أخرى** - ما لا يندرج تحت أعلاه

### 12.2 فئات الحركات النقدية (Cash Transaction Categories)
1. **اشتراكات** - إيرادات الاشتراكات والرسوم
2. **مصروفات عامة** - جميع المصروفات التشغيلية
3. **معونة زواج** - صرف معونات الزواج
4. **قطات** - حركات القطات (قبض/صرف)
5. **أخرى** - حركات يدوية غير مصنفة

---

## 13. التقارير المالية (Financial Reports Calculations)

### 13.1 كشف حساب العضو (Member Statement)
```
إجمالي المستحقات = تأسيس + (اشتراك شهري × عدد الأشهر)
إجمالي المدفوعات = مجموع دفعات العضو
إجمالي المتبقي = إجمالي المستحقات - إجمالي المدفوعات
تفصيل الأشهر = لكل شهر: مستحق / مدفوع / متبقي / حالة
القطات = قائمة القطات التي يشارك فيها العضو مع المبالغ
معونة الزواج = المعونات المسجلة للعضو
```

### 13.2 التقرير الشامل للصندوق (Fund Summary)
```
إجمالي الأعضاء النشطين
إجمالي رسوم التأسيس المستحقة
إجمالي الاشتراكات الشهرية المستحقة
إجمالي المبالغ المحصلة (إيرادات)
إجمالي المصروفات المنصرفة
رصيد الصندوق الحالي
إجمالي المتأخرات
حالة القطات (نشطة/مكتملة/ملغية)
معونات الزواج (مستحقة/مصروفة)
```

---

## 14. قواعد حماية البيانات المالية (Data Integrity Rules)

| القاعدة | الوصف |
|----------|-------|
| **لا تعديل للماضي** | لا يمكن تعديل سنة مالية سابقة بعد إغلاقها |
| **لا حذف حركات نقدية** | الحركات النقدية غير قابلة للحذف، فقط العكس عبر عملية معاكسة |
| **مفاتيح منع التكرار** | إلزامية على كل عملية مالية كتابية |
| **رصيد جاري متسلسل** | كل حركة نقدية تحمل `runningBalanceHalalas` المحسوب من سابقتها |
| **ربط ثنائي الاتجاه** | كل دفعة ↔ حركة نقدية، كل مصروف ↔ حركة نقدية، كل صرف معونة ↔ حركة نقدية |
| **عدم السلبية للرصيد** | تحذير فقط، لا منع (الصندوق قد يكون مديناً مؤقتاً) |
| **تدقيق شامل** | كل عملية مالية تسجل في `audit_logs` مع التفاصيل الكاملة |

---

## 15. مصطلحات الحساب الموحدة (Glossary)

| المصطلح | التعريف | الوحدة |
|----------|---------|--------|
| `foundingFee` | رسوم التأسيس السنوية | ريال |
| `monthlyFee` | الاشتراك الشهري | ريال/شهر |
| `monthsCount` | عدد أشهر الدورة المالية | عدد (افتراضي 12) |
| `amountDue` | المستحق بالكامل | هللة |
| `amountPaid` | المدفوع حتى الآن | هللة |
| `amountRemaining` | المتبقي للسداد | هللة |
| `runningBalance` | الرصيد الجاري للصندوق | هللة |
| `allocatedToFounding` | المبلغ المخصص للتأسيس من دفعة | هللة |
| `allocatedMonthIndices` | مفاتيح الأشهر المخصصة من دفعة | مصفوفة أرقام (0-11) |
| `shareAmount` | حصة المشارك في القطة | هللة |

---

**ملاحظة هامة:** جميع المعادلات أعلاه مُطبقة في الكود الفعلي في:
- `src/utils/formatters.ts` - دوال التحويل والحساب الأساسية
- `src/services/firestore.ts` - العمليات الذرية (Transactions)
- `functions/src/dataOperations.ts` - دوال السحابة المحمية
- `src/pages/*` - منطق الواجهة والتحقق

أي تعديل على القواعد المالية يجب أن يتم في هذه الملفات بالتزامن مع تحديث هذا المستند.