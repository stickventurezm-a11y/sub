const { initializeApp, getApps } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');

const admin = require('firebase-admin');

const mockUsers = [
  {
    id: 'm.mohsen',
    email: 'm.mohsen@supervision-fund.local',
    password: 'ishraf2026',
    displayName: 'محمد محسن',
    role: 'fund_manager',
    groupId: null,
    permissions: ['dashboard','members','groups','subscriptions','payments','overdue','qittat','marriage-aid','expenses','reports','users','settings'],
  },
  {
    id: 'a.abdullah',
    email: 'a.abdullah@supervision-fund.local',
    password: 'ishraf2026',
    displayName: 'أحمد عبدالله',
    role: 'group_leader',
    groupId: 'grp-1',
    permissions: ['dashboard','members','subscriptions','payments','overdue','qittat','marriage-aid','expenses','reports'],
  },
  {
    id: 'f.ali',
    email: 'f.ali@supervision-fund.local',
    password: 'ishraf2026',
    displayName: 'فهد علي',
    role: 'group_leader',
    groupId: 'grp-2',
    permissions: ['dashboard','members','subscriptions','payments','overdue','qittat','marriage-aid','expenses','reports'],
  },
  {
    id: 't.abdullah',
    email: 't.abdullah@supervision-fund.local',
    password: 'ishraf2026',
    displayName: 'تركي عبدالله',
    role: 'group_leader',
    groupId: 'grp-3',
    permissions: ['dashboard','members','subscriptions','payments','overdue','qittat','marriage-aid','expenses','reports'],
  },
  {
    id: 'a.saleh',
    email: 'a.saleh@supervision-fund.local',
    password: 'ishraf2026',
    displayName: 'عبدالرحمن صالح',
    role: 'group_leader',
    groupId: 'grp-4',
    permissions: ['dashboard','members','subscriptions','payments','overdue','qittat','marriage-aid','expenses','reports'],
  },
  {
    id: 'q.manager',
    email: 'q.manager@supervision-fund.local',
    password: 'ishraf2026',
    displayName: 'مسؤول القطات',
    role: 'qitta_manager',
    groupId: null,
    permissions: ['dashboard','qittat','reports'],
  },
];

async function createUsers() {
  process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
  process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
  
  if (getApps().length === 0) {
    admin.initializeApp({ projectId: 'supervision-fund' });
  }
  
  const auth = getAuth();
  const db = getFirestore();
  
  for (const user of mockUsers) {
    try {
      const userRecord = await auth.createUser({
        uid: user.id,
        email: user.email,
        password: user.password,
        displayName: user.displayName,
      });
      
      await auth.setCustomUserClaims(userRecord.uid, {
        role: user.role,
        group_id: user.groupId,
        permissions: user.permissions,
      });
      
      console.log(`✅ Created user: ${user.displayName} (${user.role})`);
    } catch (error) {
      if (error.code === 'auth/uid-already-exists') {
        console.log(`⚠️ User already exists: ${user.displayName}, updating claims...`);
        await auth.setCustomUserClaims(user.id, {
          role: user.role,
          group_id: user.groupId,
          permissions: user.permissions,
        });
      } else {
        console.error(`❌ Failed for ${user.displayName}:`, error.message);
      }
    }
  }
  
  console.log('\n🎉 All users created!');
  process.exit(0);
}

createUsers().catch(console.error);

