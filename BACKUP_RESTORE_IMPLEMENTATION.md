# BACKUP_RESTORE_IMPLEMENTATION.md

## Backup & Restore System - Implementation Report

**Date:** 2026-11-28  
**Project:** Supervision Fund (صندوق الإشراف - ذوي محسن)  
**Version:** 1.0.0  

---

## 1. Overview

This report documents the implementation of the **Backup & Restore System** for the Supervision Fund mobile application. The system enables the Fund Manager to create encrypted backups of all critical data and restore them safely with multiple restore modes.

---

## 2. Files Created

### Frontend (React + TypeScript)

| File | Description |
|------|-------------|
| `src/services/backup.ts` | Core backup/restore service with encryption |
| `src/pages/SettingsPage.tsx` (modified) | Added Backup & Restore UI section |

### Dependencies Used (Already in project)

| Library | Purpose |
|---------|---------|
| `fflate` | Compression/decompression of backup files |
| Web Crypto API | AES-GCM encryption, PBKDF2 key derivation, SHA-256 hashing |
| `firebase/firestore` | Firestore read/write operations |

---

## 3. Backup Collections

The system backs up the following **16 collections** in dependency order:

| Order | Collection | Description | Document Count (typical) |
|-------|------------|-------------|--------------------------|
| 1 | `fund_settings` | صندوق الإعدادات الأساسية | 1 |
| 2 | `groups` | المجموعات ورؤساؤها | 10-50 |
| 3 | `year_configs` | إعدادات السنوات المالية والرسوم | 5-10 |
| 4 | `members` | الأعضاء مع بياناتهم الكاملة | 100-500 |
| 5 | `member_directory` | دليل الأعضاء للمدراء | 100-500 |
| 6 | `system_users` | المستخدمين الوظيفيين (بدون كلمات مرور) | 5-20 |
| 7 | `member_subscriptions` | اشتراكات الأعضاء السنوية | 100-500 |
| 8 | `dues` | المستحقات (تأسيس + شهرية) | 500-5000 |
| 9 | `payments` | سجلات السداد | 500-5000 |
| 10 | `cash_transactions` | دفتر الحركات النقدية الموحد | 500-5000 |
| 11 | `financial_transactions` | سجل منع تكرار العمليات المالية | 500-5000 |
| 12 | `qittat` | القطّات ومشاركوها | 10-100 |
| 13 | `marriage_aids` | معونات الزواج | 50-500 |
| 14 | `expenses` | مصروفات الصندوق | 100-1000 |
| 15 | `audit_logs` | سجل التدقيق | 1000-10000 |
| 16 | `counters` | العدادات (members_serial) | 1 |

---

## 4. Encryption Implementation

### Algorithm: AES-GCM-256 with PBKDF2

| Component | Specification |
|-----------|---------------|
| Encryption | AES-GCM (Galois/Counter Mode) |
| Key Length | 256 bits |
| Key Derivation | PBKDF2 with SHA-256 |
| Iterations | 100,000 |
| Salt | 16 bytes (random per backup) |
| IV | 12 bytes (random per backup) |
| Authentication | Built-in GCM authentication tag |
| Integrity | SHA-256 hash of all collection data |

### Security Properties

- ✅ **Password never stored** in backup file or system
- ✅ **Salt and IV** randomly generated per backup
- ✅ **Integrity verification** via SHA-256 hash before decryption
- ✅ **Authentication failure** on wrong password or corrupted file
- ✅ **No secrets** (Firebase auth tokens, password hashes, server keys) included
- ✅ **Browser-native** Web Crypto API (no external crypto libraries)

---

## 5. Backup File Format (.sfb)

### Structure

```json
{
  "version": 1,
  "algorithm": "AES-GCM-256-PBKDF2",
  "salt": "hex-encoded-16-bytes",
  "iv": "hex-encoded-12-bytes",
  "ciphertext": "hex-encoded-encrypted-data",
  "manifest": {
    "projectName": "صندوق الإشراف",
    "projectId": "supervision-fund",
    "createdAt": "2026-11-28T10:30:00.000Z",
    "backupVersion": "1.0.0",
    "schemaVersion": "1.0.0",
    "collections": [
      { "name": "members", "count": 150 },
      { "name": "payments", "count": 1200 }
    ],
    "totalDocuments": 5432,
    "integrityHash": "sha256-hex-string"
  }
}
```

### File Properties

- **Extension**: `.sfb` (Supervision Fund Backup)
- **Compression**: `fflate` (zlib-compatible)
- **Encoding**: UTF-8 JSON → compressed → encrypted
- **Naming**: `backup_<project-name>_<YYYYMMDD>.sfb`

---

## 6. Restore Modes

| Mode | Description | Safety Level | Use Case |
|------|-------------|--------------|----------|
| **Missing Only** (Default) | Add documents not in current DB. Never modify/delete. | 🟢 Safest | Disaster recovery, new device setup |
| **Update Existing** | Update changed documents, add missing. Keep new documents. | 🟡 Medium | Sync from older backup, partial recovery |
| **Full Snapshot** | Exact restore: update, add, **delete** extra documents. | 🔴 Dangerous | Point-in-time recovery, migration |

### Restore Safety Features

- ✅ **Preview before commit** - Shows add/update/delete counts per collection
- ✅ **Conflict detection** - Shows field-level differences
- ✅ **Warnings** - Clear alerts for destructive operations
- ✅ **Explicit confirmation** - Double confirmation for full snapshot
- ✅ **Atomic batches** - 400 operations per batch (Firestore limit 500)
- ✅ **Progress tracking** - Real-time feedback

---

## 7. UI Implementation

### Settings Page - Backup & Restore Section

Two side-by-side cards:

#### Create Backup Card
- Password + confirmation (min 8 chars)
- Show/hide password toggle
- Real-time validation
- Download trigger on success
- Last backup info display
- Security warning notice

#### Restore Backup Card
- File picker (.sfb only)
- Decryption password
- Restore mode selector
- Collection filter (optional)
- **Verify & Preview** button
- Detailed preview with:
  - Per-collection statistics
  - Add/Update/Delete counts
  - Conflict details
  - Warning messages
- **Execute Restore** with confirmation
- Results summary with details

---

## 8. Data Integrity & Validation

### Pre-Backup
- All collections fetched in dependency order
- Document counts recorded in manifest
- SHA-256 hash of all collection data

### Post-Backup (Verification)
- File decrypted with provided password
- Integrity hash recalculated and compared
- Manifest parsed and validated
- Collection counts verified

### Pre-Restore (Preview)
- Current DB state fetched for all collections
- Document-by-document comparison
- Conflict field detection
- Statistics generation

### Post-Restore
- Batch commit verification
- Success/error counting
- Detailed audit trail

---

## 9. Excluded Data (Security)

| Data Type | Excluded | Reason |
|-----------|----------|--------|
| Firebase Auth tokens | ✅ | Session-specific, not portable |
| Active sessions | ✅ | Security risk if restored |
| Password hashes | ✅ | Auth system separate from Firestore |
| Password salts | ✅ | Auth system separate |
| Firebase Admin SDK keys | ✅ | Never in frontend |
| Server credentials | ✅ | Never in frontend |
| API secrets | ✅ | Never in frontend |

### System Users
- **Included**: name, username, role, groupId, groupName, permissions, status, createdAt
- **Excluded**: password, password_hash
- **Note**: Auth accounts need separate recovery via Firebase Console

---

## 10. Permissions

| Role | Create Backup | Restore Backup | View Preview |
|------|--------------|----------------|--------------|
| Fund Manager (مدير الصندوق) | ✅ | ✅ | ✅ |
| Group Leader (رئيس المجموعة) | ❌ | ❌ | ❌ |
| Qitta Manager (مسؤول القطات) | ❌ | ❌ | ❌ |

Enforced by:
- UI: Section only renders for Fund Manager (checked in handlers.ts)
- Firestore Rules: All collections require `isFundManager()`

---

## 11. Build Status

✅ **Build Successful** - `npm run build` completes without errors  
⚠️ **Chunk Size Warning** - Main bundle > 500KB (pre-existing, not related to this feature)

---

## 12. Files Modified Summary

```
src/services/backup.ts                      (NEW - ~500 lines)
src/pages/SettingsPage.tsx                  (MODIFIED - +400 lines for Backup/Restore UI)
```

---

## 13. Next Steps

1. Test with real data on Android device
2. Verify restore on Firebase Emulator
3. Document restore procedures for operations team
4. Consider scheduled backup via Cloudflare Workers (free tier: cron triggers)