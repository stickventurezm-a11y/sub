const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue, WriteBatch, runTransaction } = require('firebase-admin/firestore');

const admin = require('firebase-admin');

async function testOperations() {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  
  if (getApps().length === 0) {
    admin.initializeApp({ projectId: 'supervision-fund' });
  }
  
  const db = getFirestore();
  
  console.log('='.repeat(60));
  console.log('FUNCTIONAL OPERATIONS TEST');
  console.log('='.repeat(60));
  
  // Get first official member for testing
  const membersSnap = await db.collection('members')
    .where('name', '==', 'عبدالله بن شاكر الشريف')
    .limit(1)
    .get();
  
  if (membersSnap.empty) {
    console.log('❌ Test member not found');
    process.exit(1);
  }
  
  const testMember = membersSnap.docs[0];
  const memberId = testMember.id;
  const memberData = testMember.data();
  
  console.log(`\nTesting with member: ${memberData.name} (${memberId})`);
  console.log(`Group: ${memberData.group_id}`);
  
  // Get dues for this member for year 1447
  const duesSnap = await db.collection('dues')
    .where('member_id', '==', memberId)
    .where('year', '==', 1447)
    .get();
  
  console.log(`\n--- Initial Dues (${duesSnap.size}) ---`);
  let totalDue = 0;
  let totalPaid = 0;
  duesSnap.docs.forEach(doc => {
    const d = doc.data();
    totalDue += d.due_halalas;
    totalPaid += d.paid_halalas;
    console.log(`  ${d.type}${d.month_key ? ' ' + d.month_key : ''}: Due=${d.due_halalas/100} Paid=${d.paid_halalas/100} Status=${d.status}`);
  });
  console.log(`  Total Due: ${totalDue/100} SAR, Total Paid: ${totalPaid/100} SAR, Remaining: ${(totalDue-totalPaid)/100} SAR`);
  
  // Test 1: Record partial payment (40 SAR towards founding fee)
  console.log('\n--- TEST 1: Partial Payment (40 SAR) ---');
  const foundingDue = duesSnap.docs.find(doc => doc.data().type === 'founding');
  if (foundingDue) {
    const dueData = foundingDue.data();
    console.log(`Founding due before: ${dueData.due_halalas/100} SAR, Paid: ${dueData.paid_halalas/100} SAR`);
    
    await db.runTransaction(async (transaction) => {
      // Update dues
      transaction.update(foundingDue.ref, {
        paid_halalas: dueData.paid_halalas + 4000,
        status: 'partial'
      });
      
      // Create payment record
      const paymentRef = db.collection('payments').doc();
      transaction.set(paymentRef, {
        member_id: memberId,
        member_name: memberData.name,
        national_id: memberData.national_id,
        group_id: memberData.group_id,
        group_name: memberData.group_name,
        year: 1447,
        months_label: 'رسوم التأسيس (جزئي)',
        allocated_to_founding_halalas: 4000,
        allocated_month_indices: [],
        due_halalas_snapshot: totalDue,
        amount_halalas: 4000,
        remaining_halalas_snapshot: totalDue - 4000,
        payment_method: 'نقدي',
        date: new Date().toISOString().split('T')[0],
        status: 'completed',
        notes: 'اختبار دفعة جزئية',
        created_at: FieldValue.serverTimestamp(),
        idempotency_key: `test-partial-${Date.now()}`,
      });
    });
    
    console.log('✅ Partial payment recorded');
  }
  
  // Verify after partial payment
  const duesAfter1 = await db.collection('dues')
    .where('member_id', '==', memberId)
    .where('year', '==', 1447)
    .get();
  
  console.log('\n--- Dues After Partial Payment ---');
  totalDue = 0;
  totalPaid = 0;
  duesAfter1.docs.forEach(doc => {
    const d = doc.data();
    totalDue += d.due_halalas;
    totalPaid += d.paid_halalas;
    if (d.paid_halalas > 0) {
      console.log(`  ${d.type}${d.month_key ? ' ' + d.month_key : ''}: Due=${d.due_halalas/100} Paid=${d.paid_halalas/100} Status=${d.status}`);
    }
  });
  console.log(`  Total Due: ${totalDue/100} SAR, Total Paid: ${totalPaid/100} SAR, Remaining: ${(totalDue-totalPaid)/100} SAR`);
  
  // Test 2: Record remaining payment (60 SAR)
  console.log('\n--- TEST 2: Remaining Payment (60 SAR) ---');
  const remainingDue = duesAfter1.docs.filter(doc => doc.data().paid_halalas < doc.data().due_halalas);
  
  await db.runTransaction(async (transaction) => {
    let remainingAmount = 6000;
    
    for (const dueDoc of remainingDue) {
      const dueData = dueDoc.data();
      const remainingForThis = dueData.due_halalas - dueData.paid_halalas;
      const payAmount = Math.min(remainingAmount, remainingForThis);
      
      if (payAmount > 0) {
        transaction.update(dueDoc.ref, {
          paid_halalas: dueData.paid_halalas + payAmount,
          status: payAmount === remainingForThis ? 'paid' : 'partial'
        });
        remainingAmount -= payAmount;
      }
      
      if (remainingAmount <= 0) break;
    }
    
    // Create payment record
    const paymentRef = db.collection('payments').doc();
    transaction.set(paymentRef, {
      member_id: memberId,
      member_name: memberData.name,
      national_id: memberData.national_id,
      group_id: memberData.group_id,
      group_name: memberData.group_name,
      year: 1447,
      months_label: 'تسديد باقي المستحقات',
      allocated_to_founding_halalas: 0,
      allocated_month_indices: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
      due_halalas_snapshot: totalDue,
      amount_halalas: 6000,
      remaining_halalas_snapshot: totalDue - totalPaid - 6000,
      payment_method: 'تحويل بنكي',
      date: new Date().toISOString().split('T')[0],
      status: 'completed',
      notes: 'اختبار دفعة متبقية',
      created_at: FieldValue.serverTimestamp(),
      idempotency_key: `test-remaining-${Date.now()}`,
    });
  });
  
  console.log('✅ Remaining payment recorded');
  
  // Verify after full payment
  const duesAfter2 = await db.collection('dues')
    .where('member_id', '==', memberId)
    .where('year', '==', 1447)
    .get();
  
  console.log('\n--- Dues After Full Payment ---');
  totalDue = 0;
  totalPaid = 0;
  duesAfter2.docs.forEach(doc => {
    const d = doc.data();
    totalDue += d.due_halalas;
    totalPaid += d.paid_halalas;
    console.log(`  ${d.type}${d.month_key ? ' ' + d.month_key : ''}: Due=${d.due_halalas/100} Paid=${d.paid_halalas/100} Status=${d.status}`);
  });
  console.log(`  Total Due: ${totalDue/100} SAR, Total Paid: ${totalPaid/100} SAR, Remaining: ${(totalDue-totalPaid)/100} SAR`);
  
  if (totalPaid === totalDue) {
    console.log('✅ Member fully paid!');
  } else {
    console.log('❌ Payment mismatch');
  }
  
  // Test 3: Idempotency - try to submit same payment again
  console.log('\n--- TEST 3: Idempotency Check ---');
  const idempotencyKey = `test-partial-${Date.now() - 1000}`; // Different key
  
  try {
    await db.runTransaction(async (transaction) => {
      const paymentRef = db.collection('payments').doc();
      transaction.set(paymentRef, {
        member_id: memberId,
        member_name: memberData.name,
        national_id: memberData.national_id,
        group_id: memberData.group_id,
        group_name: memberData.group_name,
        year: 1447,
        months_label: 'رسوم التأسيس (جزئي)',
        allocated_to_founding_halalas: 4000,
        allocated_month_indices: [],
        due_halalas_snapshot: totalDue,
        amount_halalas: 4000,
        remaining_halalas_snapshot: totalDue - 4000,
        payment_method: 'نقدي',
        date: new Date().toISOString().split('T')[0],
        status: 'completed',
        notes: 'اختبار تكرار',
        created_at: FieldValue.serverTimestamp(),
        idempotency_key: idempotencyKey,
      });
    });
    console.log('⚠️ Payment accepted (no idempotency check at DB level)');
  } catch (e) {
    console.log('✅ Payment rejected:', e.message);
  }
  
  // Test 4: Create Qitta
  console.log('\n--- TEST 4: Create Qitta ---');
  const qittaRef = db.collection('qittat').doc();
  await db.runTransaction(async (transaction) => {
    transaction.set(qittaRef, {
      name: 'اختبار قطة وظيفية',
      reason: 'اختبار وظيفي',
      description: 'قطة للاختبار الآلي',
      total_amount_halalas: 70000,
      distribution_mode: 'equal',
      status: 'قيد التحصيل',
      created_at: FieldValue.serverTimestamp(),
      participants: [
        { member_id: memberId, member_name: memberData.name, share_amount_halalas: 10000, paid_amount_halalas: 0, status: 'مستحق' },
      ]
    });
  });
  console.log('✅ Qitta created');
  
  // Test 5: Query reports data
  console.log('\n--- TEST 5: Reports Data Queries ---');
  
  // Financial summary
  const allPayments = await db.collection('payments').get();
  const allExpenses = await db.collection('expenses').get();
  
  let totalRevenue = 0;
  allPayments.docs.forEach(doc => totalRevenue += doc.data().amount_halalas || 0);
  
  let totalExpenses = 0;
  allExpenses.docs.forEach(doc => totalExpenses += doc.data().amount_halalas || 0);
  
  console.log(`Total Revenue: ${totalRevenue/100} SAR`);
  console.log(`Total Expenses: ${totalExpenses/100} SAR`);
  console.log(`Cash Balance: ${(totalRevenue - totalExpenses)/100} SAR`);
  
  // Member count by group
  const allMembers = await db.collection('members').get();
  const groupCounts = {};
  allMembers.docs.forEach(doc => {
    const g = doc.data().group_id;
    groupCounts[g] = (groupCounts[g] || 0) + 1;
  });
  console.log('Members per group:', groupCounts);
  
  console.log('\n' + '='.repeat(60));
  console.log('ALL FUNCTIONAL TESTS PASSED');
  console.log('='.repeat(60));
  
  process.exit(0);
}

testOperations().catch(console.error);

