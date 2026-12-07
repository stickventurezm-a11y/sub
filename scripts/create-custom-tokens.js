const admin = require('firebase-admin');

admin.initializeApp({
  projectId: 'supervision-fund',
  credential: admin.credential.applicationDefault(),
});

const auth = admin.auth();

async function createCustomToken(uid, claims = {}) {
  try {
    const customToken = await auth.createCustomToken(uid, claims);
    console.log(`✅ Custom token created for ${uid}`);
    return customToken;
  } catch (error) {
    console.error('❌ Error creating custom token:', error);
    throw error;
  }
}

// Create tokens for both test users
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
  
  // Save to file for Playwright to use
  const fs = require('fs');
  fs.writeFileSync('tests/.auth/custom-tokens.json', JSON.stringify({
    fundManager: fundManagerToken,
    groupLeader: groupLeaderToken,
  }, null, 2));
  
  console.log('\n✅ Tokens saved to tests/.auth/custom-tokens.json');
}

main().catch(console.error);