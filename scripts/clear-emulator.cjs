const { initializeApp, getApps } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');

const admin = require('firebase-admin');

async function clearAllCollections() {
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  
  if (getApps().length === 0) {
    admin.initializeApp({ projectId: 'supervision-fund' });
  }
  
  const db = getFirestore();
  
  const collections = [
    'members',
    'groups',
    'year_configs',
    'member_subscriptions',
    'payments',
    'qittat',
    'marriage_aids',
    'expenses',
    'fund_settings',
    'system_users',
    'dues',
    'cash_transactions',
    'financial_transactions',
    'audit_logs',
    'member_directory'
  ];
  
  for (const collName of collections) {
    const snap = await db.collection(collName).get();
    if (snap.size > 0) {
      const batch = db.batch();
      snap.docs.forEach(doc => batch.delete(doc.ref));
      await batch.commit();
      console.log(`Cleared ${snap.size} documents from ${collName}`);
    }
  }
  
  console.log('\n✅ All collections cleared');
  process.exit(0);
}

clearAllCollections().catch(console.error);

