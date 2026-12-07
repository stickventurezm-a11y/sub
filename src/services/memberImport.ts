import * as XLSX from 'xlsx';
import { Member, MemberStatus, Group } from '../types';

export interface ImportRow {
  rowNumber: number;
  name?: string;
  nationalId?: string;
  birthDate?: string;
  groupId?: string;
  groupName?: string;
  memberStatus?: MemberStatus;
  joinDate?: string;
  rawData: Record<string, any>;
}

export interface ImportValidationResult {
  validRows: ImportRow[];
  errors: ImportError[];
  duplicates: ImportDuplicate[];
  stats: {
    totalRows: number;
    validCount: number;
    errorCount: number;
    duplicateCount: number;
  };
}

export interface ImportError {
  rowNumber: number;
  field: string;
  message: string;
  value: any;
}

export interface ImportDuplicate {
  rowNumber: number;
  type: 'nationalId' | 'nameGroup' | 'withinFile';
  existingValue: string;
  existingIn: 'database' | 'file';
  memberName: string;
}

export interface MemberImportData {
  name: string;
  nationalId: string;
  birthDate: string;
  groupId: string;
  groupName: string;
  memberStatus: MemberStatus;
  joinDate: string;
}

const REQUIRED_FIELDS = ['name', 'nationalId', 'birthDate', 'groupId'] as const;

const FIELD_ALIASES: Record<string, string[]> = {
  name: ['name', 'الاسم', 'اسم العضو', 'full_name', 'fullname'],
  nationalId: ['nationalid', 'national_id', 'identity', 'رقم الهوية', 'الهوية', 'id_number'],
  birthDate: ['birthdate', 'birth_date', 'dob', 'تاريخ الميلاد', 'الميلاد', 'date_of_birth'],
  groupId: ['groupid', 'group_id', 'group', 'المجموعة', 'معرف المجموعة'],
  groupName: ['groupname', 'group_name', 'اسم المجموعة', 'المجموعة'],
  memberStatus: ['memberstatus', 'member_status', 'status', 'حالة العضوية', 'الحالة'],
  joinDate: ['joindate', 'join_date', 'تاريخ الانضمام', 'تاريخ الإضافة', 'date_joined'],
};

function normalizeHeader(header: string): string {
  return header
    .toLowerCase()
    .trim()
    .replace(/[\s_-]+/g, '')
    .replace(/[^a-z0-9\u0600-\u06FF]/g, '');
}

function findFieldAlias(normalizedHeader: string): string | null {
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    const normalizedAliases = aliases.map(normalizeHeader);
    if (normalizedAliases.includes(normalizedHeader)) {
      return field;
    }
  }
  return null;
}

function parseDate(value: any): string | null {
  if (!value && value !== 0) return null;
  
  if (value instanceof Date) {
    return value.toISOString().split('T')[0];
  }
  
  if (typeof value === 'number') {
    const date = XLSX.SSF.parse_date_code(value);
    if (date) {
      return `${date.y}-${String(date.m).padStart(2, '0')}-${String(date.d).padStart(2, '0')}`;
    }
    return null;
  }
  
  if (typeof value === 'string') {
    const trimmed = value.trim();
    
    const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (isoMatch) return trimmed;
    
    const slashMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
    if (slashMatch) {
      const [, d, m, y] = slashMatch;
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    
    const reverseMatch = trimmed.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
    if (reverseMatch) {
      const [, y, m, d] = reverseMatch;
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    
    const date = new Date(trimmed);
    if (!isNaN(date.getTime())) {
      return date.toISOString().split('T')[0];
    }
  }
  
  return null;
}

function validateNationalId(nationalId: string): { valid: boolean; cleaned: string } {
  const cleaned = nationalId.trim().replace(/\s+/g, '');
  return { valid: cleaned.length > 0, cleaned };
}

function validateBirthDate(birthDate: string): { valid: boolean; message?: string } {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const birth = new Date(birthDate);
  birth.setHours(0, 0, 0, 0);
  
  if (isNaN(birth.getTime())) {
    return { valid: false, message: 'تنسيق تاريخ غير صحيح' };
  }
  
  if (birth > today) {
    return { valid: false, message: 'تاريخ الميلاد لا يمكن أن يكون في المستقبل' };
  }
  
  const age = today.getFullYear() - birth.getFullYear();
  
  if (age > 100) {
    return { valid: false, message: 'العمر يتجاوز الحد المسموح' };
  }
  
  return { valid: true };
}

function validateMemberStatus(status: string): MemberStatus {
  const normalized = status.trim();
  if (normalized === 'موقوف' || normalized === 'مؤرشف') return 'موقوف';
  return 'نشط';
}

export function parseImportFile(file: File, sheetName?: string): Promise<Record<string, any>[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array', cellDates: true });
        
        const targetSheet = sheetName || workbook.SheetNames[0];
        const worksheet = workbook.Sheets[targetSheet];
        
        if (!worksheet) {
          reject(new Error(`ورقة العمل "${targetSheet}" غير موجودة`));
          return;
        }
        
        const json = XLSX.utils.sheet_to_json(worksheet, { 
          header: 1,
          defval: '',
          raw: false,
        });
        
        resolve(json as Record<string, any>[]);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error('فشل قراءة الملف'));
    reader.readAsArrayBuffer(file);
  });
}

export function getSheetNames(file: File): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        resolve(workbook.SheetNames);
      } catch (error) {
        reject(error);
      }
    };
    reader.onerror = () => reject(new Error('فشل قراءة الملف'));
    reader.readAsArrayBuffer(file);
  });
}

export function validateAndPrepareImport(
  rows: Record<string, any>[],
  existingMembers: Member[],
  groups: Group[]
): ImportValidationResult {
  const errors: ImportError[] = [];
  const duplicates: ImportDuplicate[] = [];
  const validRows: ImportRow[] = [];
  
  const existingNationalIds = new Map<string, Member>();
  const existingNameGroups = new Map<string, Member>();
  
  for (const member of existingMembers) {
    if (member.nationalId) {
      existingNationalIds.set(member.nationalId.trim(), member);
    }
    existingNameGroups.set(`${member.name.trim()}|${member.groupId}`, member);
  }
  
  const seenInFile = new Map<string, number>();
  const seenNameGroupsInFile = new Map<string, number>();
  
  if (rows.length < 2) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, field: 'file', message: 'الملف فارغ أو لا يحتوي على بيانات', value: null }],
      duplicates: [],
      stats: { totalRows: 0, validCount: 0, errorCount: 1, duplicateCount: 0 },
    };
  }
  
  const headers = rows[0] as string[];
  const headerMap = new Map<number, string>();
  
  for (let i = 0; i < headers.length; i++) {
    const normalized = normalizeHeader(headers[i] || '');
    const field = findFieldAlias(normalized);
    if (field) {
      headerMap.set(i, field);
    }
  }
  
  const missingRequired = REQUIRED_FIELDS.filter(f => 
    !Array.from(headerMap.values()).includes(f)
  );
  
  if (missingRequired.length > 0) {
    return {
      validRows: [],
      errors: [{ 
        rowNumber: 0, 
        field: 'headers', 
        message: `أعمدة مطلوبة مفقودة: ${missingRequired.join('، ')}`, 
        value: headers 
      }],
      duplicates: [],
      stats: { totalRows: rows.length - 1, validCount: 0, errorCount: 1, duplicateCount: 0 },
    };
  }
  
  for (let rowIndex = 1; rowIndex < rows.length; rowIndex++) {
    const row = rows[rowIndex] as any[];
    const rowNumber = rowIndex + 1;
    const rowData: ImportRow = {
      rowNumber,
      rawData: {},
      name: '',
      nationalId: '',
      birthDate: '',
      groupId: '',
      groupName: '',
      memberStatus: 'نشط',
    };
    
    let hasAnyData = false;
    
    for (const [colIndex, field] of headerMap.entries()) {
      const value = row[colIndex];
      rowData.rawData[field] = value;
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        hasAnyData = true;
      }
    }
    
    if (!hasAnyData) {
      continue;
    }
    
    rowData.name = String(rowData.rawData.name || '').trim();
    rowData.nationalId = String(rowData.rawData.nationalId || '').trim();
    rowData.birthDate = String(rowData.rawData.birthDate || '').trim();
    rowData.groupId = String(rowData.rawData.groupId || '').trim();
    rowData.groupName = String(rowData.rawData.groupName || '').trim();
    rowData.memberStatus = validateMemberStatus(String(rowData.rawData.memberStatus || 'نشط'));
    rowData.joinDate = parseDate(rowData.rawData.joinDate) || new Date().toISOString().split('T')[0];
    
    let rowHasError = false;
    
    if (!rowData.name) {
      errors.push({ rowNumber, field: 'name', message: 'الاسم مطلوب', value: rowData.rawData.name });
      rowHasError = true;
    }
    
    const nationalIdValidation = validateNationalId(rowData.nationalId);
    if (!nationalIdValidation.valid) {
      errors.push({ rowNumber, field: 'nationalId', message: 'رقم الهوية مطلوب', value: rowData.rawData.nationalId });
      rowHasError = true;
    } else {
      rowData.nationalId = nationalIdValidation.cleaned;
    }
    
    const parsedBirthDate = parseDate(rowData.birthDate);
    if (!parsedBirthDate) {
      errors.push({ rowNumber, field: 'birthDate', message: 'تاريخ الميلاد مطلوب وبتنسيق صحيح (YYYY-MM-DD)', value: rowData.rawData.birthDate });
      rowHasError = true;
    } else {
      const birthValidation = validateBirthDate(parsedBirthDate);
      if (!birthValidation.valid) {
        errors.push({ rowNumber, field: 'birthDate', message: birthValidation.message!, value: rowData.rawData.birthDate });
        rowHasError = true;
      } else {
        rowData.birthDate = parsedBirthDate;
      }
    }
    
    const group = groups.find(g => g.id === rowData.groupId || g.name === rowData.groupName);
    if (!group) {
      errors.push({ rowNumber, field: 'groupId', message: 'المجموعة غير موجودة', value: rowData.rawData.groupId || rowData.rawData.groupName });
      rowHasError = true;
    } else {
      rowData.groupId = group.id;
      rowData.groupName = group.name;
    }
    
    if (rowHasError) {
      continue;
    }
    
    const nationalIdKey = rowData.nationalId;
    if (existingNationalIds.has(nationalIdKey)) {
      const existing = existingNationalIds.get(nationalIdKey)!;
      duplicates.push({
        rowNumber,
        type: 'nationalId',
        existingValue: nationalIdKey,
        existingIn: 'database',
        memberName: rowData.name,
      });
      continue;
    }
    
    const nameGroupKey = `${rowData.name}|${rowData.groupId}`;
    if (existingNameGroups.has(nameGroupKey)) {
      const existing = existingNameGroups.get(nameGroupKey)!;
      duplicates.push({
        rowNumber,
        type: 'nameGroup',
        existingValue: nameGroupKey,
        existingIn: 'database',
        memberName: rowData.name,
      });
      continue;
    }
    
    if (seenInFile.has(nationalIdKey)) {
      duplicates.push({
        rowNumber,
        type: 'withinFile',
        existingValue: nationalIdKey,
        existingIn: 'file',
        memberName: rowData.name,
      });
      continue;
    }
    
    if (seenNameGroupsInFile.has(nameGroupKey)) {
      duplicates.push({
        rowNumber,
        type: 'withinFile',
        existingValue: nameGroupKey,
        existingIn: 'file',
        memberName: rowData.name,
      });
      continue;
    }
    
    seenInFile.set(nationalIdKey, rowNumber);
    seenNameGroupsInFile.set(nameGroupKey, rowNumber);
    validRows.push(rowData);
  }
  
  return {
    validRows,
    errors,
    duplicates,
    stats: {
      totalRows: rows.length - 1,
      validCount: validRows.length,
      errorCount: errors.length,
      duplicateCount: duplicates.length,
    },
  };
}

export function convertToMemberImportData(validRows: ImportRow[]): MemberImportData[] {
  return validRows.map(row => ({
    name: row.name!,
    nationalId: row.nationalId!,
    birthDate: row.birthDate!,
    groupId: row.groupId!,
    groupName: row.groupName!,
    memberStatus: row.memberStatus!,
    joinDate: row.joinDate!,
  }));
}

export function generateTemplateFile(groups: Group[]): Blob {
  const headers = ['name', 'nationalId', 'birthDate', 'groupId', 'groupName', 'memberStatus', 'joinDate'];
  const arabicHeaders = ['الاسم', 'رقم الهوية', 'تاريخ الميلاد (YYYY-MM-DD)', 'معرف المجموعة', 'اسم المجموعة', 'حالة العضوية', 'تاريخ الانضمام'];
  
  const sampleData = groups.slice(0, 3).map((g, i) => [
    `عضو تجريبي ${i + 1}`,
    `1234567890${i}`,
    '1990-01-01',
    g.id,
    g.name,
    'نشط',
    new Date().toISOString().split('T')[0],
  ]);
  
  const ws = XLSX.utils.aoa_to_sheet([arabicHeaders, ...sampleData]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'الأعضاء');
  
  const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  return new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}