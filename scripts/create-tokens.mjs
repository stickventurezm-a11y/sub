import pkg from 'firebase-admin';
const { initializeApp, applicationDefault } = pkg;
import { getAuth } from 'firebase-admin/auth';

const app = initializeApp({
  projectId: 'supervision-fund',
  credential: applicationDefault(),
});

const adminAuth = getAuth(app);

async function createCustomToken(uid, claims = {}) {
  try {
    const customToken = await adminAuth.createCustomToken(uid, claims);
    console.log(`✅ Custom token created for ${uid}`);
    return customToken;
  } catch (error) {
    console.error('❌ Error creating custom token:', error);
    throw error;
  }
}

async function main() {
  const fundManagerToken = await createCustomToken('test-fund-manager-uid', { 
    role: 'مدير الصندوق', 
    admin: true 
  });
  
  const groupLeaderToken = await createCustomToken('test-group-leader-uid', { 
    role: 'رئيس المجموعة', 
    groupId: 'test-group-1' 
  });
  
  console.log('\n📋 Custom Tokens:');
  console.log('Fund Manager:', fundManagerToken);
  console.log('Group Leader:', groupLeaderToken);
  
  const fs = await import('fs');
  fs.writeFileSync('tests/.auth/custom-tokens.json', JSON.stringify({
    fundManager: fundManagerToken,
    groupLeader: groupLeaderToken,
  }, null, 2));
  
  console.log('\n✅ Tokens saved to tests/.auth/custom-tokens.json');
}

main().catch(console.error);