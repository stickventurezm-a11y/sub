const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore, Timestamp, FieldValue } = require('firebase-admin/firestore');

const admin = require('firebase-admin');

async function verifyData() {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  
  if (getApps().length === 0) {
    admin.initializeApp({ projectId: 'supervision-fund' });
  }
  
  const db = getFirestore();
  
  // Check members
  const membersSnap = await db.collection('members').get();
  console.log(`Members: ${membersSnap.size}`);
  
  // Check official members (first 20)
  const officialMembers = membersSnap.docs.filter(doc => {
    const data = doc.data();
    return data.serial && data.serial <= 20;
  });
  console.log(`Official members (serial 1-20): ${officialMembers.length}`);
  
  // Check year configs
  const yearConfigsSnap = await db.collection('year_configs').get();
  console.log(`Year configs: ${yearConfigsSnap.size}`);
  yearConfigsSnap.docs.forEach(doc => {
    console.log(`  Year ${doc.id}:`, doc.data());
  });
  
  // Check groups
  const groupsSnap = await db.collection('groups').get();
  console.log(`Groups: ${groupsSnap.size}`);
  groupsSnap.docs.forEach(doc => {
    console.log(`  ${doc.id}: ${doc.data().name}`);
  });
  
  // Check system_users
  const usersSnap = await db.collection('system_users').get();
  console.log(`System users: ${usersSnap.size}`);
  usersSnap.docs.forEach(doc => {
    console.log(`  ${doc.id}: ${doc.data().name} (${doc.data().role})`);
  });
  
  // Check member_subscriptions
  const subsSnap = await db.collection('member_subscriptions').get();
  console.log(`Member subscriptions: ${subsSnap.size}`);
  
  // Check dues
  const duesSnap = await db.collection('dues').get();
  console.log(`Dues: ${duesSnap.size}`);
  
  process.exit(0);
}

verifyData().catch(console.error);

