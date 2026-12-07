import {
  Member,
  Group,
  YearConfig,
  MemberYearSubscription,
  PaymentRecord,
  Qitta,
  MarriageAid,
  Expense,
  FundSettings,
  SystemUser,
  CashTransaction,
  Due,
  AuditLog,
  MemberDirectoryEntry,
  PageId,
} from '../types';
import { firestoreService } from './firestore';
import { compressSync, decompressSync, strToU8, strFromU8 } from 'fflate';
import { writeBatch, doc, deleteDoc, getDoc, setDoc, updateDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
import { db } from '../config/firebase';

export const BACKUP_COLLECTIONS = [
  'fund_settings',
  'groups',
  'year_configs',
  'members',
  'member_directory',
  'system_users',
  'member_subscriptions',
  'dues',
  'payments',
  'cash_transactions',
  'financial_transactions',
  'qittat',
  'marriage_aids',
  'expenses',
  'audit_logs',
  'counters',
  'custom_permissions',
] as const;

export type BackupCollection = typeof BACKUP_COLLECTIONS[number];

export interface BackupManifest {
  projectName: string;
  projectId: string;
  createdAt: string;
  backupVersion: string;
  schemaVersion: string;
  collections: {
    name: string;
    count: number;
  }[];
  totalDocuments: number;
  integrityHash: string;
}

export interface BackupData {
  manifest: BackupManifest;
  collections: Record<string, any[]>;
}

export interface EncryptedBackup {
  version: number;
  algorithm: string;
  salt: string;
  iv: string;
  ciphertext: string;
  manifest: BackupManifest;
}

export interface RestoreOptions {
  mode: 'missing-only' | 'update-existing' | 'full-snapshot';
  collections?: BackupCollection[];
  confirmFullSnapshot?: boolean;
  currentBackupTaken?: boolean;
}

export interface RestorePreview {
  collections: {
    name: string;
    backupCount: number;
    currentCount: number;
    toAdd: number;
    toUpdate: number;
    toDelete: number;
    conflicts: Array<{ id: string; field: string; current: any; backup: any }>;
  }[];
  totalToAdd: number;
  totalToUpdate: number;
  totalToDelete: number;
  warnings: string[];
}

export interface RestoreResult {
  success: boolean;
  restored: number;
  updated: number;
  skipped: number;
  deleted: number;
  errors: string[];
  details: string[];
}

async function generateIntegrityHash(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', dataBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

async function deriveKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer,
      iterations: 100000,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBackup(data: string, password: string): Promise<EncryptedBackup> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);

  const encoder = new TextEncoder();
  const dataBuffer = encoder.encode(data);

  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    dataBuffer
  );

  return {
    version: 1,
    algorithm: 'AES-GCM-256-PBKDF2',
    salt: Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join(''),
    iv: Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join(''),
    ciphertext: Array.from(new Uint8Array(ciphertext)).map(b => b.toString(16).padStart(2, '0')).join(''),
    manifest: null as any,
  };
}

export async function decryptBackup(encrypted: EncryptedBackup, password: string): Promise<string> {
  const salt = new Uint8Array(encrypted.salt.match(/.{2}/g)!.map(byte => parseInt(byte, 16)));
  const iv = new Uint8Array(encrypted.iv.match(/.{2}/g)!.map(byte => parseInt(byte, 16)));
  const ciphertext = new Uint8Array(encrypted.ciphertext.match(/.{2}/g)!.map(byte => parseInt(byte, 16)));
  const key = await deriveKey(password, salt);

  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv },
      key,
      ciphertext
    );
    const decoder = new TextDecoder();
    return decoder.decode(decrypted);
  } catch (error) {
    throw new Error('فشل فك التشفير: كلمة المرور غير صحيحة أو الملف تالف');
  }
}

function convertTimestamps(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (obj instanceof Timestamp) {
    return { __type: 'timestamp', value: obj.toMillis() };
  }
  if (obj instanceof Date) {
    return { __type: 'date', value: obj.toISOString() };
  }
  if (Array.isArray(obj)) {
    return obj.map(convertTimestamps);
  }
  if (typeof obj === 'object') {
    const result: any = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = convertTimestamps(value);
    }
    return result;
  }
  return obj;
}

function restoreTimestamps(obj: any): any {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj === 'object' && obj.__type === 'timestamp' && typeof obj.value === 'number') {
    return Timestamp.fromMillis(obj.value);
  }
  if (typeof obj === 'object' && obj.__type === 'date' && typeof obj.value === 'string') {
    return new Date(obj.value);
  }
  if (Array.isArray(obj)) {
    return obj.map(restoreTimestamps);
  }
  if (typeof obj === 'object') {
    const result: any = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = restoreTimestamps(value);
    }
    return result;
  }
  return obj;
}

async function fetchCollectionData(collectionName: string): Promise<any[]> {
  try {
    switch (collectionName) {
      case 'fund_settings':
        const settings = await firestoreService.getSettings();
        return [{ id: 'default', ...settings }];
      case 'groups':
        return await firestoreService.listGroups();
      case 'year_configs':
        return await firestoreService.listYearConfigs();
      case 'members':
        return await firestoreService.listMembers();
      case 'member_directory':
        return await firestoreService.listMemberDirectory();
      case 'system_users':
        return await firestoreService.listUsers();
      case 'member_subscriptions':
        return await firestoreService.listSubscriptions();
      case 'dues':
        return await firestoreService.listDues();
      case 'payments':
        return await firestoreService.listPayments();
      case 'cash_transactions':
        return await firestoreService.listCashTransactions();
      case 'financial_transactions':
        return await firestoreService.listFinancialTransactions();
      case 'qittat':
        return await firestoreService.listQittat();
      case 'marriage_aids':
        return await firestoreService.listMarriageAids();
      case 'expenses':
        return await firestoreService.listExpenses();
      case 'audit_logs':
        return await firestoreService.listAuditLogs({ limit: 10000 });
      case 'counters':
        const { doc: docRef, getDoc } = await import('firebase/firestore');
        const { db: dbInstance } = await import('../config/firebase');
        const counterSnap = await getDoc(docRef(dbInstance, 'counters', 'members_serial'));
        if (counterSnap.exists()) {
          return [{ id: 'members_serial', ...counterSnap.data() }];
        }
        return [];
      default:
        return [];
    }
  } catch (error) {
    console.error(`Error fetching ${collectionName}:`, error);
    return [];
  }
}

export async function createBackup(
  projectName: string,
  projectId: string
): Promise<BackupData> {
  const collections: Record<string, any[]> = {};
  const manifestCollections: BackupManifest['collections'] = [];
  let totalDocuments = 0;

  for (const colName of BACKUP_COLLECTIONS) {
    const data = await fetchCollectionData(colName);
    const converted = data.map(convertTimestamps);
    collections[colName] = converted;
    manifestCollections.push({ name: colName, count: converted.length });
    totalDocuments += converted.length;
  }

  const manifestData = {
    projectName,
    projectId,
    createdAt: new Date().toISOString(),
    backupVersion: '1.0.0',
    schemaVersion: '1.0',
    collections: manifestCollections,
    totalDocuments,
    integrityHash: '',
  };

  const manifestString = JSON.stringify(manifestData);
  const integrityHash = await generateIntegrityHash(manifestString);

  const finalManifest: BackupManifest = {
    ...manifestData,
    integrityHash,
  };

  return { manifest: finalManifest, collections };
}

export async function createEncryptedBackupFile(
  projectName: string,
  projectId: string,
  password: string
): Promise<{ blob: Blob; filename: string; manifest: BackupManifest }> {
  const backupData = await createBackup(projectName, projectId);

  const fullBackup = {
    manifest: backupData.manifest,
    collections: backupData.collections,
  };

  const jsonString = JSON.stringify(fullBackup);
  const compressed = compressSync(strToU8(jsonString));
  const encrypted = await encryptBackup(strFromU8(compressed), password);

  const finalBackup = {
    ...encrypted,
    manifest: backupData.manifest,
  };

  const outputString = JSON.stringify(finalBackup);
  const blob = new Blob([outputString], { type: 'application/json' });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const filename = `${projectName.replace(/\s+/g, '_')}_backup_${timestamp}.sfb`;

  return { blob, filename, manifest: backupData.manifest };
}

export async function verifyAndDecryptBackup(
  file: File,
  password: string
): Promise<BackupData> {
  const text = await file.text();
  const encrypted: EncryptedBackup = JSON.parse(text);

  const decryptedString = await decryptBackup(encrypted, password);
  const decompressed = decompressSync(strToU8(decryptedString));
  const parsed = JSON.parse(strFromU8(decompressed));

  const manifest = parsed.manifest as BackupManifest;
  const collections = parsed.collections as Record<string, any[]>;

  const computedHash = await generateIntegrityHash(JSON.stringify(manifest));
  if (computedHash !== manifest.integrityHash) {
    throw new Error('فشل التحقق من سلامة الملف: ملف تالف أو معدل');
  }

  const restoredCollections: Record<string, any[]> = {};
  for (const [colName, docs] of Object.entries(collections)) {
    restoredCollections[colName] = docs.map(restoreTimestamps);
  }

  return { manifest, collections: restoredCollections };
}

function deepEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a === null || b === null) return false;
  if (typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((val, idx) => deepEqual(val, b[idx]));
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every(key => deepEqual(a[key], b[key]));
}

export function generateRestorePreview(
  backup: BackupData,
  currentData: Record<string, any[]>,
  options: RestoreOptions
): RestorePreview {
  const targetCollections = options.collections?.length
    ? options.collections
    : BACKUP_COLLECTIONS;

  const collectionsPreview: RestorePreview['collections'] = [];
  let totalToAdd = 0;
  let totalToUpdate = 0;
  let totalToDelete = 0;
  const warnings: string[] = [];

  for (const colName of targetCollections) {
    const backupDocs = backup.collections[colName] || [];
    const currentDocs = currentData[colName] || [];

    const backupMap = new Map(backupDocs.map(d => [d.id, d]));
    const currentMap = new Map(currentDocs.map(d => [d.id, d]));

    let toAdd = 0;
    let toUpdate = 0;
    let toDelete = 0;
    const conflicts: Array<{ id: string; field: string; current: any; backup: any }> = [];

    for (const [id, backupDoc] of backupMap) {
      const currentDoc = currentMap.get(id);
      if (!currentDoc) {
        toAdd++;
      } else if (!deepEqual(currentDoc, backupDoc)) {
        toUpdate++;
        for (const key of Object.keys(backupDoc)) {
          if (!deepEqual(currentDoc[key], backupDoc[key])) {
            conflicts.push({ id, field: key, current: currentDoc[key], backup: backupDoc[key] });
          }
        }
      }
    }

    if (options.mode === 'full-snapshot') {
      for (const [id] of currentMap) {
        if (!backupMap.has(id)) {
          toDelete++;
        }
      }
    }

    if (options.mode === 'full-snapshot' && toDelete > 0) {
      warnings.push(`مجموعة "${colName}": سيتم حذف ${toDelete} مستندات غير موجودة في النسخة`);
    }
    if (conflicts.length > 0) {
      warnings.push(`مجموعة "${colName}": ${conflicts.length} تعارض في الحقول سيتم حلها`);
    }

    collectionsPreview.push({
      name: colName,
      backupCount: backupDocs.length,
      currentCount: currentDocs.length,
      toAdd,
      toUpdate,
      toDelete,
      conflicts,
    });

    totalToAdd += toAdd;
    totalToUpdate += toUpdate;
    totalToDelete += toDelete;
  }

  if (options.mode === 'full-snapshot' && !options.confirmFullSnapshot) {
    warnings.unshift('⚠️ وضع الاستعادة الكاملة: سيحذف البيانات الحالية غير الموجودة في النسخة. يتطلب تأكيد صريح.');
  }

  return {
    collections: collectionsPreview,
    totalToAdd,
    totalToUpdate,
    totalToDelete,
    warnings,
  };
}

export async function restoreBackup(
  backup: BackupData,
  options: RestoreOptions
): Promise<RestoreResult> {
  const targetCollections = options.collections?.length
    ? options.collections
    : BACKUP_COLLECTIONS;

  const result: RestoreResult = {
    success: false,
    restored: 0,
    updated: 0,
    skipped: 0,
    deleted: 0,
    errors: [],
    details: [],
  };

  try {
    for (const colName of targetCollections) {
      const backupDocs = backup.collections[colName] || [];

      if (backupDocs.length === 0) continue;

      const collectionRef = doc(db, colName, '_placeholder');
      const currentSnapshot = await getDoc(collectionRef);
      const currentDocs = currentSnapshot.exists()
        ? [currentSnapshot.data()]
        : [];

      const currentMap = new Map(currentDocs.map((d: any) => [d.id, d]));
      const batch = writeBatch(db);

      for (const backupDoc of backupDocs) {
        const docId = backupDoc.id;
        const docRef = doc(db, colName, docId);
        const currentDoc = currentMap.get(docId);

        if (!currentDoc) {
          batch.set(docRef, backupDoc);
          result.restored++;
          result.details.push(`أضيف: ${colName}/${docId}`);
        } else {
          const hasChanges = !deepEqual(currentDoc, backupDoc);
          if (hasChanges) {
            if (options.mode === 'missing-only') {
              result.skipped++;
              result.details.push(`تخطي تحديث: ${colName}/${docId} (وضع إضافة فقط)`);
            } else {
              batch.update(docRef, backupDoc);
              result.updated++;
              result.details.push(`تم تحديث: ${colName}/${docId}`);
            }
          } else {
            result.skipped++;
          }
        }
      }

      if (options.mode === 'full-snapshot') {
        for (const [docId] of currentMap) {
          const backupDoc = backupDocs.find(d => d.id === docId);
          if (!backupDoc) {
            const docRef = doc(db, colName, docId);
            batch.delete(docRef);
            result.deleted++;
            result.details.push(`تم الحذف: ${colName}/${docId}`);
          }
        }
      }

      if (result.restored > 0 || result.updated > 0 || result.deleted > 0) {
        await batch.commit();
      }
    }

    result.success = true;
    return result;
  } catch (error) {
    result.errors.push(error instanceof Error ? error.message : 'خطأ غير معروف أثناء الاستعادة');
    return result;
  }
}