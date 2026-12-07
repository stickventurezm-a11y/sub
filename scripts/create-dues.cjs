const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue, WriteBatch } = require('firebase-admin/firestore');

const admin = require('firebase-admin');

async function createDuesForYear(year) {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  
  if (getApps().length === 0) {
    admin.initializeApp({ projectId: 'supervision-fund' });
  }
  
  const db = getFirestore();
  
  // Get year config
  const yearConfigDoc = await db.collection('year_configs').doc(String(year)).get();
  if (!yearConfigDoc.exists) {
    console.error(`❌ Year config for ${year} not found`);
    process.exit(1);
  }
  const yearConfig = yearConfigDoc.data();
  console.log(`Year config for ${year}:`, yearConfig);
  
  // Get active members
  const membersSnap = await db.collection('members')
    .where('member_status', '==', 'نشط')
    .get();
  console.log(`Active members: ${membersSnap.size}`);
  
  // Get existing dues for this year
  const existingDues = await db.collection('dues')
    .where('year', '==', year)
    .get();
  console.log(`Existing dues for ${year}: ${existingDues.size}`);
  
  if (existingDues.size > 0) {
    console.log('Dues already exist for this year. Skipping creation.');
    process.exit(0);
  }
  
  // Create dues for each member
  const batch = db.batch();
  let count = 0;
  
  for (const memberDoc of membersSnap.docs) {
    const member = memberDoc.data();
    const memberId = memberDoc.id;
    
    // Founding fee due
    if (yearConfig.founding_fee > 0) {
      const foundingDueRef = db.collection('dues').doc();
      batch.set(foundingDueRef, {
        member_id: memberId,
        member_name: member.name,
        national_id: member.national_id,
        group_id: member.group_id,
        group_name: member.group_name,
        year: year,
        type: 'founding',
        month_key: null,
        due_halalas: yearConfig.founding_fee,
        paid_halalas: 0,
        status: 'unpaid',
        due_date: null,
        created_at: FieldValue.serverTimestamp(),
      });
      count++;
    }
    
    // Monthly dues
    for (let month = 1; month <= yearConfig.months_count; month++) {
      const monthKey = String(month).padStart(2, '0');
      const monthDueRef = db.collection('dues').doc();
      batch.set(monthDueRef, {
        member_id: memberId,
        member_name: member.name,
        national_id: member.national_id,
        group_id: member.group_id,
        group_name: member.group_name,
        year: year,
        type: 'monthly',
        month_key: monthKey,
        due_halalas: yearConfig.monthly_fee,
        paid_halalas: 0,
        status: 'unpaid',
        due_date: null,
        created_at: FieldValue.serverTimestamp(),
      });
      count++;
    }
  }
  
  console.log(`Creating ${count} dues documents...`);
  await batch.commit();
  console.log('✅ Dues created successfully!');
  
  process.exit(0);
}

const year = parseInt(process.argv[2]) || 1447;
createDuesForYear(year).catch(console.error);

