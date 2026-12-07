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

async function createTestUser() {
  console.log('Creating test user for Playwright tests...\n');

  const email = 'm.mohsen@supervision-fund.local';
  const password = 'password123';
  const name = 'م. محسن';
  const username = 'm.mohsen';

  try {
    // Check if user already exists
    try {
      const existing = await auth.getUserByEmail(email);
      console.log('Test user already exists:', existing.uid);
      
      // Update claims
      await auth.setCustomUserClaims(existing.uid, {
        role: 'مدير الصندوق',
        group_id: null,
        permissions: [
          "dashboard", "members", "groups", "subscriptions", "payments",
          "overdue", "qittat", "marriage-aid", "expenses", "reports", "users", "settings"
        ],
        status: 'نشط',
      });
      console.log('✅ Updated Custom Claims for test user');
      
      // Ensure system_users document exists
      const userDoc = await db.collection('system_users').doc(existing.uid).get();
      if (!userDoc.exists) {
        await db.collection('system_users').doc(existing.uid).set({
          name: name.trim(),
          username: username.trim().toLowerCase(),
          role: 'مدير الصندوق',
          group_id: null,
          group_name: '',
          permissions: [
            "dashboard", "members", "groups", "subscriptions", "payments",
            "overdue", "qittat", "marriage-aid", "expenses", "reports", "users", "settings"
          ],
          status: 'نشط',
          created_at: FieldValue.serverTimestamp(),
          firebase_uid: existing.uid,
        });
        console.log('✅ Created system_users document for test user');
      }
      
      return existing.uid;
    } catch (e) {
      if (e.code !== 'auth/user-not-found') throw e;
    }

    // Create Firebase Auth user
    const userRecord = await auth.createUser({
      email,
      password,
      displayName: name,
      disabled: false,
      emailVerified: true,
    });

    console.log('Created test user:', userRecord.uid);

    // Create Firestore document
    const userData = {
      name: name.trim(),
      username: username.trim().toLowerCase(),
      role: 'مدير الصندوق',
      group_id: null,
      group_name: '',
      permissions: [
        "dashboard", "members", "groups", "subscriptions", "payments",
        "overdue", "qittat", "marriage-aid", "expenses", "reports", "users", "settings"
      ],
      status: 'نشط',
      created_at: FieldValue.serverTimestamp(),
      firebase_uid: userRecord.uid,
    };

    await db.collection('system_users').doc(userRecord.uid).set(userData);
    console.log('Created system_users document');

    // Set Custom Claims
    await auth.setCustomUserClaims(userRecord.uid, {
      role: 'مدير الصندوق',
      group_id: null,
      permissions: [
        "dashboard", "members", "groups", "subscriptions", "payments",
        "overdue", "qittat", "marriage-aid", "expenses", "reports", "users", "settings"
      ],
      status: 'نشط',
    });
    console.log('Set Custom Claims');

    console.log('✅ Test user created successfully!');
    console.log('UID:', userRecord.uid);
    console.log('Email:', email);
    console.log('Password:', password);

  } catch (error) {
    console.error('Error:', error);
    process.exit(1);
  }
}

createTestUser();