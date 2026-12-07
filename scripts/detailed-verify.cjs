const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue } = require('firebase-admin/firestore');

const admin = require('firebase-admin');

const OFFICIAL_MEMBERS = [
  'عبدالله بن شاكر الشريف',
  'مازن عبدالله',
  'شاكر عبدالله',
  'خالد عبدالله',
  'فيصل عبدالله',
  'فراس فيصل',
  'هشام بن فيصل',
  'سليمان عبدالله الشريف',
  'سيف سليمان',
  'هيثم بن سيف',
  'جميل سليمان',
  'أيمن سليمان',
  'طارق سليمان',
  'خالد سليمان',
  'طلال سليمان',
  'شرف عبدالله الشريف',
  'عبدالله شرف',
  'عمر بن شرف',
  'مهند شرف',
  'عمار شرف'
];

async function detailedVerification() {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  
  if (getApps().length === 0) {
    admin.initializeApp({ projectId: 'supervision-fund' });
  }
  
  const db = getFirestore();
  
  console.log('='.repeat(60));
  console.log('INDEPENDENT QA VERIFICATION - SUPERVISION FUND');
  console.log('='.repeat(60));
  
  // 1. Check all members
  console.log('\n### 1. MEMBERS VERIFICATION ###');
  const membersSnap = await db.collection('members').get();
  console.log(`Total members in Firestore: ${membersSnap.size}`);
  
  const officialMembers = [];
  const testMembers = [];
  
  for (const doc of membersSnap.docs) {
    const data = doc.data();
    const isOfficial = OFFICIAL_MEMBERS.includes(data.name);
    
    if (isOfficial) {
      officialMembers.push({ id: doc.id, ...data });
    } else {
      testMembers.push({ id: doc.id, ...data });
    }
  }
  
  console.log(`\n--- Official Members (${officialMembers.length}/20) ---`);
  officialMembers.forEach((m, i) => {
    console.log(`${i+1}. ${m.name} (serial: ${m.serial}) - Group: ${m.group_id} - Status: ${m.member_status}`);
    if (m.national_id) console.log(`   National ID: ${m.national_id}`);
    if (m.birth_date && m.birth_date._seconds) console.log(`   Birth Date: ${new Date(m.birth_date._seconds * 1000).toISOString().split('T')[0]}`);
  });
  
  console.log(`\n--- Test Members (${testMembers.length}) ---`);
  testMembers.forEach((m, i) => {
    console.log(`${i+1}. ${m.name} (serial: ${m.serial}) - Group: ${m.group_id} - Status: ${m.member_status}`);
  });
  
  // Check for duplicates
  const names = [...officialMembers, ...testMembers].map(m => m.name);
  const duplicates = names.filter((name, index) => names.indexOf(name) !== index);
  if (duplicates.length > 0) {
    console.log('\n❌ DUPLICATE NAMES FOUND:', [...new Set(duplicates)]);
  } else {
    console.log('\n✅ No duplicate names found');
  }
  
  // Check for missing official members
  const foundNames = officialMembers.map(m => m.name);
  const missing = OFFICIAL_MEMBERS.filter(n => !foundNames.includes(n));
  if (missing.length > 0) {
    console.log('\n❌ MISSING OFFICIAL MEMBERS:', missing);
  } else {
    console.log('\n✅ All 20 official members present');
  }
  
  // 2. Check Dues for 1447
  console.log('\n### 2. DUES VERIFICATION (Year 1447) ###');
  const duesSnap = await db.collection('dues').where('year', '==', 1447).get();
  console.log(`Total dues documents for 1447: ${duesSnap.size}`);
  
  const duesByMember = {};
  for (const doc of duesSnap.docs) {
    const data = doc.data();
    if (!duesByMember[data.member_id]) {
      duesByMember[data.member_id] = { name: data.member_name, dues: [] };
    }
    duesByMember[data.member_id].dues.push({
      type: data.type,
      month_key: data.month_key,
      due_halalas: data.due_halalas,
      paid_halalas: data.paid_halalas,
      status: data.status
    });
  }
  
  console.log('\n--- Dues per Member ---');
  let officialDuesCount = 0;
  let testDuesCount = 0;
  
  for (const [memberId, info] of Object.entries(duesByMember)) {
    const isOfficial = OFFICIAL_MEMBERS.includes(info.name);
    const count = info.dues.length;
    if (isOfficial) officialDuesCount += count;
    else testDuesCount += count;
    
    const founding = info.dues.filter(d => d.type === 'founding').length;
    const monthly = info.dues.filter(d => d.type === 'monthly').length;
    console.log(`  ${info.name}: ${count} dues (founding: ${founding}, monthly: ${monthly})`);
  }
  
  console.log(`\n--- Summary ---`);
  console.log(`Official members (20) × 13 dues = ${officialDuesCount} expected: 260`);
  console.log(`Test members (16) × 13 dues = ${testDuesCount} expected: 208`);
  console.log(`Total: ${officialDuesCount + testDuesCount} (expected 468)`);
  
  // 3. Check Year Config 1447
  console.log('\n### 3. YEAR CONFIG 1447 ###');
  const yearConfigDoc = await db.collection('year_configs').doc('1447').get();
  if (yearConfigDoc.exists) {
    const cfg = yearConfigDoc.data();
    console.log(`Founding Fee: ${cfg.founding_fee / 100} SAR`);
    console.log(`Monthly Fee: ${cfg.monthly_fee / 100} SAR`);
    console.log(`Months Count: ${cfg.months_count}`);
    console.log(`Total per member: ${(cfg.founding_fee + cfg.monthly_fee * cfg.months_count) / 100} SAR`);
  }
  
  // 4. Check Groups
  console.log('\n### 4. GROUPS ###');
  const groupsSnap = await db.collection('groups').get();
  for (const doc of groupsSnap.docs) {
    const data = doc.data();
    console.log(`  ${data.name} (${doc.id}) - Leader: ${data.leader_name}`);
  }
  
  // 5. Check System Users
  console.log('\n### 5. SYSTEM USERS ###');
  const usersSnap = await db.collection('system_users').get();
  for (const doc of usersSnap.docs) {
    const data = doc.data();
    console.log(`  ${data.name} - Role: ${data.role} - Group: ${data.group_id}`);
  }
  
  // 6. Check Member Subscriptions
  console.log('\n### 6. MEMBER SUBSCRIPTIONS ###');
  const subsSnap = await db.collection('member_subscriptions').where('year', '==', 1447).get();
  console.log(`Subscriptions for 1447: ${subsSnap.size}`);
  
  // 7. Check Payments
  console.log('\n### 7. PAYMENTS ###');
  const paymentsSnap = await db.collection('payments').get();
  console.log(`Total payments: ${paymentsSnap.size}`);
  
  // 8. Check Qittat
  console.log('\n### 8. QITTAT ###');
  const qittatSnap = await db.collection('qittat').get();
  console.log(`Total qittat: ${qittatSnap.size}`);
  for (const doc of qittatSnap.docs) {
    const data = doc.data();
    console.log(`  ${data.name} - Total: ${data.total_amount_halalas / 100} SAR - Status: ${data.status} - Participants: ${data.participants?.length || 0}`);
  }
  
  // 9. Check Marriage Aids
  console.log('\n### 9. MARRIAGE AIDS ###');
  const aidsSnap = await db.collection('marriage_aids').get();
  console.log(`Total marriage aids: ${aidsSnap.size}`);
  
  // 10. Check Expenses
  console.log('\n### 10. EXPENSES ###');
  const expensesSnap = await db.collection('expenses').get();
  console.log(`Total expenses: ${expensesSnap.size}`);
  
  // 11. Check Fund Settings
  console.log('\n### 11. FUND SETTINGS ###');
  const settingsDoc = await db.collection('fund_settings').doc('default').get();
  if (settingsDoc.exists) {
    console.log('Fund settings exist:', Object.keys(settingsDoc.data()));
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('VERIFICATION COMPLETE');
  console.log('='.repeat(60));
  
  process.exit(0);
}

detailedVerification().catch(console.error);

