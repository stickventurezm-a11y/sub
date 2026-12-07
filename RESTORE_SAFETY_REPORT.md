# RESTORE_SAFETY_REPORT.md

## Restore Safety Mechanisms & Conflict Resolution

**Date:** 2026-11-28  
**Project:** Supervision Fund (صندوق الإشراف - ذوي محسن)  

---

## 1. Safety Philosophy

The restore system follows a **defense-in-depth** approach with multiple safety layers:

1. **Preview Before Commit** - Never write without showing what will change
2. **Mode-Based Safety** - Three modes from safest to most dangerous
3. **Atomic Batches** - All-or-nothing writes per collection
4. **Idempotency Preservation** - Financial deduplication keys never compromised
5. **Explicit Confirmation** - Double confirmation for destructive operations
5. **Audit Trail** - Every operation logged with details

---

## 2. Restore Modes - Detailed Comparison

### Mode 1: Missing Only (الإضافة الناقصة فقط) - DEFAULT & SAFEST

| Aspect | Behavior |
|--------|----------|
| **Adds** | Documents in backup but not in current DB |
| **Updates** | Never |
| **Deletes** | Never |
| **Current-only docs** | Preserved untouched |
| **Use Case** | Disaster recovery, new device, partial data loss |
| **Risk Level** | 🟢 **Minimal** - Cannot lose data |

**Algorithm:**
```javascript
for each backupDoc:
  if currentDoc not exists:
    write backupDoc (restored++)
  else:
    skip (skipped++)
```

---

### Mode 2: Update Existing (تحديث الموجودة وإضافة الناقصة)

| Aspect | Behavior |
|--------|----------|
| **Adds** | Documents in backup but not in current DB |
| **Updates** | Documents where backup ≠ current (field-level) |
| **Deletes** | Never |
| **Current-only docs** | Preserved untouched |
| **Use Case** | Sync from older backup, correct drifted data |
| **Risk Level** | 🟡 **Medium** - May overwrite recent changes |

**Algorithm:**
```javascript
for each backupDoc:
  if currentDoc not exists:
    write backupDoc (restored++)
  else if backupDoc ≠ currentDoc:
    write backupDoc with merge:true (updated++)
  else:
    skip (skipped++)
```

**Conflict Detection:**
- Compares JSON stringify of entire document
- On difference: identifies specific conflicting fields
- Shows in preview: `{ id, field, currentValue, backupValue }`

---

### Mode 3: Full Snapshot (استعادة كاملة - صورة مطابقة) - MOST DANGEROUS

| Aspect | Behavior |
|--------|----------|
| **Adds** | Documents in backup but not in current DB |
| **Updates** | All documents in backup (overwrite) |
| **Deletes** | Documents in current DB but NOT in backup |
| **Current-only docs** | **DELETED** |
| **Use Case** | Point-in-time recovery, migration, ransomware recovery |
| **Risk Level** | 🔴 **Critical** - **Data loss possible** |

**Algorithm:**
```javascript
// Phase 1: Write all backup docs
for each backupDoc:
  if currentDoc not exists: restored++
  else if backupDoc ≠ currentDoc: updated++
  else: skipped++
  write backupDoc (merge: false - full overwrite)

// Phase 2: Delete extras
for each currentDoc:
  if backupDoc not exists:
    delete currentDoc (deleted++)
```

**Safety Gates for Full Snapshot:**
1. ⚠️ **Warning banner** in mode selector
2. ⚠️ **Red "Confirm Full Snapshot" button** (not normal blue)
3. ⚠️ **Preview shows delete count** prominently
4. ⚠️ **Explicit warning text**: "سيحذف المستندات الحالية غير الموجودة في النسخة"
5. ⚠️ **Requires current backup taken first** (enforced in UI)

---

## 3. Preview System - What If Analysis

Before any restore, the system generates a **RestorePreview** showing:

### Per-Collection Statistics
| Metric | Source |
|--------|--------|
| `backupCount` | Documents in backup file |
| `currentCount` | Documents currently in Firestore |
| `toAdd` | Missing in current |
| `toUpdate` | Different from current |
| `toDelete` | Extra in current (full snapshot only) |
| `conflicts[]` | Field-level differences |

### Conflict Details
```typescript
interface Conflict {
  id: string;           // Document ID
  field: string;        // Field name (e.g., "amount_halalas")
  current: any;         // Current value in DB
  backup: any;          // Value in backup
}
```

### Global Summary
- `totalToAdd` - Sum across all collections
- `totalToUpdate` - Sum across all collections
- `totalToDelete` - Sum across all collections (full snapshot)
- `warnings[]` - Human-readable alerts

---

## 4. Financial Data Protection - Critical Safeguards

### 4.1 Idempotency Keys - NEVER Modified

| Collection | Key Field | Protection |
|------------|-----------|------------|
| `payments` | `idempotency_key` | Preserved exactly; used as dedup key |
| `cash_transactions` | `idempotency_key` | Preserved exactly; used as dedup key |
| `financial_transactions` | Document ID | Document ID = idempotency_key |

**On Restore:** These fields are copied verbatim. No transformation, no regeneration.

### 4.2 Monetary Values - Integer Halalas Preserved

All amounts stored as integers (halalas = 1/100 SAR):
- No floating-point conversion
- No rounding during restore
- Direct integer copy

### 4.3 Source Links - Preserved Exactly

| Link | Fields | Protection |
|------|--------|------------|
| Payment → Cash Tx | `payments.idempotency_key` ↔ `cash_transactions.idempotency_key` | Both keys preserved |
| Expense → Cash Tx | `expenses.cash_transaction_id` | UUID preserved |
| Marriage Aid → Cash Tx | `marriage_aids.cash_transaction_id` | UUID preserved |

### 4.4 Document IDs - Primary Keys Preserved

**ALL document IDs preserved** because:
- Foreign keys reference them
- `member_directory` uses same ID as `members`
- `financial_transactions` uses idempotency key as ID
- `counters/members_serial` must keep ID

---

## 5. Relationship Integrity - Restore Order

Collections restored in dependency order:

```
1. fund_settings (independent)
2. groups (independent)
3. year_configs (independent)
4. system_users (→ groups)
5. members (→ groups)
6. member_directory (1:1 with members)
7. member_subscriptions (→ members, year_configs)
8. dues (→ members, groups, year_configs)
9. payments (→ members, groups, dues)
10. cash_transactions (→ members, groups, payments/expenses/marriage_aids)
11. financial_transactions (→ payments, cash_transactions)
12. qittat (→ members)
13. marriage_aids (→ members, cash_transactions)
14. expenses (→ cash_transactions)
15. audit_logs (→ system_users)
16. counters (independent)
```

**Batch Commit:** 400 operations per batch (Firestore limit 500)

---

## 6. Error Handling & Rollback

### 6.1 Per-Batch Atomicity
- Each batch (400 ops) commits atomically
- Failure rolls back only that batch
- Previous batches remain committed

### 6.2 Partial Failure Handling
```typescript
try {
  for each collection:
    process in batches of 400
    commit batch
} catch (error) {
  // Log error
  // Return partial result with error details
  // Already-committed batches remain
}
```

### 6.3 Result Reporting
```typescript
interface RestoreResult {
  success: boolean;
  restored: number;    // New documents added
  updated: number;     // Existing documents modified
  skipped: number;     // Unchanged documents
  deleted: number;     // Documents removed (full snapshot)
  errors: string[];    // Error messages
  details: string[];   // Per-operation log
}
```

---

## 7. Network Interruption Resilience

| Scenario | Handling |
|----------|----------|
| Offline during backup creation | Fails with clear error; no partial file |
| Offline during file select | No operation started |
| Offline during verify/preview | Fails with error; no DB changes |
| Offline during restore commit | Partial batches committed; result shows progress |
| Retry after interruption | Safe to re-run; idempotency keys prevent duplicates |

**Note:** Full snapshot mode after interruption may leave DB in mixed state. Recommendation: re-run full snapshot or manually clean.

---

## 8. Security Gates

### 8.1 Permission Enforcement
- UI only renders for Fund Manager
- All Firestore operations require `isFundManager()` via security rules
- Group Leader/Qitta Manager: 403 on any operation

### 8.2 Data Validation
- Backup file version check (must be v1)
- Manifest schema validation
- Integrity hash verification before decrypt
- Decryption authentication (GCM tag) - fails on wrong password

### 8.3 Secrets Protection
- Password never logged, never in console
- Password never stored in backup file
- Salt/IV/ciphertext only in file
- No Firebase Auth tokens, password hashes, or server keys in backup

---

## 9. Testing Scenarios - Safety Verification

| Scenario | Expected Behavior |
|----------|-------------------|
| Restore missing-only on empty DB | All docs added |
| Restore missing-only on identical DB | All skipped |
| Restore update-existing with conflicts | Conflicts shown, user confirms |
| Restore full-snapshot with extra docs | Extra docs deleted |
| Wrong password | Decryption fails, no DB access |
| Corrupted file | Integrity check fails, no DB access |
| Network fails mid-restore | Partial commit, result shows progress |
| Retry same restore | Idempotency prevents duplicates |
| Restore with subset of collections | Only selected collections affected |

---

## 10. Operational Checklist for Full Snapshot

Before executing Full Snapshot restore:

- [ ] Current backup created and downloaded successfully
- [ ] Backup file verified on separate device
- [ ] Preview reviewed: delete count understood
- [ ] All stakeholders notified
- [ ] Maintenance window scheduled
- [ ] Rollback plan documented (restore from current backup)
- [ ] Fund Manager explicit confirmation recorded

---

*This document defines the safety contract for the restore system. Any changes to restore behavior must update this document and pass all safety tests.*