import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { readFileSync } from 'fs';

const serviceAccount = JSON.parse(readFileSync('serviceAccountKey.json', 'utf8'));

initializeApp({
  credential: cert(serviceAccount),
  projectId: serviceAccount.project_id
});

const auth = getAuth();
const db = getFirestore();

async function setupTestData() {
  console.log('Setting up test data...\n');

  // 1. Verify admin user exists and has correct data
  const adminUid = 'kq4dZXU8UIdbJmBAvyzLpLyDr8f2';
  
  try {
    const adminUser = await auth.getUser(adminUid);
    console.log('✅ Admin user exists:', adminUser.email, adminUser.uid);
    
    // Check Custom Claims
    const claims = adminUser.customClaims || {};
    console.log('Current Custom Claims:', JSON.stringify(claims, null, 2));
    
    // Update Custom Claims if needed
    const expectedClaims = {
      role: 'مدير الصندوق',
      group_id: null,
      permissions: [
        "dashboard", "members", "groups", "subscriptions", "payments",
        "overdue", "qittat", "marriage-aid", "expenses", "reports", "users", "settings"
      ],
      status: 'نشط',
    };
    
    if (JSON.stringify(claims) !== JSON.stringify(expectedClaims)) {
      await auth.setCustomUserClaims(adminUid, expectedClaims);
      console.log('✅ Updated Custom Claims for admin');
    } else {
      console.log('✅ Custom Claims already correct');
    }
  } catch (e) {
    console.error('Error checking admin:', e);
  }

  // 2. Create test group
  console.log('\n--- Creating Test Group ---');
  let groupId;
  try {
    const existingGroups = await db.collection('groups')
      .where('name', '==', 'مجموعة الاختبار')
      .limit(1)
      .get();
    
    if (!existingGroups.empty) {
      groupId = existingGroups.docs[0].id;
      console.log('Test group already exists:', groupId);
    } else {
      const groupRef = db.collection('groups').doc();
      groupId = groupRef.id;
      await groupRef.set({
        name: 'مجموعة الاختبار',
        leader_id: null,
        leader_user_id: null,
        leader_name: 'قائد المجموعة',
        description: 'مجموعة للاختبار',
        created_at: FieldValue.serverTimestamp(),
        archived: false,
        deleted: false,
      });
      console.log('✅ Created test group:', groupId);
    }
  } catch (e) {
    console.error('Error creating group:', e);
  }

  // 3. Create Group Leader user
  console.log('\n--- Creating Group Leader ---');
  let leaderUid;
  const leaderEmail = 'group.leader@supervision-fund.local';
  
  try {
    const existingLeader = await auth.getUserByEmail(leaderEmail);
    leaderUid = existingLeader.uid;
    console.log('Group leader already exists:', leaderUid);
    
    // Update claims
    await auth.setCustomUserClaims(leaderUid, {
      role: 'رئيس المجموعة',
      group_id: groupId,
      permissions: ["dashboard","members","groups","subscriptions","overdue","reports"],
      status: 'نشط',
    });
    console.log('✅ Updated Custom Claims for group leader');
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      const userRecord = await auth.createUser({
        email: leaderEmail,
        password: 'LeaderPass123!',
        displayName: 'قائد مجموعة الاختبار',
        disabled: false,
        emailVerified: true,
      });
      leaderUid = userRecord.uid;
      console.log('✅ Created group leader:', leaderUid);
      
      // Create system_users document
      await db.collection('system_users').doc(leaderUid).set({
        name: 'قائد مجموعة الاختبار',
        username: 'group.leader',
        role: 'رئيس المجموعة',
        group_id: groupId,
        group_name: 'مجموعة الاختبار',
        permissions: ["dashboard","members","groups","subscriptions","overdue","reports"],
        status: 'نشط',
        created_at: FieldValue.serverTimestamp(),
        firebase_uid: leaderUid,
      });
      console.log('✅ Created system_users document for leader');
      
      // Set claims
      await auth.setCustomUserClaims(leaderUid, {
        role: 'رئيس المجموعة',
        group_id: groupId,
        permissions: ["dashboard","members","groups","subscriptions","overdue","reports"],
        status: 'نشط',
      });
      console.log('✅ Set Custom Claims for leader');
    } else {
      throw e;
    }
  }

  // 4. Update group with leader info
  if (groupId && leaderUid) {
    await db.collection('groups').doc(groupId).update({
      leader_id: leaderUid,
      leader_user_id: leaderUid,
      leader_name: 'قائد مجموعة الاختبار',
    });
    console.log('✅ Updated group with leader info');
  }

  // 5. Create Qitta Manager (optional)
  console.log('\n--- Creating Qitta Manager ---');
  const qittaEmail = 'qitta.manager@supervision-fund.local';
  
  try {
    const existingQitta = await auth.getUserByEmail(qittaEmail);
    console.log('Qitta manager already exists:', existingQitta.uid);
    
    await auth.setCustomUserClaims(existingQitta.uid, {
      role: 'مسؤول القطات',
      group_id: null,
      permissions: ["qittat"],
      status: 'نشط',
    });
    console.log('✅ Updated Custom Claims for qitta manager');
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      const userRecord = await auth.createUser({
        email: qittaEmail,
        password: 'QittaPass123!',
        displayName: 'مسؤول القطات',
        disabled: false,
        emailVerified: true,
      });
      console.log('✅ Created qitta manager:', userRecord.uid);
      
      await db.collection('system_users').doc(userRecord.uid).set({
        name: 'مسؤول القطات',
        username: 'qitta.manager',
        role: 'مسؤول القطات',
        group_id: null,
        group_name: '',
        permissions: ["qittat"],
        status: 'نشط',
        created_at: FieldValue.serverTimestamp(),
        firebase_uid: userRecord.uid,
      });
      console.log('✅ Created system_users document for qitta manager');
      
      await auth.setCustomUserClaims(userRecord.uid, {
        role: 'مسؤول القطات',
        group_id: null,
        permissions: ["qittat"],
        status: 'نشط',
      });
      console.log('✅ Set Custom Claims for qitta manager');
    } else {
      throw e;
    }
  }

  console.log('\n✅ Test data setup complete!');
  console.log('\n--- Test Credentials ---');
  console.log('Admin: admin@supervision-fund.local / AdminPass123!');
  console.log('Group Leader: group.leader@supervision-fund.local / LeaderPass123!');
  console.log('Qitta Manager: qitta.manager@supervision-fund.local / QittaPass123!');
}

setupTestData().catch(console.error);