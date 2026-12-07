# BACKUP_INVENTORY.md

## Backup Inventory - Collections, Fields & Relationships

**Date:** 2026-11-28  
**Project:** Supervision Fund (صندوق الإشراف - ذوي محسن)  

---

## 1. Collections Included in Backup

### 1.1 fund_settings (1 document)
**Document ID:** `default`
**Fields:**
- `fund_name` (string) - اسم الصندوق
- `sub_name` (string) - الاسم الفرعي
- `currency` (string) - العملة
- `city` (string) - المدينة
- `notify_on_payment` (boolean)
- `notify_on_overdue` (boolean)
- `notify_on_marriage_aid` (boolean)
- `monthly_reminder_day` (number)
- `compact_tables` (boolean)

**Dependencies:** None (root config)

---

### 1.2 groups (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `name` (string) - اسم المجموعة
- `leader_id` (string) - معرف الرئيس (مرجع لـ members)
- `leader_user_id` (string) - معرف المستخدم للرئيس (مرجع لـ system_users)
- `leader_name` (string) - اسم الرئيس
- `description` (string)
- `created_at` (timestamp)
- `baseMemberCount` (number, computed)

**Dependencies:** Referenced by members, member_directory, users, payments, dues, qittat

---

### 1.3 year_configs (N documents)
**Document ID:** String year (e.g., "2024")
**Fields:**
- `year` (number)
- `founding_fee` (number, halalas)
- `monthly_fee` (number, halalas)
- `months_count` (number, default 12)

**Dependencies:** Referenced by dues, subscriptions, payments

---

### 1.4 members (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `serial` (number) - الرقم التسلسلي (من counter)
- `name` (string) - الاسم الكامل
- `national_id` (string) - رقم الهوية (محفوظ كنص مع الأصفار)
- `birth_date` (string, YYYY-MM-DD)
- `group_id` (string) - مرجع للمجموعة
- `group_name` (string) - اسم المجموعة (مكرر للراحة)
- `join_date` (string, YYYY-MM-DD)
- `member_status` (string: 'نشط' | 'موقوف')
- `subscription_status` (string: 'مسدد' | 'متأخر' | 'مسدد جزئياً')
- `phone` (string)
- `created_at` (timestamp)

**Dependencies:** 
- Referenced by: member_directory, member_subscriptions, dues, payments, cash_transactions, qittat participants, marriage_aids
- References: groups (group_id)

---

### 1.5 member_directory (N documents)
**Document ID:** Same as member ID (1:1 mapping)
**Fields:**
- `name` (string)
- `group_id` (string)
- `group_name` (string)
- `member_status` (string)
- `updated_at` (timestamp)

**Purpose:** Lightweight directory for qitta managers
**Dependencies:** Synced with members collection

---

### 1.6 system_users (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `name` (string)
- `username` (string, lowercase)
- `role` (string: 'مدير الصندوق' | 'رئيس المجموعة' | 'مسؤول القطات')
- `group_id` (string, nullable) - للمدراء: null
- `group_name` (string)
- `permissions` (array of PageId)
- `status` (string: 'نشط' | 'معطل')
- `created_at` (timestamp)
- `password_hash` (string) - **EXCLUDED from backup**

**Dependencies:** Referenced by groups (leader_user_id)

**Security Note:** Password hashes are intentionally excluded. Firebase Auth accounts need separate recovery.

---

### 1.7 member_subscriptions (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `member_id` (string)
- `year` (number)
- `founding_status` (string: 'paid' | 'overdue' | 'partial')
- `founding_paid_amount` (number)
- `months` (array[12] of MonthCellStatus)
- `month_paid_amounts` (array[12] of numbers)

**Dependencies:** References members, year_configs

---

### 1.8 dues (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `member_id` (string)
- `member_name` (string)
- `national_id` (string)
- `group_id` (string)
- `group_name` (string)
- `year` (number)
- `type` (string: 'founding' | 'monthly')
- `month_key` (number, null for founding)
- `amount_due_halalas` (number)
- `amount_paid_halalas` (number)
- `amount_remaining_halalas` (number)
- `status` (string: 'paid' | 'overdue' | 'partial' | 'upcoming')
- `created_at` (timestamp)
- `updated_at` (timestamp)

**Dependencies:** References members, groups, year_configs
**Critical:** Links to payments via payment records

---

### 1.9 payments (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `member_id` (string)
- `member_name` (string)
- `national_id` (string)
- `group_id` (string)
- `group_name` (string)
- `year` (number)
- `months_label` (string)
- `allocated_to_founding_halalas` (number)
- `allocated_month_indices` (array of numbers)
- `due_halalas_snapshot` (number)
- `amount_halalas` (number)
- `remaining_halalas_snapshot` (number)
- `payment_method` (string: 'تحويل بنكي' | 'نقدي' | 'شيك')
- `date` (string, YYYY-MM-DD)
- `status` (string: 'مكتمل' | 'مدفوع جزئياً')
- `notes` (string)
- `idempotency_key` (string) - **CRITICAL for deduplication**
- `created_at` (timestamp)

**Dependencies:** References members, groups, dues
**Critical:** `idempotency_key` must be preserved for duplicate prevention

---

### 1.10 cash_transactions (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `direction` (string: 'income' | 'expense')
- `category` (string: 'subscription' | 'general_expense' | 'marriage_aid' | 'qitta' | 'other')
- `amount_halalas` (number)
- `date` (string, YYYY-MM-DD)
- `year` (number)
- `member_id` (string, nullable)
- `member_name` (string, nullable)
- `group_id` (string, nullable)
- `group_name` (string, nullable)
- `source_type` (string)
- `source_id` (string) - **Links to payments/expenses/marriage_aids**
- `description` (string)
- `notes` (string)
- `recorded_by` (string)
- `idempotency_key` (string) - **CRITICAL for deduplication**
- `created_at` (timestamp)

**Dependencies:** Source of truth for fund balance
**Critical:** `idempotency_key` and `source_id` must be preserved

---

### 1.11 financial_transactions (N documents)
**Document ID:** idempotency_key (used as document ID)
**Fields:**
- `idempotency_key` (string)
- `type` (string: 'payment' | 'cash_transaction')
- `reference_id` (string)
- `created_at` (timestamp)

**Purpose:** Idempotency prevention for payments and cash transactions
**Critical:** Must be preserved exactly to prevent duplicate processing on restore

---

### 1.12 qittat (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `name` (string)
- `reason` (string)
- `description` (string)
- `created_at` (timestamp)
- `total_amount_halalas` (number)
- `distribution_mode` (string: 'equal' | 'custom')
- `status` (string: 'مكتملة' | 'قيد التحصيل' | 'جديدة')
- `participants` (array):
  - `member_id` (string)
  - `member_name` (string)
  - `share_amount_halalas` (number)
  - `paid_amount_halalas` (number)
  - `status` (string)

**Dependencies:** References members (participants)

---

### 1.13 marriage_aids (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `member_id` (string)
- `member_name` (string)
- `national_id` (string)
- `birth_date` (string)
- `amount_halalas` (number)
- `due_date` (string, YYYY-MM-DD)
- `disbursement_date` (string, nullable)
- `status` (string: 'مستحقة' | 'تم الصرف' | 'قيد الانتظار')
- `notes` (string)
- `cash_transaction_id` (string, nullable) - Links to cash_transactions
- `created_at` (timestamp)

**Dependencies:** References members, cash_transactions

---

### 1.14 expenses (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `operation_number` (string, e.g., "EXP-2024-123456")
- `year` (number)
- `title` (string)
- `reason` (string)
- `category` (string: 'ضيافة ومناسبات' | 'مساعدات عاجلة' | 'تشغيل وإدارة' | 'صيانة ومرافق' | 'دعم أسري')
- `amount_halalas` (number)
- `balance_before_halalas` (number)
- `balance_after_halalas` (number)
- `date` (string, YYYY-MM-DD)
- `recorded_by` (string)
- `notes` (string)
- `cash_transaction_id` (string, nullable) - Links to cash_transactions
- `created_at` (timestamp)

**Dependencies:** References cash_transactions

---

### 1.15 audit_logs (N documents)
**Document ID:** Auto-generated UUID
**Fields:**
- `action` (string)
- `performed_by_uid` (string)
- `performed_by_name` (string)
- `performed_by_role` (string)
- `target_user_id` (string, nullable)
- `target_entity_type` (string, nullable)
- `target_entity_id` (string, nullable)
- `details` (object)
- `timestamp` (timestamp)

**Dependencies:** References system_users (performed_by_uid)

---

### 1.16 counters (1 document)
**Document ID:** `members_serial`
**Fields:**
- `value` (number) - Last assigned serial number

**Purpose:** Ensures serial number continuity on restore

---

## 2. Excluded Collections/Data

| Collection/Field | Excluded | Reason |
|------------------|----------|--------|
| `sessions` | ✅ Complete | Active sessions - security risk |
| `system_users.password_hash` | ✅ Field only | Auth separate from Firestore |
| Firebase Auth users | ✅ Complete | Managed by Firebase Auth, not Firestore |
| `firestore.indexes.json` | ✅ Complete | Deployment artifact |
| Cloud Functions config | ✅ Complete | Server-side only |

---

## 3. Critical Relationships Preserved

| Relationship | From Collection | To Collection | Key Fields |
|--------------|----------------|---------------|------------|
| Member → Group | members | groups | `group_id` |
| Member → Directory | members | member_directory | Same document ID |
| Member → Subscriptions | members | member_subscriptions | `member_id` |
| Member → Dues | members | dues | `member_id` |
| Member → Payments | members | payments | `member_id` |
| Member → Cash Tx | members | cash_transactions | `member_id` |
| Member → Qitta | members | qittat.participants | `member_id` |
| Member → Marriage Aid | members | marriage_aids | `member_id` |
| Payment → Dues | payments | dues | `idempotency_key` / `member_id` + `year` |
| Payment → Cash Tx | payments | cash_transactions | `idempotency_key` / `source_id` |
| Expense → Cash Tx | expenses | cash_transactions | `cash_transaction_id` |
| Marriage Aid → Cash Tx | marriage_aids | cash_transactions | `cash_transaction_id` |
| Group → Leader | groups | system_users | `leader_user_id` |
| User → Group | system_users | groups | `group_id` |

---

## 4. Restore Order (Dependency-Aware)

The restore process follows this order to maintain referential integrity:

1. `fund_settings` (no dependencies)
2. `groups` (no dependencies)
3. `year_configs` (no dependencies)
4. `system_users` (references groups)
5. `members` (references groups)
6. `member_directory` (1:1 with members)
7. `member_subscriptions` (references members, year_configs)
8. `dues` (references members, groups, year_configs)
9. `payments` (references members, groups, dues)
10. `cash_transactions` (references members, groups, payments/expenses/marriage_aids)
11. `financial_transactions` (references payments, cash_transactions)
12. `qittat` (references members)
13. `marriage_aids` (references members, cash_transactions)
14. `expenses` (references cash_transactions)
15. `audit_logs` (references system_users)
16. `counters` (standalone)

---

## 5. Idempotency Keys - Critical for Financial Integrity

| Collection | Key Field | Purpose |
|------------|-----------|---------|
| payments | `idempotency_key` | Prevents duplicate payment recording |
| cash_transactions | `idempotency_key` | Prevents duplicate cash movements |
| financial_transactions | Document ID = `idempotency_key` | Central deduplication registry |

**On Restore:** These keys MUST be preserved exactly. Any modification would break duplicate prevention.

---

## 6. Monetary Values - Stored as Halalas (Integers)

All monetary amounts stored as integers representing halalas (1 SAR = 100 halalas):

| Collection | Halala Fields |
|------------|---------------|
| year_configs | `founding_fee`, `monthly_fee` |
| member_subscriptions | `founding_paid_amount`, `month_paid_amounts` |
| dues | `amount_due_halalas`, `amount_paid_halalas`, `amount_remaining_halalas` |
| payments | `allocated_to_founding_halalas`, `amount_halalas`, `due_halalas_snapshot`, `remaining_halalas_snapshot` |
| cash_transactions | `amount_halalas` |
| qittat | `total_amount_halalas`, `share_amount_halalas`, `paid_amount_halalas` |
| marriage_aids | `amount_halalas` |
| expenses | `amount_halalas`, `balance_before_halalas`, `balance_after_halalas` |

**On Restore:** Values must remain as integers. No floating-point conversion.

---

## 7. Document ID Preservation

**ALL document IDs are preserved during backup and restore.**

This is critical because:
- Relationships use document IDs as foreign keys
- `member_directory` uses same ID as `members`
- `counters/members_serial` must keep its ID
- `financial_transactions` uses idempotency key as document ID

---

## 8. Version & Schema Info

| Property | Value |
|----------|-------|
| Backup Format Version | 1.0.0 |
| Data Schema Version | 1.0.0 |
| File Extension | `.sfb` |
| Compression | fflate (zlib) |
| Encryption | AES-GCM-256 + PBKDF2 |

---

*This inventory serves as the authoritative reference for what is included in backups and how relationships are maintained.*