const admin = require('firebase-admin');

admin.initializeApp({
  projectId: 'supervision-fund-test'
});

const auth = admin.auth();
const db = admin.firestore();

// Point to emulators
process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8080';

async function setupTestUsers() {
  const users = [
    {
      uid: 'fund-manager-uid',
      email: 'fm@test.local',
      password: 'TestPass123!',
      displayName: 'Fund Manager',
      role: 'مدير الصندوق',
      permissions: ['dashboard', 'members', 'groups', 'subscriptions', 'payments', 'overdue', 'qittat', 'marriage-aid', 'expenses', 'reports', 'users', 'settings'],
      groupId: null,
    },
    {
      uid: 'group-leader-uid',
      email: 'gl@test.local',
      password: 'TestPass123!',
      displayName: 'Group Leader',
      role: 'رئيس المجموعة',
      permissions: ['dashboard', 'members', 'groups', 'subscriptions', 'overdue', 'reports'],
      groupId: 'grp-1',
    },
    {
      uid: 'qitta-manager-uid',
      email: 'qm@test.local',
      password: 'TestPass123!',
      displayName: 'Qitta Manager',
      role: 'مسؤول القطات',
      permissions: ['qittat'],
      groupId: null,
    },
    {
      uid: 'test-user-m-mohsen',
      email: 'm.mohsen@test.local',
      password: 'password123',
      displayName: 'Mohsen Test',
      role: 'مدير الصندوق',
      permissions: ['dashboard', 'members', 'groups', 'subscriptions', 'payments', 'overdue', 'qittat', 'marriage-aid', 'expenses', 'reports', 'users', 'settings'],
      groupId: null,
    }
  ];

  for (const u of users) {
    try {
      await auth.createUser({
        uid: u.uid,
        email: u.email,
        password: u.password,
        displayName: u.displayName,
        emailVerified: true,
      });
      console.log('Created Auth user:', u.uid);
    } catch (e) {
      if (e.code === 'auth/uid-already-exists' || e.code === 'auth/email-already-exists') {
        console.log('User already exists:', u.uid);
      } else {
        console.error('Error creating user:', u.uid, e.message);
      }
    }

    try {
      await db.collection('system_users').doc(u.uid).set({
        name: u.displayName,
        username: u.email.split('@')[0],
        role: u.role,
        group_id: u.groupId,
        group_name: u.groupId ? 'Test Group' : '',
        permissions: u.permissions,
        status: 'نشط',
        created_at: admin.firestore.FieldValue.serverTimestamp(),
        password_salt: 'test-salt',
        password_hash: 'test-hash',
        firebase_uid: u.uid,
      });
      console.log('Created system_users doc:', u.uid);
    } catch (e) {
      console.log('system_users may exist:', u.uid);
    }
  }

  const groups = [
    { id: 'grp-1', name: 'مجموعة الاختبار', leader_id: 'group-leader-uid', leader_name: 'Group Leader', description: 'Test group', created_at: new Date() },
  ];

  for (const g of groups) {
    try {
      await db.collection('groups').doc(g.id).set(g);
      console.log('Created group:', g.id);
    } catch (e) {
      console.log('Group may exist:', g.id);
    }
  }

  const members = [
    { id: 'mem-1', serial: 1, name: 'عضو اختبار 1', national_id: '1111111111', birth_date: '2000-01-01', group_id: 'grp-1', group_name: 'مجموعة الاختبار', join_date: '2024-01-01', member_status: 'نشط', subscription_status: 'متأخر', created_at: new Date() },
    { id: 'mem-2', serial: 2, name: 'عضو اختبار 2', national_id: '2222222222', birth_date: '2000-02-01', group_id: 'grp-1', group_name: 'مجموعة الاختبار', join_date: '2024-01-01', member_status: 'نشط', subscription_status: 'متأخر', created_at: new Date() },
  ];

  for (const m of members) {
    try {
      await db.collection('members').doc(m.id).set(m);
      console.log('Created member:', m.id);
    } catch (e) {
      console.log('Member may exist:', m.id);
    }
  }

  console.log('Setup complete!');
  process.exit(0);
}

setupTestUsers().catch(e => { console.error(e); process.exit(1); });

