# MEMBER_IMPORT_DATA_VALIDATION.md

## Member Import Data Validation Rules & Error Handling

**Date:** 2026-11-28  
**Project:** Supervision Fund (صندوق الإشراف - ذوي محسن)  

---

## 1. Validation Overview

This document specifies all validation rules, error messages, and duplicate detection logic for the Official Members Import system.

---

## 2. Field Validation Rules

### 2.1 Name (الاسم)
| Rule | Error Message | Severity |
|------|---------------|----------|
| Required | "الاسم مطلوب" | Error |
| Non-empty after trim | "الاسم مطلوب" | Error |
| Max length | Not enforced (Firestore limit) | - |

### 2.2 National ID (رقم الهوية)
| Rule | Error Message | Severity |
|------|---------------|----------|
| Required | "رقم الهوية مطلوب" | Error |
| Non-empty after trim | "رقم الهوية مطلوب" | Error |
| **Preserved as string** | Leading zeros maintained | - |
| Unique in database | Skipped as duplicate | Duplicate |
| Unique in file | Skipped as duplicate | Duplicate |

**Important:** National ID is **never converted to number**. It is stored and compared as a string to preserve leading zeros (e.g., "0012345678").

### 2.3 Birth Date (تاريخ الميلاد)
| Rule | Error Message | Severity |
|------|---------------|----------|
| Required | "تاريخ الميلاد مطلوب وبتنسيق صحيح (YYYY-MM-DD)" | Error |
| Valid date format | "تنسيق تاريخ غير صحيح" | Error |
| Not future date | "تاريخ الميلاد لا يمكن أن يكون في المستقبل" | Error |
| Age ≥ 18 years | "العمر يجب أن يكون 18 سنة على الأقل" | Error |
| Age ≤ 100 years | "العمر يتجاوز الحد المسموح" | Error |

**Supported Input Formats:**
- `YYYY-MM-DD` (ISO) → `2000-01-15`
- `DD/MM/YYYY` → `15/01/2000`
- `DD-MM-YYYY` → `15-01-2000`
- `YYYY/MM/DD` → `2000/01/15`
- Excel serial date numbers → Auto-converted

**Output Format:** Always normalized to `YYYY-MM-DD`

### 2.4 Group ID (المجموعة)
| Rule | Error Message | Severity |
|------|---------------|----------|
| Required | "المجموعة غير موجودة" | Error |
| Must exist in groups collection | "المجموعة غير موجودة" | Error |
| Resolved to group_id (not name) | Internal | - |
| Group name auto-filled from group doc | Internal | - |

### 2.5 Group Name (اسم المجموعة) - Optional
| Rule | Behavior |
|------|----------|
| If provided and groupId missing | Used to lookup group by name |
| If both provided | groupId takes precedence |
| If neither provided | Validation error |

### 2.6 Member Status (حالة العضوية) - Optional
| Input | Normalized Value |
|-------|------------------|
| "نشط" | "نشط" |
| "موقوف" | "موقوف" |
| "مؤرشف" | "موقوف" |
| Empty/missing | "نشط" (default) |

### 2.7 Join Date (تاريخ الانضمام) - Optional
| Rule | Behavior |
|------|----------|
| Valid date | Parsed and normalized |
| Missing/empty | Defaults to today (`YYYY-MM-DD`) |
| Future date | Accepted (unlike birth date) |

---

## 3. Duplicate Detection Logic

### 3.1 Database-Level Duplicates (Checked in Backend)

| Key | Fields | Action |
|-----|--------|--------|
| National ID | `national_id` | Skip, report "مكرر (رقم الهوية)" |
| Name + Group | `name` + `group_id` | Skip, report "مكرر (الاسم+المجموعة)" |

### 3.2 File-Level Duplicates (Checked in Frontend)

| Key | Fields | Action |
|-----|--------|--------|
| National ID | `nationalId` | Skip, report "مكرر في الملف (رقم الهوية)" |
| Name + Group | `name` + `groupId` | Skip, report "مكرر في الملف (الاسم+المجموعة)" |

### 3.3 Duplicate Resolution Priority

1. Database national ID duplicate → Highest priority
2. Database name+group duplicate → Second priority
3. Within-file national ID duplicate → Third priority
4. Within-file name+group duplicate → Lowest priority

A row matching multiple duplicate criteria is reported once with the highest priority match.

---

## 4. Error Reporting Format

### 4.1 Validation Errors
```json
{
  "rowNumber": 5,
  "field": "birthDate",
  "message": "تاريخ الميلاد لا يمكن أن يكون في المستقبل",
  "value": "2030-01-01"
}
```

### 4.2 Duplicate Reports
```json
{
  "rowNumber": 10,
  "type": "nationalId",
  "existingValue": "1234567890",
  "existingIn": "database",
  "memberName": "أحمد محمد"
}
```

### 4.3 Result Summary
```json
{
  "imported": 15,
  "skipped": 3,
  "errors": ["صف 5: birthDate - تاريخ الميلاد لا يمكن أن يكون في المستقبل"],
  "details": [
    "تم الاستيراد: أحمد محمد (الرقم التسلسلي: 21)",
    "مكرر (رقم الهوية): محمد علي - 1234567890",
    "صف 5: birthDate - تاريخ الميلاد لا يمكن أن يكون في المستقبل"
  ]
}
```

---

## 5. Idempotency Guarantees

### 5.1 Re-import Same File
- All rows detected as duplicates (nationalId or name+group)
- `imported = 0`, `skipped = total rows`
- No new members created

### 5.2 Partial Re-import
- New members (new nationalId) → Imported
- Existing members → Skipped as duplicates
- Correct counts in result

### 5.3 Network Interruption
- Uses Firestore batch write
- Atomic commit or full rollback
- No partial state persisted

### 5.4 Concurrent Imports
- Sequential processing in frontend
- Backend checks current database state
- Second import sees first's writes

---

## 6. Serial Number Management

| Aspect | Implementation |
|--------|----------------|
| Storage | `counters/members_serial` document |
| Increment | Atomic within batch transaction |
| Initial value | 0 (first member gets serial 1) |
| Gapless | Yes, within successful batch |
| Rollback on failure | Counter not incremented |
| Concurrency | Firestore transaction isolation |

---

## 7. Group Linking Validation

| Check | When | Error |
|-------|------|-------|
| Group exists by ID | Every row | "المجموعة غير موجودة" |
| Group exists by name (fallback) | If ID missing | "المجموعة غير موجودة" |
| Group ID resolved | Before import | Internal |
| Group name from group doc | Before import | Internal |

---

## 8. Data Integrity Checks

| Check | Description |
|-------|-------------|
| National ID string type | Never converted to number, leading zeros preserved |
| Date normalization | All dates to `YYYY-MM-DD` |
| Whitespace trimming | All string fields `.trim()` |
| Empty row skipping | Rows with no data ignored silently |
| Required column presence | Validated before row processing |

---

## 9. Template File Format

The downloaded template (`قالب_استيراد_الأعضاء.xlsx`) contains:

| Column | Header (Arabic) | Example |
|--------|-----------------|---------|
| A | الاسم | عضو تجريبي 1 |
| B | رقم الهوية | 12345678901 |
| C | تاريخ الميلاد (YYYY-MM-DD) | 1990-01-01 |
| D | معرف المجموعة | grp-1 |
| E | اسم المجموعة | مجموعة أبناء محسن الأول |
| F | حالة العضوية | نشط |
| G | تاريخ الانضمام | 2026-11-28 |

---

## 10. Edge Cases Handled

| Scenario | Handling |
|----------|----------|
| Empty file | Error: "الملف فارغ أو لا يحتوي على بيانات" |
| Only header row | No rows processed, validCount = 0 |
| Missing required columns | Error: "أعمدة مطلوبة مفقودة: ..." |
| Extra columns | Ignored, not imported |
| Mixed date formats | Auto-detected per cell |
| Arabic numerals in national ID | Preserved as-is (if string) |
| Special characters in name | Preserved, trimmed |
| Very long file (1000+ rows) | Processed in memory, batched write |
| File with formulas | xlsx reads calculated values |

---

## 11. Validation Test Matrix

| Test ID | Input | Expected Result |
|---------|-------|-----------------|
| V01 | name="" | Error: الاسم مطلوب |
| V02 | nationalId="" | Error: رقم الهوية مطلوب |
| V03 | birthDate="" | Error: تاريخ الميلاد مطلوب |
| V04 | birthDate="2030-01-01" | Error: مستقبل |
| V05 | birthDate="2010-01-01" | Error: عمر < 18 |
| V06 | birthDate="1900-01-01" | Error: عمر > 100 |
| V07 | groupId="invalid" | Error: مجموعة غير موجودة |
| V08 | nationalId="0012345678" | Stored as "0012345678" |
| V09 | Duplicate nationalId in DB | Skipped: مكرر |
| V10 | Duplicate nationalId in file | Skipped: مكرر في الملف |
| V11 | Duplicate name+group in DB | Skipped: مكرر |
| V12 | Duplicate name+group in file | Skipped: مكرر في الملف |
| V13 | Re-import same file | imported=0, skipped=all |
| V14 | Valid row with all fields | imported=1 |
| V15 | Valid row with optional missing | imported=1, defaults applied |

---

*This document serves as the authoritative specification for member import validation logic.*