import { initializeApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { readFileSync } from 'fs';

const serviceAccount = JSON.parse(readFileSync('serviceAccountKey.json', 'utf8'));

initializeApp({
  credential: cert(serviceAccount),
  projectId: serviceAccount.project_id
});

const auth = getAuth();

async function checkUser() {
  const uid = 'v6RsUAUA4SOnOTie3wYaVsTiUfr1';
  
  try {
    const user = await auth.getUser(uid);
    console.log('User:', user.email, user.uid);
    console.log('Custom Claims:', JSON.stringify(user.customClaims, null, 2));
    console.log('Disabled:', user.disabled);
    console.log('Email Verified:', user.emailVerified);
  } catch (e) {
    console.error('Error:', e);
  }
}

checkUser();