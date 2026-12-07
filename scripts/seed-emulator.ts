import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

initializeApp({ credential: applicationDefault(), projectId: 'supervision-fund' });

const db = getFirestore();
const auth = getAuth();

const TEST_USERS = [
  {
    uid: 'test-fund-manager-uid',
    email: 'mohsen@test.local',
    password: '774067568',
    username: 'mohsen',
    name: 'محسن - مدير الصندوق',
    role: 'مدير الصندوق',
    status: 'نشط',
    groupId: null,
    permissions: ['all'],
    firebaseAuthEmail: 'mohsen@test.local',
  },
  {
    uid: 'test-group-leader-uid',
    email: 'abod@test.local',
    password: '774067568',
    username: 'abod',
    name: 'عبود - رئيس مجموعة',
    role: 'رئيس المجموعة',
    status: 'نشط',
    groupId: 'test-group-1',
    permissions: ['view_members', 'view_payments', 'view_subscriptions', 'view_qittat'],
    firebaseAuthEmail: 'abod@test.local',
  },
];

const GROUPS = [
  {
    id: 'test-group-1',
    name: 'مجموعة الاختبار الأولى',
    leaderId: 'test-group-leader-uid',
    leaderUserId: 'test-group-leader-uid',
    description: 'مجموعة للاختبارات',
  },
];

const YEAR_CONFIGS = [
  {
    id: '2026',
    year: 2026,
    foundingFee: 10000, // 100 SAR in halalas
    monthlyFee: 2000,   // 20 SAR in halalas
    monthsCount: 12,
    isActive: true,
  },
];

const MEMBERS = [
  {
    id: 'member-1',
    serial: 1,
    nationalId: '1000000001',
    name: 'أحمد محمد علي',
    birthDate: '1990-01-15',
    groupId: 'test-group-1',
    memberStatus: 'نشط',
    subscriptionStatus: 'مسدد',
    joinDate: '2026-01-01',
  },
  {
    id: 'member-2',
    serial: 2,
    nationalId: '1000000002',
    name: 'سعيد عبدالله سالم',
    birthDate: '1985-05-20',
    groupId: 'test-group-1',
    memberStatus: 'نشط',
    subscriptionStatus: 'متأخر',
    joinDate: '2026-01-15',
  },
  {
    id: 'member-3',
    serial: 3,
    nationalId: '1000000003',
    name: 'خالد حسن أحمد',
    birthDate: '1992-08-10',
    groupId: 'test-group-1',
    memberStatus: 'نشط',
    subscriptionStatus: 'مسدد',
    joinDate: '2026-02-01',
  },
];

async function seedEmulator() {
  console.log('🌱 Starting emulator seed...');

  // 1. Create Firebase Auth users
  for (const user of TEST_USERS) {
    try {
      await auth.getUser(user.uid);
      console.log(`✅ Auth user exists: ${user.username}`);
    } catch {
      await auth.createUser({
        uid: user.uid,
        email: user.email,
        password: user.password,
        displayName: user.name,
        emailVerified: true,
      });
      console.log(`✅ Created auth user: ${user.username}`);
    }
  }

  // 2. Create system_users documents
  const batch = db.batch();
  for (const user of TEST_USERS) {
    const ref = db.collection('system_users').doc(user.uid);
    batch.set(ref, {
      ...user,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  await batch.commit();
  console.log('✅ system_users created');

  // 3. Create groups
  const groupBatch = db.batch();
  for (const group of GROUPS) {
    const ref = db.collection('groups').doc(group.id);
    groupBatch.set(ref, {
      ...group,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  await groupBatch.commit();
  console.log('✅ groups created');

  // 4. Create year configs
  const yearBatch = db.batch();
  for (const year of YEAR_CONFIGS) {
    const ref = db.collection('year_configs').doc(year.id);
    yearBatch.set(ref, {
      ...year,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  await yearBatch.commit();
  console.log('✅ year_configs created');

  // 5. Create members
  const memberBatch = db.batch();
  for (const member of MEMBERS) {
    const ref = db.collection('members').doc(member.id);
    memberBatch.set(ref, {
      ...member,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  await memberBatch.commit();
  console.log('✅ members created');

  // 6. Create member_directory entries
  const dirBatch = db.batch();
  for (const member of MEMBERS) {
    const ref = db.collection('member_directory').doc(member.id);
    dirBatch.set(ref, {
      ...member,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  await dirBatch.commit();
  console.log('✅ member_directory created');

  // 7. Create subscriptions for each member/year
  const subBatch = db.batch();
  for (const member of MEMBERS) {
    for (const year of YEAR_CONFIGS) {
      const subId = `${member.id}_${year.id}`;
      const ref = db.collection('member_year_subscriptions').doc(subId);
      subBatch.set(ref, {
        memberId: member.id,
        year: year.id,
        yearNumber: year.year,
        foundingFee: year.foundingFee,
        monthlyFee: year.monthlyFee,
        foundingStatus: member.id === 'member-1' ? 'مسدد' : 'مستحق',
        months: Array.from({ length: year.monthsCount }, (_, i) => ({
          monthIndex: i + 1,
          monthName: ['يناير', 'فبراير', 'مارس', 'إبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][i],
          status: member.id === 'member-1' ? 'مسدد' : (i < 3 ? 'مسدد' : 'مستحق'),
          paidHalalas: member.id === 'member-1' ? year.monthlyFee : (i < 3 ? year.monthlyFee : 0),
        })),
        groupId: member.groupId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }
  await subBatch.commit();
  console.log('✅ member_year_subscriptions created');

  // 8. Create dues
  const duesBatch = db.batch();
  for (const member of MEMBERS) {
    for (const year of YEAR_CONFIGS) {
      // Founding due
      const foundingDueId = `${member.id}_${year.id}_founding`;
      duesBatch.set(db.collection('dues').doc(foundingDueId), {
        memberId: member.id,
        year: year.id,
        yearNumber: year.year,
        type: 'founding',
        monthKey: null,
        amountDueHalalas: year.foundingFee,
        amountPaidHalalas: member.id === 'member-1' ? year.foundingFee : 0,
        amountRemainingHalalas: member.id === 'member-1' ? 0 : year.foundingFee,
        status: member.id === 'member-1' ? 'مسدد' : 'مستحق',
        groupId: member.groupId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      // Monthly dues
      for (let m = 0; m < year.monthsCount; m++) {
        const monthKey = `${year.id}_${m + 1}`;
        const dueId = `${member.id}_${monthKey}`;
        const isPaid = member.id === 'member-1' || m < 3;
        duesBatch.set(db.collection('dues').doc(dueId), {
          memberId: member.id,
          year: year.id,
          yearNumber: year.year,
          type: 'monthly',
          monthKey,
          monthIndex: m + 1,
          amountDueHalalas: year.monthlyFee,
          amountPaidHalalas: isPaid ? year.monthlyFee : 0,
          amountRemainingHalalas: isPaid ? 0 : year.monthlyFee,
          status: isPaid ? 'مسدد' : 'مستحق',
          groupId: member.groupId,
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }
  }
  await duesBatch.commit();
  console.log('✅ dues created');

  // 9. Create fund_settings
  await db.collection('fund_settings').doc('main').set({
    fundName: 'صندوق الإشراف - ذوي محسن',
    currency: 'SAR',
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  console.log('✅ fund_settings created');

  // 10. Create counters
  await db.collection('counters').doc('member_serial').set({
    current: MEMBERS.length,
    updatedAt: new Date(),
  });
  console.log('✅ counters created');

  console.log('\n🎉 Emulator seeding completed successfully!');
  console.log('\n📋 Test Users:');
  console.log('  Fund Manager: mohsen / 774067568');
  console.log('  Group Leader: abod / 774067568');
  console.log('\n📊 Data: 1 Group, 1 Year (2026), 3 Members with subscriptions & dues');
}

seedEmulator().catch(console.error);