import { initializeApp, cert, getApps } from 'firebase-admin/app';
import { getFirestore, WriteBatch, Timestamp, FieldValue } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import * as fs from 'fs';
import * as path from 'path';

import {
  INITIAL_GROUPS, INITIAL_MEMBERS, INITIAL_YEAR_CONFIGS,
  INITIAL_SUBSCRIPTIONS, INITIAL_PAYMENTS, INITIAL_QITTAT,
  INITIAL_MARRIAGE_AIDS, INITIAL_EXPENSES, INITIAL_USERS,
  INITIAL_SETTINGS,
} from '../src/data/mockData';

const useEmulator = process.env.FIRESTORE_EMULATOR_HOST !== undefined;

if (!useEmulator) {
  const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS 
    ? path.resolve(process.env.GOOGLE_APPLICATION_CREDENTIALS)
    : path.resolve('C:\\Users\\MOAD PC\\secrets\\supervision-fund-service-account.json');
  if (!fs.existsSync(serviceAccountPath)) {
    console.error('❌ Service account key not found!');
    console.log('📥 Set GOOGLE_APPLICATION_CREDENTIALS environment variable or place key at:');
    console.log('   C:\\Users\\MOAD PC\\secrets\\supervision-fund-service-account.json');
    process.exit(1);
  }
  const serviceAccount = JSON.parse(fs.readFileSync(serviceAccountPath, 'utf8'));
  initializeApp({ credential: cert(serviceAccount) });
} else {
  console.log('🔧 Using Firebase Emulator');
  initializeApp({ projectId: 'supervision-fund' });
}

const db = getFirestore();
const auth = getAuth();

function toHalalas(sar: number): number {
  return Math.round(sar * 100);
}

async function migrate() {
  console.log('🚀 Starting migration to Firestore...\n');

  const batch = db.batch();
  let totalDocs = 0;

  // 1. Year Configs (first - referenced by subscriptions)
  console.log('📅 Migrating year_configs...');
  for (const cfg of INITIAL_YEAR_CONFIGS) {
    batch.set(db.collection('year_configs').doc(String(cfg.year)), {
      year: cfg.year,
      founding_fee: toHalalas(cfg.foundingFee),
      monthly_fee: toHalalas(cfg.monthlyFee),
      months_count: cfg.monthsCount,
      created_at: FieldValue.serverTimestamp(),
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_YEAR_CONFIGS.length} year configs`);

  // 2. Groups
  console.log('👥 Migrating groups...');
  const groupIdMap = new Map<string, string>();
  for (const g of INITIAL_GROUPS) {
    const ref = db.collection('groups').doc();
    groupIdMap.set(g.id, ref.id);
    batch.set(ref, {
      name: g.name,
      leader_id: g.leaderId,
      leader_user_id: g.leaderUserId || null,
      leader_name: g.leaderName,
      description: g.description,
      created_at: Timestamp.fromDate(new Date(g.createdAt)),
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_GROUPS.length} groups`);

  // 3. Members (with updated group_id)
  console.log('👤 Migrating members...');
  const memberIdMap = new Map<string, string>();
  for (const m of INITIAL_MEMBERS) {
    const ref = db.collection('members').doc();
    memberIdMap.set(m.id, ref.id);
    const newGroupId = groupIdMap.get(m.groupId) || m.groupId;
    const birthDate = m.birthDate ? new Date(m.birthDate) : new Date('1970-01-01');
    const joinDate = m.joinDate ? new Date(m.joinDate) : new Date();
    batch.set(ref, {
      serial: m.serial,
      name: m.name,
      national_id: m.nationalId,
      birth_date: Timestamp.fromDate(birthDate),
      group_id: newGroupId,
      group_name: m.groupName,
      join_date: Timestamp.fromDate(joinDate),
      member_status: m.memberStatus,
      subscription_status: m.subscriptionStatus,
      phone: m.phone || '',
      created_at: FieldValue.serverTimestamp(),
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_MEMBERS.length} members`);

  // 4. System Users → Firebase Auth + Firestore
  console.log('🔐 Creating Auth users with Custom Claims...');
  for (const u of INITIAL_USERS) {
    const roleMap: Record<string, 'fund_manager' | 'group_leader' | 'qitta_manager'> = {
      'مدير الصندوق': 'fund_manager',
      'رئيس المجموعة': 'group_leader',
      'مسؤول القطات': 'qitta_manager',
    };

    const customClaims = {
      role: roleMap[u.role] || 'fund_manager',
      group_id: u.groupId || null,
      permissions: u.permissions,
    };

    try {
      const userRecord = await auth.createUser({
        uid: u.id,
        email: `${u.username}@supervision-fund.local`,
        password: 'ishraf2026',
        displayName: u.name,
        disabled: u.status === 'معطل',
      });
      await auth.setCustomUserClaims(userRecord.uid, customClaims);

      const groupId = u.groupId ? groupIdMap.get(u.groupId) || u.groupId : null;
      batch.set(db.collection('system_users').doc(u.id), {
        name: u.name,
        username: u.username,
        role: u.role,
        group_id: groupId,
        group_name: u.groupName,
        permissions: u.permissions,
        status: u.status,
        created_at: Timestamp.fromDate(new Date(u.createdAt)),
      });
      totalDocs++;
      console.log(`   ✅ ${u.name} (${u.role})`);
    } catch (err: any) {
      if (err.code === 'auth/uid-already-exists') {
        console.log(`   ⚠️ ${u.name} already exists, updating claims...`);
        await auth.setCustomUserClaims(u.id, customClaims);
      } else {
        console.error(`   ❌ Failed for ${u.name}:`, err.message);
      }
    }
  }

  // 5. Subscriptions
  console.log('📋 Migrating member_subscriptions...');
  for (const sub of INITIAL_SUBSCRIPTIONS) {
    const newMemberId = memberIdMap.get(sub.memberId) || sub.memberId;
    const ref = db.collection('member_subscriptions').doc(`${newMemberId}_${sub.year}`);
    batch.set(ref, {
      member_id: newMemberId,
      year: sub.year,
      founding_status: sub.foundingStatus,
      founding_paid_halalas: toHalalas(sub.foundingPaidAmount),
      months: sub.months,
      month_paid_halalas: sub.monthPaidAmounts?.map(toHalalas) || Array(12).fill(0),
      created_at: FieldValue.serverTimestamp(),
      updated_at: FieldValue.serverTimestamp(),
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_SUBSCRIPTIONS.length} subscriptions`);

  // 6. Payments
  console.log('💰 Migrating payments...');
  for (const p of INITIAL_PAYMENTS) {
    const newMemberId = memberIdMap.get(p.memberId) || p.memberId;
    const newGroupId = groupIdMap.get(p.groupId) || p.groupId;
    const ref = db.collection('payments').doc();
    batch.set(ref, {
      member_id: newMemberId,
      member_name: p.memberName,
      national_id: p.nationalId,
      group_id: newGroupId,
      group_name: p.groupName,
      year: p.year,
      months_label: p.monthsLabel,
      allocated_to_founding_halalas: toHalalas(p.allocatedToFounding ?? 0),
      allocated_month_indices: p.allocatedMonthIndices,
      due_halalas_snapshot: toHalalas(p.dueAmount),
      amount_halalas: toHalalas(p.amount),
      remaining_halalas_snapshot: toHalalas(p.remainingAmount),
      payment_method: p.paymentMethod,
      date: p.date,
      status: p.status,
      notes: p.notes,
      created_at: Timestamp.fromDate(new Date(p.date)),
      idempotency_key: p.id,
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_PAYMENTS.length} payments`);

  // 7. Qittat
  console.log('🪙 Migrating qittat...');
  for (const q of INITIAL_QITTAT) {
    const ref = db.collection('qittat').doc();
    const participants = q.participants.map(p => ({
      member_id: memberIdMap.get(p.memberId) || p.memberId,
      member_name: p.memberName,
      share_amount_halalas: toHalalas(p.shareAmount),
      paid_amount_halalas: toHalalas(p.paidAmount),
      status: p.status,
    }));
    batch.set(ref, {
      name: q.name,
      reason: q.reason,
      description: q.description,
      total_amount_halalas: toHalalas(q.totalAmount),
      distribution_mode: q.distributionMode,
      status: q.status,
      created_at: Timestamp.fromDate(new Date(q.createdAt)),
      participants,
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_QITTAT.length} qittat`);

  // 8. Marriage Aids
  console.log('💒 Migrating marriage_aids...');
  for (const a of INITIAL_MARRIAGE_AIDS) {
    const newMemberId = memberIdMap.get(a.memberId) || a.memberId;
    const ref = db.collection('marriage_aids').doc();
    batch.set(ref, {
      member_id: newMemberId,
      member_name: a.memberName,
      national_id: a.nationalId,
      birth_date: a.birthDate,
      amount_halalas: toHalalas(a.amount),
      due_date: a.dueDate,
      disbursement_date: a.disbursementDate,
      status: a.status,
      notes: a.notes,
      created_at: FieldValue.serverTimestamp(),
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_MARRIAGE_AIDS.length} marriage aids`);

  // 9. Expenses
  console.log('📄 Migrating expenses...');
  for (const e of INITIAL_EXPENSES) {
    const ref = db.collection('expenses').doc();
    batch.set(ref, {
      operation_number: e.operationNumber,
      year: e.year,
      title: e.title,
      reason: e.reason,
      category: e.category,
      amount_halalas: toHalalas(e.amount),
      balance_before_halalas: toHalalas(e.balanceBefore),
      balance_after_halalas: toHalalas(e.balanceAfter),
      date: e.date,
      recorded_by: e.recordedBy,
      notes: e.notes,
      created_at: Timestamp.fromDate(new Date(e.date)),
    });
    totalDocs++;
  }
  console.log(`   ✅ ${INITIAL_EXPENSES.length} expenses`);

  // 10. Fund Settings
  console.log('⚙️ Migrating fund_settings...');
  batch.set(db.collection('fund_settings').doc('default'), {
    fund_name: INITIAL_SETTINGS.fundName,
    sub_name: INITIAL_SETTINGS.subName,
    currency: INITIAL_SETTINGS.currency,
    city: INITIAL_SETTINGS.city,
    notify_on_payment: INITIAL_SETTINGS.notifyOnPayment,
    notify_on_overdue: INITIAL_SETTINGS.notifyOnOverdue,
    notify_on_marriage_aid: INITIAL_SETTINGS.notifyOnMarriageAid,
    monthly_reminder_day: INITIAL_SETTINGS.monthlyReminderDay,
    compact_tables: INITIAL_SETTINGS.compactTables,
    updated_at: FieldValue.serverTimestamp(),
  });
  totalDocs++;
  console.log(`   ✅ fund settings`);

  console.log(`\n📦 Committing ${totalDocs} documents...`);
  await batch.commit();
  console.log('✅ Migration completed successfully!');
  
  console.log('\n📋 Summary:');
  console.log(`   Users (Auth + Claims): ${INITIAL_USERS.length}`);
  console.log(`   Groups: ${INITIAL_GROUPS.length}`);
  console.log(`   Members: ${INITIAL_MEMBERS.length}`);
  console.log(`   Year Configs: ${INITIAL_YEAR_CONFIGS.length}`);
  console.log(`   Subscriptions: ${INITIAL_SUBSCRIPTIONS.length}`);
  console.log(`   Payments: ${INITIAL_PAYMENTS.length}`);
  console.log(`   Qittat: ${INITIAL_QITTAT.length}`);
  console.log(`   Marriage Aids: ${INITIAL_MARRIAGE_AIDS.length}`);
  console.log(`   Expenses: ${INITIAL_EXPENSES.length}`);
  console.log(`   Fund Settings: 1`);
}

migrate().catch(console.error);

