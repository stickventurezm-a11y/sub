import { initializeApp, getApps, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as crypto from 'crypto';

process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8081';
process.env.GOOGLE_APPLICATION_CREDENTIALS = '';

const PBKDF2_ITERATIONS = 200000;
const KEY_LENGTH = 32;
const HASH_ALGORITHM = 'sha256';
const SALT_LENGTH = 16;

function generateSalt(): string {
  return crypto.randomBytes(SALT_LENGTH).toString('hex');
}

function hashPassword(password: string, salt: string): string {
  return crypto.pbkdf2Sync(password, salt, PBKDF2_ITERATIONS, KEY_LENGTH, HASH_ALGORITHM).toString('hex');
}

function toHalalas(amount: number): number {
  return Math.round(amount * 100);
}

function formatDate(date: Date): string {
  return date.toISOString().split('T')[0];
}

async function seedTestData() {
  console.log('🌱 Seeding test data for comprehensive testing...\n');
  
  if (getApps().length === 0) {
    initializeApp({
      projectId: 'supervision-fund',
      credential: applicationDefault(),
    });
  }
  
  const db = getFirestore();
  const now = new Date();
  const timestamp = now.toISOString();
  
  try {
    // ============================================
    // 1. CREATE YEAR CONFIG 1447H
    // ============================================
    console.log('📅 Creating Year Config 1447H...');
    await db.collection('year_configs').doc('1447').set({
      year: 1447,
      founding_fee: 10000,
      monthly_fee: 2000,
      months_count: 12,
      created_at: timestamp,
    });
    console.log('   ✅ Year 1447: Founding=100, Monthly=20, Months=12\n');

    // ============================================
    // 2. CREATE DEFAULT GROUP
    // ============================================
    console.log('👥 Creating Default Group...');
    let groupDoc = await db.collection('groups').doc('default-group').get();
    let groupId = 'default-group';
    if (!groupDoc.exists) {
      groupId = crypto.randomUUID();
      await db.collection('groups').doc(groupId).set({
        name: 'مجموعة الأصدقاء',
        description: 'مجموعة للاختبارات',
        leaderId: null,
        leaderName: '',
        created_at: timestamp,
        status: 'نشط',
      });
    }
    console.log(`   ✅ Group: ${groupId}\n`);

    // ============================================
    // 3. CREATE MEMBERS FOR LATE PAYMENTS TESTING
    // ============================================
    console.log('👤 Creating members for testing...');
    
    const member1Id = crypto.randomUUID();
    await db.collection('members').doc(member1Id).set({
      name: 'أحمد محمد (متأخر كامل)',
      national_id: '1000000001',
      birth_date: '1990-01-01',
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      member_status: 'نشط',
      subscription_status: 'متأخر',
      join_date: formatDate(now),
      serial: 101,
      created_at: timestamp,
    });

    const member2Id = crypto.randomUUID();
    await db.collection('members').doc(member2Id).set({
      name: 'محمد علي (مدفوع جزئياً)',
      national_id: '1000000002',
      birth_date: '1990-01-01',
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      member_status: 'نشط',
      subscription_status: 'متأخر',
      join_date: formatDate(now),
      serial: 102,
      created_at: timestamp,
    });

    const member3Id = crypto.randomUUID();
    await db.collection('members').doc(member3Id).set({
      name: 'سعيد سالم (مسدد كامل)',
      national_id: '1000000003',
      birth_date: '1990-01-01',
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      member_status: 'نشط',
      subscription_status: 'مسدد',
      join_date: formatDate(now),
      serial: 103,
      created_at: timestamp,
    });

    const group2Id = crypto.randomUUID();
    await db.collection('groups').doc(group2Id).set({
      name: 'مجموعة الزملاء',
      description: 'مجموعة ثانية للاختبارات',
      leaderId: null,
      leaderName: '',
      created_at: timestamp,
      status: 'نشط',
    });

    const member4Id = crypto.randomUUID();
    await db.collection('members').doc(member4Id).set({
      name: 'خالد عمر (مجموعة أخرى)',
      national_id: '1000000004',
      birth_date: '1990-01-01',
      group_id: group2Id,
      group_name: 'مجموعة الزملاء',
      member_status: 'نشط',
      subscription_status: 'متأخر',
      join_date: formatDate(now),
      serial: 104,
      created_at: timestamp,
    });

    const members = [
      { id: member1Id, name: 'أحمد محمد (متأخر كامل)', groupId, due: 2000, paid: 0 },
      { id: member2Id, name: 'محمد علي (مدفوع جزئياً)', groupId, due: 2000, paid: 500 },
      { id: member3Id, name: 'سعيد سالم (مسدد كامل)', groupId, due: 2000, paid: 2000 },
      { id: member4Id, name: 'خالد عمر (مجموعة أخرى)', groupId: group2Id, due: 2000, paid: 0 },
    ];

    console.log(`   ✅ ${members.length} members created\n`);

    // ============================================
    // 4. CREATE SUBSCRIPTIONS AND DUES FOR 1447H
    // ============================================
    console.log('📋 Creating subscriptions and dues for 1447H...');
    const foundingFee = 10000;
    const monthlyFee = 2000;
    const monthsCount = 12;

    for (const m of members) {
      const totalDue = foundingFee + (monthlyFee * monthsCount);
      const totalPaid = m.paid + (m.name.includes('مسدد كامل') ? foundingFee : 0);
      const months = Array(monthsCount).fill(null).map((_, idx) => {
        const monthDue = monthlyFee;
        let monthPaid = 0;
        let monthStatus = 'upcoming';
        if (idx === 0) {
          monthPaid = m.paid;
          if (monthPaid === 0) monthStatus = 'overdue';
          else if (monthPaid < monthDue) monthStatus = 'partial';
          else monthStatus = 'paid';
        }
        return {
          monthIndex: idx,
          monthKey: `1447-${String(idx+1).padStart(2, '0')}`,
          monthName: ['محرم','صفر','ربيع الأول','ربيع الثاني','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة'][idx],
          due: monthDue,
          paid: monthPaid,
          remaining: monthDue - monthPaid,
          status: monthStatus,
          paidAt: monthPaid > 0 ? timestamp : null,
          paymentId: monthPaid > 0 ? crypto.randomUUID() : null,
        };
      });

      const totalPaidSubs = months.reduce((sum, mo) => sum + mo.paid, 0) + (m.name.includes('مسدد كامل') ? foundingFee : 0);
      const totalRemaining = (foundingFee + monthlyFee * monthsCount) - totalPaidSubs;

      await db.collection('member_subscriptions').doc(`${m.id}_1447`).set({
        member_id: m.id,
        member_name: m.name,
        year: 1447,
        founding_fee: foundingFee,
        monthly_fee: monthlyFee,
        months_count: monthsCount,
        founding_paid: m.name.includes('مسدد كامل') ? foundingFee : 0,
        months,
        total_due_halalas: foundingFee + monthlyFee * monthsCount,
        total_paid_halalas: totalPaidSubs,
        total_remaining_halalas: totalRemaining,
        status: totalRemaining === 0 ? 'مسدد' : 'متأخر',
        created_at: timestamp,
        updated_at: timestamp,
      });

      await db.collection('dues').doc(`${m.id}_1447_founding`).set({
        member_id: m.id,
        member_name: m.name,
        national_id: `1${String(Math.floor(Math.random()*1000000000)).padStart(9, '0')}`,
        group_id: m.groupId,
        group_name: m.groupId === groupId ? 'مجموعة الأصدقاء' : 'مجموعة الزملاء',
        year: 1447,
        type: 'founding',
        month_key: 'founding',
        amount_due_halalas: foundingFee,
        amount_paid_halalas: m.name.includes('مسدد كامل') ? foundingFee : 0,
        amount_remaining_halalas: m.name.includes('مسدد كامل') ? 0 : foundingFee,
        status: m.name.includes('مسدد كامل') ? 'paid' : 'unpaid',
        created_at: timestamp,
        updated_at: timestamp,
      });

      for (let mo = 0; mo < monthsCount; mo++) {
        const monthKey = `1447-${String(mo+1).padStart(2, '0')}`;
        const monthData = months[mo];
        await db.collection('dues').doc(`${m.id}_${monthKey}`).set({
          member_id: m.id,
          member_name: m.name,
          national_id: `1${String(Math.floor(Math.random()*1000000000)).padStart(9, '0')}`,
          group_id: m.groupId,
          group_name: m.groupId === groupId ? 'مجموعة الأصدقاء' : 'مجموعة الزملاء',
          year: 1447,
          type: 'monthly',
          month_key: monthKey,
          amount_due_halalas: monthlyFee,
          amount_paid_halalas: monthData.paid,
          amount_remaining_halalas: monthData.remaining,
          status: monthData.status === 'paid' ? 'paid' : (monthData.status === 'partial' ? 'partial' : 'unpaid'),
          created_at: timestamp,
          updated_at: timestamp,
        });
      }
    }
    console.log('   ✅ Subscriptions and dues created\n');

    // ============================================
    // 5. CREATE PARTIAL PAYMENT RECORD FOR MEMBER 2
    // ============================================
    console.log('💰 Creating partial payment record...');
    const paymentId = crypto.randomUUID();
    await db.collection('payments').doc(paymentId).set({
      member_id: members[1].id,
      member_name: members[1].name,
      national_id: '1000000002',
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      year: 1447,
      allocated_to_founding: 0,
      allocated_month_indices: [0],
      amount: 500,
      payment_method: 'نقدي',
      date: formatDate(now),
      notes: 'دفعة جزئية للاختبار',
      idempotency_key: `test_payment_${members[1].id}_0`,
      created_at: timestamp,
    });

    const monthKey = `1447-01`;
    await db.collection('dues').doc(`${members[1].id}_${monthKey}`).update({
      amount_paid_halalas: 500,
      amount_remaining_halalas: 1500,
      status: 'partial',
      updated_at: timestamp,
    });

    const subRef = db.collection('member_subscriptions').doc(`${members[1].id}_1447`);
    await subRef.update({
      months: {
        0: {
          monthIndex: 0,
          monthKey: '1447-01',
          monthName: 'محرم',
          due: 2000,
          paid: 500,
          remaining: 1500,
          status: 'partial',
          paidAt: timestamp,
          paymentId: paymentId,
        },
      },
      total_paid_halalas: 500,
      total_remaining_halalas: 33500,
      status: 'متأخر',
      updated_at: timestamp,
    });

    const cashTxId = crypto.randomUUID();
    await db.collection('cash_transactions').doc(cashTxId).set({
      direction: 'income',
      category: 'subscription',
      amount: 5,
      amount_halalas: 500,
      date: formatDate(now),
      year: 1447,
      member_id: members[1].id,
      member_name: members[1].name,
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      source_type: 'subscription',
      source_id: paymentId,
      description: `سداد جزئي اشتراك ${members[1].name} - شهر محرم`,
      notes: 'اختبار',
      recorded_by: 'mohsen',
      idempotency_key: `cash_subscription_${paymentId}`,
      created_at: timestamp,
    });
    console.log('   ✅ Partial payment (5 SAR) created\n');

    // ============================================
    // 6. CREATE EXPENSE FOR TESTING
    // ============================================
    console.log('📋 Creating Test Expense...');
    const expenseId = crypto.randomUUID();
    await db.collection('expenses').doc(expenseId).set({
      title: 'مصروف اختبار',
      amount: 10000,
      amount_halalas: 10000,
      category: 'operational',
      date: formatDate(now),
      year: 1447,
      description: 'مصروف للاختبار الشامل',
      recorded_by: 'mohsen',
      idempotency_key: `test_expense_${Date.now()}`,
      created_at: timestamp,
    });

    const expenseCashTxId = crypto.randomUUID();
    await db.collection('cash_transactions').doc(expenseCashTxId).set({
      direction: 'expense',
      category: 'operational',
      amount: 100,
      amount_halalas: 10000,
      date: formatDate(now),
      year: 1447,
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      source_type: 'expense',
      source_id: expenseId,
      description: 'مصروف اختبار',
      notes: 'اختبار',
      recorded_by: 'mohsen',
      idempotency_key: `cash_expense_${expenseId}`,
      created_at: timestamp,
    });
    console.log('   ✅ Expense (100 SAR) created\n');

    // ============================================
    // 7. CREATE MARRIAGE AID FOR TESTING
    // ============================================
    console.log('💍 Creating Marriage Aid...');
    const aidMember = members[5] || members[0];
    const aidId = crypto.randomUUID();
    await db.collection('marriage_aids').doc(aidId).set({
      member_id: aidMember.id,
      member_name: aidMember.name,
      national_id: `1${String(6).padStart(9, '0')}`,
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      amount: 500000,
      amount_halalas: 500000,
      due_date: formatDate(new Date(now.getTime() + 30*24*60*60*1000)),
      status: 'مستحقة',
      created_at: timestamp,
      created_by: 'mohsen',
    });
    console.log('   ✅ Marriage Aid (5000 SAR) created\n');

    // ============================================
    // 8. CREATE QITTA FOR TESTING
    // ============================================
    console.log('🤝 Creating Test Qitta...');
    
    const qitta1Id = crypto.randomUUID();
    await db.collection('qittat').doc(qitta1Id).set({
      name: 'قطة الفندق - 700 ريال',
      total_amount: 700,
      total_amount_halalas: 70000,
      participant_count: 7,
      amount_per_participant: 10000,
      participants: [
        { member_id: member1Id, member_name: 'أحمد محمد (متأخر كامل)', national_id: '1000000001', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 0, paid_amount_halalas: 0, status: 'pending', paid_at: null, payment_id: null },
        { member_id: member2Id, member_name: 'محمد علي (مدفوع جزئياً)', national_id: '1000000002', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 5000, paid_amount_halalas: 5000, status: 'partial', paid_at: timestamp, payment_id: crypto.randomUUID() },
        { member_id: member3Id, member_name: 'سعيد سالم (مسدد كامل)', national_id: '1000000003', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 10000, paid_amount_halalas: 10000, status: 'paid', paid_at: timestamp, payment_id: crypto.randomUUID() },
        { member_id: member4Id, member_name: 'خالد عمر (مجموعة أخرى)', national_id: '1000000004', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 0, paid_amount_halalas: 0, status: 'pending', paid_at: null, payment_id: null },
        { member_id: crypto.randomUUID(), member_name: 'فهد خالد', national_id: '1000000005', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 10000, paid_amount_halalas: 10000, status: 'paid', paid_at: timestamp, payment_id: crypto.randomUUID() },
        { member_id: crypto.randomUUID(), member_name: 'عبدالعزيز سعد', national_id: '1000000006', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 5000, paid_amount_halalas: 5000, status: 'partial', paid_at: timestamp, payment_id: crypto.randomUUID() },
        { member_id: crypto.randomUUID(), member_name: 'يوسف أحمد', national_id: '1000000007', share_amount: 10000, share_amount_halalas: 10000, paid_amount: 0, paid_amount_halalas: 0, status: 'pending', paid_at: null, payment_id: null },
      ],
      status: 'active',
      created_at: timestamp,
      created_by: 'mohsen',
    });

    const qitta2Id = crypto.randomUUID();
    await db.collection('qittat').doc(qitta2Id).set({
      name: 'قطة توزيع مخصص - 10 ريال',
      total_amount: 10,
      total_amount_halalas: 1000,
      participant_count: 2,
      amount_per_participant: 500,
      participants: [
        { member_id: member1Id, member_name: 'أحمد محمد (متأخر كامل)', national_id: '1000000001', share_amount: 600, share_amount_halalas: 600, paid_amount: 250, paid_amount_halalas: 250, status: 'partial', paid_at: timestamp, payment_id: crypto.randomUUID() },
        { member_id: member2Id, member_name: 'محمد علي (مدفوع جزئياً)', national_id: '1000000002', share_amount: 400, share_amount_halalas: 400, paid_amount: 0, paid_amount_halalas: 0, status: 'pending', paid_at: null, payment_id: null },
      ],
      status: 'active',
      created_at: timestamp,
      created_by: 'mohsen',
    });
    console.log('   ✅ 2 Qittat created\n');

    // ============================================
    // 9. CREATE GROUP LEADER USER
    // ============================================
    console.log('👑 Creating Group Leader User...');
    const leaderId = crypto.randomUUID();
    const leaderSalt = crypto.randomBytes(16).toString('hex');
    const leaderHash = hashPassword('leader123', leaderSalt);
    await db.collection('system_users').doc(leaderId).set({
      name: 'رئيس مجموعة الأصدقاء',
      username: 'group.leader.test',
      role: 'رئيس المجموعة',
      group_id: groupId,
      group_name: 'مجموعة الأصدقاء',
      permissions: ['dashboard', 'members', 'groups', 'subscriptions', 'payments', 'overdue', 'reports'],
      status: 'نشط',
      password_hash: leaderHash,
      password_salt: leaderSalt,
      created_at: timestamp,
    });
    await db.collection('groups').doc(groupId).update({ leaderId, leaderName: 'رئيس مجموعة الأصدقاء' });
    console.log('   ✅ Group Leader: group.leader.test / leader123\n');

    // ============================================
    // 10. CREATE QITTA MANAGER USER
    // ============================================
    console.log('🔐 Creating Qitta Manager User...');
    const qittaManagerId = crypto.randomUUID();
    const qittaSalt = crypto.randomBytes(16).toString('hex');
    const qittaHash = hashPassword('qitta123', qittaSalt);
    await db.collection('system_users').doc(qittaManagerId).set({
      name: 'مسؤول القطات التجريبي',
      username: 'qitta.manager.test',
      role: 'مسؤول القطات',
      group_id: null,
      group_name: '',
      permissions: ['qittat'],
      status: 'نشط',
      password_hash: hashPassword('qitta123', qittaSalt),
      password_salt: qittaSalt,
      created_at: timestamp,
    });
    console.log('   ✅ Qitta Manager: qitta.manager.test / qitta123\n');

    console.log('\n🎉 ALL TEST DATA SEEDED SUCCESSFULLY!');
    console.log('\n📊 Summary:');
    console.log('   • Year 1447H: Founding=100, Monthly=20, 12 months');
    console.log('   • 1 Group: "مجموعة الأصدقاء"');
    console.log('   • 4 Members with full subscriptions & dues for 1447H');
    console.log('   • Member 1: Full overdue (20 SAR month 1)');
    console.log('   • Member 2: Partial paid (5/20 SAR month 1)');
    console.log('   • Member 3: Fully paid');
    console.log('   • Member 4: Different group, overdue');
    console.log('   • 1 Partial payment record (5 SAR)');
    console.log('   • 1 Expense (100 SAR)');
    console.log('   • 1 Marriage Aid (5000 SAR)');
    console.log('   • 2 Qittat: Hotel (700 SAR, 7 participants), Custom (10 SAR, 2 participants)');
    console.log('   • Group Leader: group.leader.test / leader123');
    console.log('   • Qitta Manager: qitta.manager.test / qitta123');
    console.log('\n✅ Ready for comprehensive testing!\n');

  } catch (error) {
    console.error('❌ Error seeding test data:', error);
    throw error;
  }
}

seedTestData()
  .then(() => {
    console.log('\n✨ Seeding completed successfully');
    process.exit(0);
  })
  .catch((err) => {
    console.error('\n💥 Seeding failed:', err);
    process.exit(1);
  });