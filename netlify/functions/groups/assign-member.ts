import { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getFirestore } from 'firebase-admin/firestore';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

// Initialize Firebase Admin (once)
if (!getApps().length) {
  const projectId = process.env.VITE_FIREBASE_PROJECT_ID || process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');

  if (!projectId || !clientEmail || !privateKey) {
    console.error('Missing Firebase Admin credentials');
  } else {
    initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
  }
}

const db = getFirestore();

const handler: Handler = async (event: HandlerEvent) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const { memberId, groupId } = body;

    if (!memberId || !groupId) {
      return { statusCode: 400, body: JSON.stringify({ error: 'memberId and groupId required' }) };
    }

    // Verify Authorization header
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return { statusCode: 401, body: JSON.stringify({ error: 'Unauthorized: Missing token' }) };
    }

    const token = authHeader.split(' ')[1];
    
    // Verify Firebase ID token
    let decodedToken;
    try {
      decodedToken = await getAuth().verifyIdToken(token);
    } catch (authError) {
      console.error('Token verification failed:', authError);
      return { statusCode: 401, body: JSON.stringify({ error: 'Invalid token' }) };
    }

    const uid = decodedToken.uid;

    // Check if user is Fund Manager
    const userDoc = await db.collection('system_users').doc(uid).get();
    if (!userDoc.exists) {
      return { statusCode: 403, body: JSON.stringify({ error: 'User not found in system_users' }) };
    }

    const userData = userDoc.data();
    if (userData?.role !== 'مدير الصندوق') {
      return { statusCode: 403, body: JSON.stringify({ error: 'Forbidden: Fund Manager only' }) };
    }

    // Update member's group
    const memberRef = db.collection('members').doc(memberId);
    const memberSnap = await memberRef.get();
    
    if (!memberSnap.exists) {
      return { statusCode: 404, body: JSON.stringify({ error: 'Member not found' }) };
    }

    const oldGroupId = memberSnap.data()?.group_id;
    
    await memberRef.update({
      group_id: groupId,
      updated_at: new Date().toISOString(),
    });

    // Audit log
    await db.collection('audit_logs').add({
      action: 'assign_member_to_group',
      performed_by: uid,
      target_member: memberId,
      old_group: oldGroupId,
      new_group: groupId,
      timestamp: new Date().toISOString(),
    });

    return { 
      statusCode: 200, 
      body: JSON.stringify({ 
        success: true, 
        memberId,
        groupId,
        previousGroup: oldGroupId 
      }) 
    };
  } catch (error: any) {
    console.error('assign-member error:', error);
    return { 
      statusCode: 500, 
      body: JSON.stringify({ error: error.message || 'Internal server error' }) 
    };
  }
};

export { handler };